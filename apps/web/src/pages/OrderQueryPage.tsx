import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { EmployeeRole, sumScaled } from '@processing/shared';
import { api, serverNow } from '../shared/api/client';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { Button, Input } from '../shared/ui/primitives';
import { ChevronLeft, ChevronRight, Copy, Download, Rotate } from '../shared/ui/icons';
import { headers, queryText, downloadQuery, type QueryRow } from '../shared/lib/orderQuery';
import '../styles/orderQuery.css';

const filters = [
  [3, 'Все смены'],
  [5, 'Все сотрудники'],
  [6, 'Все источники'],
  [15, 'Все статусы'],
  [22, 'Все площадки'],
  [19, '№ чека: все'],
  [24, 'Все чеки'],
] as const;
const views = {
  'Все поля': headers.map((_, i) => i),
  Заявки: [0, 3, 5, 18, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
  Чеки: [0, 3, 5, 18, 19, 7, 20, 21, 22, 23, 24, 25, 26, 27],
  Финансы: [0, 5, 18, 19, 10, 11, 12, 13, 14, 17, 20, 22, 23, 25, 26, 27],
};
const fmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 });
const pageSize = 100;
const blank: QueryRow[] = [];
const short: Record<number, string> = {
  18: '№ заявки',
  19: '№ чека',
  23: 'Коэф. площадки',
  26: 'Чек с коэф., USDT',
  27: 'Прибыль чека, USDT',
};
function display(x: number | string | null) {
  return typeof x === 'number' ? fmt.format(x) : x || '—';
}
export default function OrderQueryPage() {
  const { employeeRole, employeeId, pushToast } = useWorkspaceStore();
  const today = new Date(serverNow() + 10800000).toISOString().slice(0, 10);
  const [singleDay, setSingleDay] = useState(false);
  const [rangeStart, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const from = singleDay ? to : rangeStart;
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [view, setView] = useState<keyof typeof views>('Все поля');
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState({ index: -1, dir: 1 });
  const [withHeaders, setWithHeaders] = useState(true);
  const valid =
    !!from &&
    !!to &&
    from <= to &&
    to <= today &&
    Date.parse(to) - Date.parse(from) <= 30 * 86400000;
  const query = useQuery({
    queryKey: ['order-query', employeeId, from, to],
    queryFn: () => api.get<QueryRow[]>('/work/query?from=' + from + '&to=' + to),
    enabled: valid,
    refetchInterval: 60000,
    gcTime: 0,
  });
  const all = valid ? (query.data ?? blank) : blank;
  const options = useMemo(
    () =>
      filters.map(([i]) =>
        Array.from(new Set(all.map((r) => String(r.cells[i] ?? '')).filter(Boolean))).sort((a, b) =>
          a.localeCompare(b, 'ru', { numeric: true }),
        ),
      ),
    [all],
  );
  const rows = useMemo(() => {
    const list = all.filter((r) =>
      filters.every(
        ([i]) =>
          !selected[i] ||
          String(r.cells[i] ?? '') === selected[i] ||
          (i === 24 && selected[i] === 'Без чеков' && r.cells[19] == null),
      ),
    );
    const { index, dir } = sort;
    const value = (r: QueryRow) =>
      index === 0 ? String(r.cells[0]).split('.').reverse().join('') : (r.cells[index] ?? '');
    if (index >= 0)
      list.sort((a, b) => {
        const x = value(a),
          y = value(b);
        return (
          dir *
          (typeof x === 'number' && typeof y === 'number'
            ? x - y
            : String(x).localeCompare(String(y), 'ru', { numeric: true }))
        );
      });
    return list;
  }, [all, selected, sort]);
  const totals = useMemo(() => {
    const sum = (i: number, precision: 2 | 4) =>
      fmt.format(
        Number(
          sumScaled(
            rows.map((r) => r.cells[i] ?? 0),
            precision,
          ),
        ),
      );
    return {
      orders: new Set(rows.map((r) => r.orderId)).size,
      checks: rows.filter((r) => r.cells[19] != null).length,
      rub: sum(20, 2),
      cost: sum(26, 4),
      profit: sum(14, 4),
      missing: rows.some((r) => r.missing),
    };
  }, [rows]);
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1));
  const start = current * pageSize;
  const cols = views[view];
  const reset = () => {
    setPage(0);
    setSelected({});
    setSort({ index: -1, dir: 1 });
  };
  async function send(excel = false) {
    try {
      if (excel) await downloadQuery(rows, from + ' — ' + to);
      else await navigator.clipboard.writeText(queryText(rows, withHeaders));
      pushToast({
        variant: 'success',
        title: (excel ? 'Выгружено строк: ' : 'Скопировано строк: ') + rows.length,
      });
    } catch {
      pushToast({
        variant: 'danger',
        title: excel
          ? 'Не удалось сохранить Excel'
          : 'Нет доступа к буферу обмена. Скачайте Excel.',
      });
    }
  }
  const disabled = !rows.length || query.isError;
  return (
    <main className="oq flex-1 min-h-0 min-w-0 flex flex-col gap-3 p-3 sm:p-4 text-[13px] tabular-nums">
      <div className="oq-tools">
        <select
          aria-label="Выбор дат"
          value={singleDay ? 'day' : 'range'}
          onChange={(e) => {
            setSingleDay(e.target.value === 'day');
            if (
              e.target.value === 'range' &&
              (!rangeStart ||
                rangeStart > to ||
                Date.parse(to) - Date.parse(rangeStart) > 30 * 86400000)
            )
              setFrom(to.slice(0, 8) + '01');
            setPage(0);
          }}
        >
          <option value="range">За период</option>
          <option value="day">За день</option>
        </select>
        {!singleDay && (
          <>
            <Input
              type="date"
              aria-label="С даты"
              value={from}
              max={today}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(0);
              }}
            />
            <span>—</span>
          </>
        )}
        <Input
          type="date"
          aria-label={singleDay ? 'Дата смены' : 'По дату'}
          value={to}
          max={today}
          onChange={(e) => {
            setTo(e.target.value);
            setPage(0);
          }}
        />
        <Button
          size="sm"
          onClick={() => {
            setSingleDay(true);
            setTo(today);
            setPage(0);
          }}
        >
          Сегодня
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Обновить"
          disabled={!valid || query.isFetching}
          onClick={() => query.refetch()}
        >
          <Rotate className="w-4 h-4" />
        </Button>
        <label className="sm:ml-auto flex items-center gap-2">
          <input
            type="checkbox"
            checked={withHeaders}
            onChange={(e) => setWithHeaders(e.target.checked)}
          />
          С заголовками
        </label>
        <Button size="sm" variant="primary" disabled={disabled} onClick={() => send()}>
          <Copy className="w-4 h-4" />
          Скопировать Query
        </Button>
        <Button size="sm" disabled={disabled} onClick={() => send(true)}>
          <Download className="w-4 h-4" />
          Excel
        </Button>
      </div>
      <div className="oq-tools">
        {filters.map(([i, label], j) => (
          <select
            key={i}
            aria-label={label}
            value={selected[i] || ''}
            onChange={(e) => {
              const value = e.target.value;
              const next = { ...selected, [i]: value };
              if (i === 19 && value && next[24] === 'Без чеков') next[24] = '';
              if (i === 24 && value === 'Без чеков') next[19] = '';
              setSelected(next);
              setPage(0);
            }}
          >
            <option value="">{label}</option>
            {i === 24 && <option>Без чеков</option>}
            {selected[i] && !options[j]?.includes(selected[i]!) && selected[i] !== 'Без чеков' && (
              <option value={selected[i]}>{i === 19 ? 'Чек №' + selected[i] : selected[i]}</option>
            )}
            {options[j]?.map((x) => (
              <option key={x} value={x}>
                {i === 19 ? (x === '1' ? 'Только первые чеки' : 'Чек №' + x) : x}
              </option>
            ))}
          </select>
        ))}
        <Button size="sm" variant="ghost" onClick={reset}>
          Сбросить
        </Button>
      </div>
      {!valid ? (
        <p role="alert">Выберите от 1 до 31 дня по Москве, не позднее сегодняшнего дня.</p>
      ) : query.isError ? (
        <p role="alert">{query.error.message}</p>
      ) : query.isPending ? (
        <p>Загрузка заявок…</p>
      ) : (
        <>
          <div className="oq-summary">
            <span>
              Заявок <b>{totals.orders}</b>
            </span>
            <span>
              Чеков <b>{totals.checks}</b>
            </span>
            <span>
              По чекам <b>{totals.rub} ₽</b>
            </span>
            <span>
              Расход <b>{totals.cost} USDT</b>
            </span>
            <span>
              Прибыль <b className="text-accent">{totals.profit} USDT</b>
            </span>
            {totals.missing && (
              <span className="text-danger">Есть чеки без коэффициента. Итог неполный.</span>
            )}
          </div>
          <div className="oq-tools">
            {(Object.keys(views) as (keyof typeof views)[]).map((x) => (
              <Button
                size="sm"
                key={x}
                aria-pressed={x === view}
                variant={x === view ? 'secondary' : 'ghost'}
                onClick={() => setView(x)}
              >
                {x}
              </Button>
            ))}
            <span className="text-text-muted sm:ml-auto text-xs">
              В копии и Excel — все 28 столбцов по фильтрам
            </span>
          </div>
          {!rows.length ? (
            <p className="p-6 text-center text-text-secondary">
              {all.length ? 'Нет совпадений по фильтрам' : 'За эти даты нет заявок'}
            </p>
          ) : (
            <div className="oq-scroll" key={view}>
              <table aria-label="Query Вход">
                <thead>
                  <tr>
                    {cols.map((i) => (
                      <th
                        key={i}
                        title={headers[i]}
                        aria-sort={
                          sort.index === i ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'
                        }
                      >
                        <button
                          onClick={() => {
                            setSort({ index: i, dir: sort.index === i ? -sort.dir : 1 });
                            setPage(0);
                          }}
                        >
                          {short[i] ?? headers[i]}
                          {sort.index === i ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(start, start + pageSize).map(({ orderId, cells, missing }) => (
                    <tr key={orderId + ':' + cells[19]}>
                      {cols.map((i) => (
                        <td
                          key={i}
                          data-num={typeof cells[i] === 'number'}
                          title={String(display(cells[i] ?? null))}
                          className={
                            cells[i] === 'Потеряшка' ||
                            (typeof cells[i] === 'number' && Number(cells[i]) < 0) ||
                            (missing && i === 23)
                              ? 'text-danger'
                              : i === 14 || i === 27
                                ? 'text-success'
                                : ''
                          }
                        >
                          {i === 18 ? (
                            <Link
                              className="text-accent font-bold underline"
                              to={
                                (employeeRole === EmployeeRole.TEAM_LEAD
                                  ? '/team-sheet'
                                  : '/sheet') +
                                '?orderId=' +
                                orderId +
                                '&tab=payments'
                              }
                            >
                              {cells[i]}
                            </Link>
                          ) : (
                            display(cells[i] ?? null)
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!!rows.length && (
            <div className="oq-tools text-xs text-text-secondary">
              <span>
                {start + 1}–{Math.min(rows.length, start + pageSize)} из {rows.length} строк
              </span>
              <span className="ml-auto">
                Страница {current + 1} из {Math.ceil(rows.length / pageSize)}
              </span>
              <Button
                size="sm"
                aria-label="Назад"
                disabled={!current}
                onClick={() => setPage(current - 1)}
              >
                <ChevronLeft className="w-3 h-3" />
              </Button>
              <Button
                size="sm"
                aria-label="Далее"
                disabled={start + pageSize >= rows.length}
                onClick={() => setPage(current + 1)}
              >
                <ChevronRight className="w-3 h-3" />
              </Button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
