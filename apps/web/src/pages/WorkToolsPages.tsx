import { useState, useEffect, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EmployeeRole, formatRub, sumScaled, type ShiftDto } from '@processing/shared';
import { api, serverNow } from '../shared/api/client';
import { averageTimeLabel, movementClipboard } from '../shared/lib/workTools';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { Button, Input, cn } from '../shared/ui/primitives';
import { Copy, Pencil, RotateCcw, Trash2 } from '../shared/ui/icons';

type Movement = {
  id: string;
  day: string;
  amount: string;
  employeeId: string;
  employeeName: string;
  period: string;
  comment: string;
  createdAt: string;
};
type Removed = {
  id: string;
  employeeName: string;
  kind: string;
  amount: string;
  orderNumber: number;
  deletedAt: string;
};
type Summary = {
  paid: string;
  turnover: string;
  profit: string;
  personal: string;
  released: number;
  checks: number;
  spread: string | null;
};
type Timing = { id: string; name: string; averageSeconds?: number | null; timedOrders?: number };
type Person = Summary & Timing;
type Report = Summary & {
  savedAt: string | null;
  movements: string;
  closed: number;
  periods: (Summary & { period: string })[];
  employees: Person[];
  employeeTimes?: Timing[];
};
const periods: Record<string, string> = { MORNING: 'Утро', EVENING: 'Вечер', NIGHT: 'Ночь' };
const dayLabel = (day: string) => day.split('-').reverse().join('.');
const today = () => new Date(serverNow() + 10800000).toISOString().slice(0, 10);
function useDay() {
  const [selected, setDay] = useState('');
  const [current, setCurrent] = useState(today);
  useEffect(() => {
    const id = window.setInterval(() => setCurrent(today()), 10000);
    return () => window.clearInterval(id);
  }, []);
  const day = selected || current;
  return {
    day,
    current,
    date: (
      <Input
        aria-label="Дата по Москве"
        className="!w-auto"
        type="date"
        value={day}
        max={current}
        onChange={(e) => setDay(e.target.value === current ? '' : e.target.value)}
      />
    ),
  };
}
const number = (x: string) =>
  Number(x).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const displayTime = (date: string, withDay = false) =>
  new Date(date).toLocaleString('ru-RU', {
    timeZone: 'Europe/Moscow',
    hour: '2-digit',
    minute: '2-digit',
    ...(withDay ? { day: '2-digit', month: '2-digit', year: 'numeric' } : {}),
  });
function Page({ children }: { children: ReactNode }) {
  return (
    <main className="flex-1 min-h-0 overflow-auto bg-bg px-3 py-4 sm:px-5">
      <div className="mx-auto max-w-[1250px] space-y-4 text-[13px] tabular-nums">{children}</div>
    </main>
  );
}
function Notice({ error, children }: { error?: Error | null; children?: ReactNode }) {
  return (
    <p
      role="status"
      className={cn(
        'rounded-lg border border-border p-5 text-center',
        error ? 'text-danger' : 'text-text-secondary',
      )}
    >
      {error?.message || children}
    </p>
  );
}
function Tabs({
  items,
  value,
  onChange,
}: {
  items: Record<string, string>;
  value: string;
  onChange: (s: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {Object.entries(items).map(([v, label]) => (
        <Button
          size="sm"
          key={v}
          aria-pressed={value === v}
          variant={value === v ? 'secondary' : 'ghost'}
          onClick={() => onChange(v)}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}

export function MovementsPage({ shift }: { shift: ShiftDto | null }) {
  const { day: selectedDay, date } = useDay();
  const [period, setPeriod] = useState('MORNING');
  const [amount, setAmount] = useState('');
  const [comment, setComment] = useState('');
  const [edit, setEdit] = useState('');
  const [manual, setManual] = useState<ReturnType<typeof movementClipboard> | null>(null);
  const client = useQueryClient();
  const role = useWorkspaceStore((s) => s.employeeRole);
  const employeeId = useWorkspaceStore((s) => s.employeeId);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const employee = role === EmployeeRole.EMPLOYEE;
  const day =
    employee && shift
      ? new Date(Date.parse(shift.startedAt) + 10800000).toISOString().slice(0, 10)
      : selectedDay;
  const query = useQuery({
    queryKey: ['movements', employeeId, shift?.id, day],
    queryFn: () => api.get<Movement[]>('/work/movements?day=' + day),
    enabled: !employee || Boolean(shift),
    refetchInterval: 15000,
  });
  const selectedPeriod = employee ? shift?.shiftPeriod : period;
  const rows = (query.data ?? []).filter((m) => employee || m.period === period);
  const total = sumScaled(
    rows.map((x) => x.amount),
    4,
  );
  const reset = () => {
    setAmount('');
    setComment('');
    setEdit('');
  };
  useEffect(() => {
    setManual(null);
    reset();
  }, [day]);
  const save = useMutation({
    mutationFn: async (remove: string) => {
      if (remove) return api.delete('/work/movements/' + remove);
      const data = { amount: amount.trim().replace(/\s/g, ''), comment };
      return edit
        ? api.patch('/work/movements/' + edit, data)
        : api.post<Movement>('/work/movements', {
            ...data,
            ...(employee ? { shiftId: shift?.id } : { day, period }),
          });
    },
    onSuccess: async (_, remove) => {
      if (!remove) {
        reset();
      } else if (remove === edit) reset();
      setManual(null);
      await Promise.all(
        ['movements', 'work-daily'].map((key) => client.invalidateQueries({ queryKey: [key] })),
      );
      pushToast({ variant: 'success', title: remove ? 'Движение удалено' : 'Движение сохранено' });
    },
    onError: (e) => pushToast({ variant: 'danger', title: e.message }),
  });
  if (!selectedPeriod)
    return (
      <Page>
        <Notice>Начните смену, чтобы видеть свои движения.</Notice>
      </Page>
    );
  const copy = async () => {
    const data = movementClipboard(rows);
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([data.html], { type: 'text/html' }),
          'text/plain': new Blob([data.text], { type: 'text/plain' }),
        }),
      ]);
      setManual(null);
      pushToast({
        variant: 'success',
        title: 'Скопировано строк — ' + rows.length,
        description: 'Выберите первую свободную ячейку «Движение» и нажмите Ctrl+V',
      });
    } catch {
      setManual(data);
    }
  };
  return (
    <Page>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="text-xs text-text-secondary">
            {employee ? 'Моя смена' : 'Итого'} · {dayLabel(day)} · {periods[selectedPeriod]}
          </div>
          <strong className="text-2xl">{number(total)} USDT</strong>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          {!employee && date}
          <Button onClick={copy} disabled={!rows.length || query.isError || save.isPending}>
            <Copy className="w-3.5 h-3.5" />
            Скопировать движения
          </Button>
        </div>
      </div>
      {!employee && (
        <Tabs
          items={periods}
          value={period}
          onChange={(v) => {
            setPeriod(v);
            setManual(null);
            reset();
          }}
        />
      )}
      <form
        className="flex flex-wrap items-end gap-3 rounded-xl bg-surface border border-border p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!save.isPending) save.mutate('');
        }}
      >
        <label className="space-y-1 w-full sm:w-44">
          <span>Сумма, USDT</span>
          <Input
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace('−', '-'))}
            placeholder="Например, −25,50"
          />
        </label>
        <label className="space-y-1 w-full sm:flex-1 sm:min-w-[160px]">
          <span>Комментарий</span>
          <Input
            maxLength={500}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Назначение перевода"
          />
        </label>
        <Button type="submit" variant="primary" disabled={!amount.trim() || save.isPending}>
          {edit ? 'Сохранить' : 'Добавить движение'}
        </Button>
        {edit && (
          <Button type="button" onClick={reset}>
            Отмена
          </Button>
        )}
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-text-muted">
          Время по МСК. Для вставки нажмите Ctrl+V в первой свободной ячейке «Движение»
        </span>
      </div>
      {manual && (
        <label className="block">
          Выделите строки и нажмите Ctrl+C
          <textarea
            className="w-full bg-surface p-3"
            autoFocus
            readOnly
            onFocus={(e) => e.target.select()}
            onCopy={(e) => {
              const { selectionStart, selectionEnd } = e.currentTarget;
              if (selectionStart !== 0 || selectionEnd !== manual.text.length) return;
              e.clipboardData.setData('text/html', manual.html);
              e.clipboardData.setData('text/plain', manual.text);
              e.preventDefault();
            }}
            value={manual.text}
          />
        </label>
      )}
      {query.isError ? (
        <Notice error={query.error} />
      ) : query.isLoading ? (
        <Notice>Загрузка движений…</Notice>
      ) : !rows.length ? (
        <Notice>За этот период движений нет.</Notice>
      ) : (
        <div className="rounded-xl border border-border bg-surface divide-y divide-border">
          <div className="hidden md:grid grid-cols-[150px_1fr_2fr_174px_88px] gap-3 text-xs text-text-muted px-4 py-3">
            <span>Движение, USDT</span>
            <span>Сотрудник</span>
            <span>Комментарий</span>
            <span>Дата и время</span>
            <span />
          </div>
          {rows.map((x) => (
            <div
              key={x.id}
              className="grid grid-cols-2 md:grid-cols-[150px_1fr_2fr_174px_88px] gap-2 md:gap-3 px-4 py-3 items-center"
            >
              <strong className={Number(x.amount) < 0 ? 'text-danger' : 'text-success'}>
                {Number(x.amount) > 0 ? '+' : ''}
                {number(x.amount)}
              </strong>
              <span className="break-words">{x.employeeName}</span>
              <span className="col-span-2 md:col-span-1 break-words text-text-secondary">
                {x.comment || '—'}
              </span>
              <span className="text-xs text-text-muted">
                <span className="block">
                  {dayLabel(x.day)} · {periods[x.period]}
                </span>
                <span title="Время внесения по Москве">
                  Внесено {displayTime(x.createdAt, true)}
                </span>
              </span>
              <div className="flex justify-end">
                {(x.employeeId === employeeId || !employee) && (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label="Изменить движение"
                      onClick={(e) => {
                        setEdit(x.id);
                        setAmount(x.amount.replace('.', ','));
                        setComment(x.comment);
                        e.currentTarget.closest('main')?.scrollTo({ top: 0 });
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label="Удалить движение"
                      disabled={save.isPending}
                      onClick={() => {
                        if (window.confirm('Удалить движение на ' + number(x.amount) + ' USDT?'))
                          save.mutate(x.id);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </Page>
  );
}

export function TrashPage() {
  const role = useWorkspaceStore((s) => s.employeeRole);
  const employeeId = useWorkspaceStore((s) => s.employeeId);
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['sheet-orders', 'trash', employeeId],
    queryFn: () => api.get<Removed[]>('/sheet-orders/trash'),
    refetchInterval: 30000,
  });
  const restore = useMutation({
    mutationFn: (id: string) => api.post('/sheet-orders/trash/' + id + '/restore'),
    onSuccess: async () => {
      pushToast({ variant: 'success', title: 'Запись восстановлена' });
      await client.invalidateQueries();
    },
    onError: (e) => pushToast({ variant: 'danger', title: e.message }),
  });
  return (
    <Page>
      <div>
        <h2 className="text-base font-bold mb-1">Удалённые заявки и платежи</h2>
        <p className="text-text-secondary">
          {role === EmployeeRole.EMPLOYEE
            ? 'Здесь доступны ваши записи за активную смену.'
            : 'Здесь доступны записи всех сотрудников. Сохранённые итоги закрытых смен остаются прежними.'}{' '}
          Заявка возвращается вместе с чеками и реквизитами.
        </p>
      </div>
      {query.isError ? (
        <Notice error={query.error} />
      ) : query.isLoading ? (
        <Notice>Загрузка…</Notice>
      ) : !query.data?.length ? (
        <Notice>Корзина пуста.</Notice>
      ) : (
        <div className="rounded-xl border border-border bg-surface divide-y divide-border">
          {query.data.map((row) => (
            <div className="flex flex-wrap gap-3 p-4 items-center" key={row.id}>
              <div className="flex-1 min-w-[155px]">
                <strong>
                  {row.kind === 'ORDER' ? 'Заявка №' : 'Платёж по заявке №'}
                  {row.orderNumber}
                </strong>
                <p className="text-xs text-text-secondary mt-1">
                  {row.employeeName} · {displayTime(row.deletedAt, true)} МСК
                </p>
              </div>
              <strong>{formatRub(row.amount)}</strong>
              <Button size="sm" disabled={restore.isPending} onClick={() => restore.mutate(row.id)}>
                <RotateCcw className="w-3 h-3" />
                Восстановить
              </Button>
            </div>
          ))}
        </div>
      )}
    </Page>
  );
}

function SummaryRows({ rows, title, showTime = false }: { rows: Person[]; title: string; showTime?: boolean }) {
  const columns = [
    'Оборот, ₽',
    'Оборот, USDT',
    'Прибыль, USDT',
    'Личная, USDT',
    'Релизы',
    'Чеки',
    'Спред',
  ];
  const grid =
    'grid grid-cols-2 gap-3 lg:grid-cols-[1.4fr_1.2fr_1.15fr_1.15fr_1.1fr_.65fr_.55fr_.75fr] px-4 py-3 items-center';
  return (
    <div className="rounded-xl border border-border bg-surface divide-y divide-border">
      <div className={cn(grid, 'hidden lg:grid text-xs text-text-secondary')}>
        <span>{title}</span>
        {columns.map((x) => (
          <span className="text-right" key={x}>
            {x}
          </span>
        ))}
      </div>
      {rows.map((x) => (
        <div key={x.id} className={grid}>
          <div className="col-span-2 lg:col-span-1 break-words">
            <strong>{x.name}</strong>
            {showTime && <div className="mt-1 text-xs text-text-secondary">
              Ср. время {averageTimeLabel(x.averageSeconds)}{!!x.timedOrders && ' · ' + x.timedOrders + ' шт.'}
            </div>}
          </div>
          {[
            number(x.paid),
            number(x.turnover),
            number(x.profit),
            number(x.personal),
            x.released,
            x.checks,
            x.spread === null ? '—' : x.spread + '%',
          ].map((value, i) => (
            <span
              key={i}
              className={cn('lg:text-right break-words', i === 2 && 'font-bold text-accent')}
            >
              <span className="lg:hidden block text-[11px] text-text-muted">{columns[i]}</span>
              {value}
            </span>
          ))}
        </div>
      ))}
      {!rows.length && <Notice>За этот период заявок нет.</Notice>}
    </div>
  );
}

export function DailyPage() {
  const { day, date, current } = useDay();
  const [days, setDays] = useState('1');
  const role = useWorkspaceStore((s) => s.employeeRole);
  const admin = role === EmployeeRole.ADMIN || role === EmployeeRole.TECH_ADMIN;
  const query = useQuery({
    queryKey: ['work-daily', day, role, current],
    queryFn: () => api.get<Report>('/work/daily?day=' + day),
    refetchInterval: 30000,
  });
  const comparison = useQuery({
    queryKey: ['work-performance', day, days],
    queryFn: () => api.get<Person[]>('/work/performance?day=' + day + '&days=' + days),
    enabled: admin && days !== '1',
  });
  const data = query.data;
  return (
    <Page>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="font-bold text-base">Суточный отчёт</h2>
          <p className="text-xs text-text-secondary mt-1">
            {data?.savedAt
              ? 'Сохранён ' + displayTime(data.savedAt, true) + ' МСК'
              : day === current
                ? 'Итог сохранится после полуночи, когда закроются смены с заявками за этот день.'
                : 'Предварительный итог. Открытые смены ещё могут добавить чеки.'}
          </p>
        </div>
        {date}
      </div>
      {query.isError ? (
        <Notice error={query.error} />
      ) : !data ? (
        <Notice>Загрузка отчёта…</Notice>
      ) : (
        <>
          <section className="grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-border bg-surface gap-4 p-4">
            {[
              ['Оплачено', formatRub(data.paid)],
              ['Прибыль', number(data.profit) + ' USDT'],
              ['Движения', number(data.movements) + ' USDT'],
              ['Закрыто потеряшек', data.closed],
            ].map(([label, val]) => (
              <div key={label}>
                <p className="text-xs text-text-secondary">{label}</p>
                <strong className="block text-base sm:text-lg break-words mt-1">{val}</strong>
              </div>
            ))}
          </section>
          <h3 className="font-bold text-sm">Итоги по периодам</h3>
          <SummaryRows
            title="Период"
            rows={[
              ...data.periods.map((p) => ({ ...p, id: p.period, name: periods[p.period]! })),
              { ...data, id: 'day', name: 'За сутки' },
            ]}
          />
          <p className="text-xs text-text-secondary">
            Заявки отнесены к дате создания по МСК. В оборот входят оплаты. Движения учитываются
            отдельно.
          </p>
          <p className="text-xs text-text-secondary">
            Среднее время считается от создания или получения заявки до релиза или передачи.
            Ожидание в очереди и заявки без точных отметок времени исключены.
          </p>
          {!admin && (
            <section className="space-y-2">
              <h3 className="font-bold text-sm">Среднее время по сотрудникам</h3>
              <div className="rounded-xl border border-border bg-surface divide-y divide-border">
                {data.employeeTimes?.map((row) => (
                  <div className="flex items-center justify-between gap-3 px-4 py-3" key={row.id}>
                    <strong>{row.name}</strong>
                    <span>{averageTimeLabel(row.averageSeconds)}{!!row.timedOrders && ' · ' + row.timedOrders + ' шт.'}</span>
                  </div>
                ))}
                {!data.employeeTimes?.length && <Notice>За этот день нет данных о времени.</Notice>}
              </div>
            </section>
          )}
          {admin && (
            <>
              <div className="flex items-center justify-between flex-wrap gap-2 pt-2">
                <h3 className="font-bold text-sm">Эффективность сотрудников</h3>
                <Tabs
                  items={{ '1': 'День', '7': '7 дней', '30': '30 дней' }}
                  value={days}
                  onChange={setDays}
                />
              </div>
              {days !== '1' && (
                <p className="text-xs text-text-secondary">
                  Период заканчивается выбранной датой включительно. Расчёт по текущим данным
                  заявок.
                </p>
              )}
              {days !== '1' && comparison.isError ? (
                <Notice error={comparison.error} />
              ) : days !== '1' && !comparison.data ? (
                <Notice>Загрузка…</Notice>
              ) : (
                <SummaryRows
                  title="Сотрудник"
                  showTime
                  rows={days === '1' ? data.employees : comparison.data!}
                />
              )}
            </>
          )}
        </>
      )}
    </Page>
  );
}
