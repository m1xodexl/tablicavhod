import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from '../shared/ui/icons';
import {
  AuditLogDto,
  EMPLOYEE_ROLE_LABELS,
  EmployeeDto,
  EmployeeRole,
  employeePasswordSchema,
  PaginatedResponse,
  SHIFT_STATUS_LABELS,
  ShiftStatus,
  formatDateTime,
} from '@processing/shared';
import { api } from '../shared/api/client';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { Button, Input, Modal } from '../shared/ui/primitives';
import { ShiftPeriodBadge } from '../widgets/StartShiftModal';

export function EmployeesPage() {
  const queryClient = useQueryClient();
  const myRole = useWorkspaceStore((s) => s.employeeRole);
  const isAdmin = (myRole === EmployeeRole.ADMIN || myRole === EmployeeRole.TECH_ADMIN);
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [dialog, setDialog] = useState<'create' | EmployeeDto | null>(null);
  const [employeeToRemove, setEmployeeToRemove] = useState<EmployeeDto | null>(null);
  const myId = useWorkspaceStore((s) => s.employeeId);

  const { data: employees = [] } = useQuery({
    queryKey: ['employees', 'all'],
    queryFn: () => api.get<EmployeeDto[]>('/employees/all'),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      api.patch(`/employees/${id}`, patch),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
      pushToast({ title: 'Данные сотрудника обновлены', variant: 'success' });
    },
    onError: (e: Error) => pushToast({ title: 'Ошибка', description: e.message, variant: 'danger' }),
  });

  const removeMut = useMutation({
    mutationFn: (id: string) => api.delete(`/employees/${id}`),
    onSuccess: () => {
      setEmployeeToRemove(null);
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
      void queryClient.invalidateQueries({ queryKey: ['employees-list-filter'] });
      pushToast({ title: 'Сотрудник удалён из списка', description: 'История смен и заявок сохранена', variant: 'success' });
    },
    onError: (e: Error) => pushToast({ title: 'Не удалось удалить сотрудника', description: e.message, variant: 'danger' }),
  });

  return (
    <div className="page-scroll flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div>
          <h2 className="text-[17px] font-extrabold text-text-primary">Сотрудники и роли</h2>
          <p className="text-[12px] text-text-secondary">Управление командой и правами доступа</p>
        </div>
        {isAdmin && (
          <Button variant="primary" size="sm" onClick={() => setDialog('create')}>
            <Plus className="h-3.5 w-3.5" />
            Добавить сотрудника
          </Button>
        )}
      </div>

      <div className="rounded-lg border border-border bg-surface overflow-x-auto">
        <table className="data-grid w-full border-collapse text-left text-[12px]">
          <thead className="border-b border-border bg-elevated/50 text-[11px] uppercase text-text-muted">
            <tr>
              <th className="px-3 py-2.5">Имя</th>
              <th className="px-3 py-2.5">Роль</th>
              <th className="px-3 py-2.5">Статус смены</th>
              <th className="px-3 py-2.5">Учётная запись</th>
              {isAdmin && <th className="px-3 py-2.5 text-right">Управление</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {employees.map((e) => (
              <tr key={e.id} className="hover:bg-hover">
                <td className="px-3 py-2.5 font-medium text-text-primary">{e.displayName}</td>
                <td className="px-3 py-2.5">
                  {isAdmin ? (
                    <select
                      value={e.role}
                      onChange={(ev) => updateMut.mutate({ id: e.id, patch: { role: ev.target.value } })}
                      className="h-7 rounded-sm border border-border bg-elevated px-2 text-[12px]"
                    >
                      {Object.values(EmployeeRole).map((r) => (
                        <option key={r} value={r}>{EMPLOYEE_ROLE_LABELS[r]}</option>
                      ))}
                    </select>
                  ) : (
                    EMPLOYEE_ROLE_LABELS[e.role]
                  )}
                </td>
                <td className="px-3 py-2.5 text-text-secondary">
                  {(e.role === EmployeeRole.ADMIN || e.role === EmployeeRole.TECH_ADMIN) &&
                  e.shiftStatus === ShiftStatus.NOT_IN_SHIFT ? (
                    <span className="text-text-muted">—</span>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span>{SHIFT_STATUS_LABELS[e.shiftStatus]}</span>
                      {e.shiftStatus !== ShiftStatus.NOT_IN_SHIFT && (
                        <ShiftPeriodBadge
                          shiftPeriod={e.activeShiftPeriod}
                          needsReview={e.activeShiftPeriodNeedsReview}
                          compact
                        />
                      )}
                    </div>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <span className={e.isActive ? 'text-success' : 'text-text-muted'}>
                    {e.isActive ? 'Активен' : 'Отключён'}
                  </span>
                  {isAdmin && e.hasPassword === false && (
                    <button
                      type="button"
                      className="mt-1 block rounded-sm text-[12px] font-semibold text-accent hover:underline"
                      onClick={() => setDialog(e)}
                    >
                      Задать пароль
                    </button>
                  )}
                </td>
                {isAdmin && (
                  <td className="px-3 py-2.5 text-right">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => updateMut.mutate({ id: e.id, patch: { isActive: !e.isActive } })}
                    >
                      {e.isActive ? 'Деактивировать' : 'Активировать'}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      className="ml-2"
                      disabled={e.id === myId || removeMut.isPending}
                      onClick={() => setEmployeeToRemove(e)}
                    >
                      Удалить
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={Boolean(employeeToRemove)} onOpenChange={(open) => { if (!open && !removeMut.isPending) setEmployeeToRemove(null); }} title="Удалить сотрудника?">
        <p className="text-[13px] text-text-secondary">
          {employeeToRemove?.displayName} больше не сможет войти и исчезнет из списка. История смен, заявок и отчётов сохранится. Активную смену сначала нужно завершить.
        </p>
        <div className="flex justify-end gap-2 pt-4">
          <Button variant="secondary" disabled={removeMut.isPending} onClick={() => setEmployeeToRemove(null)}>Отмена</Button>
          <Button variant="danger" disabled={removeMut.isPending} onClick={() => employeeToRemove && removeMut.mutate(employeeToRemove.id)}>Удалить сотрудника</Button>
        </div>
      </Modal>

      {isAdmin && dialog && (
        <EmployeeAccessDialog employee={dialog === 'create' ? null : dialog} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function EmployeeAccessDialog({ employee, onClose }: { employee: EmployeeDto | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const [name, setName] = useState('');
  const [role, setRole] = useState<EmployeeRole>(EmployeeRole.EMPLOYEE);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const passwordValid = employeePasswordSchema.safeParse(password).success;
  const mismatch = confirmation.length > 0 && password !== confirmation;
  const canSave = (employee || name.trim().length >= 2) && passwordValid && password === confirmation;
  const save = useMutation({
    mutationFn: () => employee
      ? api.post(`/employees/${employee.id}/password`, { password, onlyIfUnset: true })
      : api.post('/employees', { displayName: name.trim(), role, password }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
      void queryClient.invalidateQueries({ queryKey: ['employees-list-filter'] });
      pushToast({ title: employee ? 'Пароль задан' : 'Сотрудник добавлен', variant: 'success' });
      onClose();
    },
    onError: (error: Error) => pushToast({ title: 'Не удалось сохранить', description: error.message, variant: 'danger' }),
  });

  return (
    <Modal
      open
      onOpenChange={open => { if (!open && !save.isPending) onClose(); }}
      title={employee ? 'Задать пароль' : 'Новый сотрудник'}
      description={employee ? `Профиль · ${employee.displayName}` : 'Сотрудник войдёт с паролем, который вы ему выдадите.'}
      maxWidth="max-w-md"
    >
      <form className="space-y-4 text-[13px]" onSubmit={event => {
        event.preventDefault();
        if (canSave && !save.isPending) save.mutate();
      }}>
        {!employee && (
          <>
            <div>
              <label htmlFor="employee-name" className="mb-1.5 block text-text-secondary">Имя</label>
              <Input id="employee-name" required minLength={2} maxLength={80} autoComplete="off"
                value={name} onChange={event => setName(event.target.value)} />
            </div>
            <div>
              <label htmlFor="employee-role" className="mb-1.5 block text-text-secondary">Роль</label>
              <select id="employee-role" value={role} onChange={event => setRole(event.target.value as EmployeeRole)}
                className="h-9 w-full rounded-md border border-border bg-bg px-2">
                {Object.values(EmployeeRole).map(r => (
                  <option key={r} value={r}>{EMPLOYEE_ROLE_LABELS[r]}</option>
                ))}
              </select>
            </div>
          </>
        )}
        <div>
          <label htmlFor="employee-password" className="mb-1.5 block text-text-secondary">Пароль для входа</label>
          <Input id="employee-password" required type="password" autoComplete="new-password"
            minLength={6} maxLength={128} value={password} onChange={event => setPassword(event.target.value)}
            aria-describedby="employee-password-hint" />
          <p id="employee-password-hint" className="mt-1 text-[12px] text-text-muted">
            {password && !password.trim() ? 'Пароль не может состоять только из пробелов' : 'От 6 до 128 символов'}
          </p>
        </div>
        <div>
          <label htmlFor="employee-password-repeat" className="mb-1.5 block text-text-secondary">Повторите пароль</label>
          <Input id="employee-password-repeat" required type="password" autoComplete="new-password"
            minLength={6} maxLength={128} value={confirmation} onChange={event => setConfirmation(event.target.value)}
            aria-invalid={mismatch} aria-describedby={mismatch ? 'employee-password-error' : undefined} />
          {mismatch && <p id="employee-password-error" role="alert" className="mt-1 text-[12px] text-danger">Пароли не совпадают</p>}
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" disabled={save.isPending} onClick={onClose}>Отмена</Button>
          <Button type="submit" variant="primary" disabled={!canSave || save.isPending}>
            {save.isPending ? 'Сохранение…' : employee ? 'Задать пароль' : 'Создать'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function AuditPage() {
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['audit', entityType, page],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), pageSize: '50' });
      if (entityType) qs.set('entityType', entityType);
      return api.get<PaginatedResponse<AuditLogDto>>(`/audit?${qs.toString()}`);
    },
  });

  return (
    <div className="page-scroll flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div>
          <h2 className="text-[17px] font-extrabold text-text-primary">Журнал изменений</h2>
          <p className="text-[12px] text-text-secondary">История всех финансовых и административных действий</p>
        </div>
        <select value={entityType} onChange={(e) => { setEntityType(e.target.value); setPage(1); }} className="h-8 rounded-md border border-border bg-surface px-2 text-[12px]">
          <option value="">Все сущности</option>
          <option value="SHIFT">Смены</option>
          <option value="EMPLOYEE">Сотрудники</option>
        </select>
      </div>

      <div className="rounded-lg border border-border bg-surface overflow-x-auto">
        <table className="data-grid w-full border-collapse text-left text-[12px]">
          <thead className="border-b border-border bg-elevated/50 text-[11px] uppercase text-text-muted">
            <tr>
              <th className="px-3 py-2.5">Время</th>
              <th className="px-3 py-2.5">Автор</th>
              <th className="px-3 py-2.5">Действие</th>
              <th className="px-3 py-2.5">Сущность</th>
              <th className="px-3 py-2.5">Детали</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              <tr><td colSpan={5} className="p-6 text-center text-text-muted">Загрузка...</td></tr>
            ) : (
              (data?.items ?? []).map((a) => (
                <tr key={a.id} className="hover:bg-hover">
                  <td className="px-3 py-2.5 tabular-nums text-text-muted whitespace-nowrap">
                    {formatDateTime(a.createdAt, 'Europe/Moscow', 'datetime')}
                  </td>
                  <td className="px-3 py-2.5 font-medium">{a.employeeName ?? 'Система'}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px]">{a.action}</td>
                  <td className="px-3 py-2.5 text-text-secondary">{a.entityType}</td>
                  <td className="px-3 py-2.5 text-text-secondary truncate max-w-md">
                    {a.reason ?? JSON.stringify(a.newData ?? {})}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const queryClient = useQueryClient();
  const theme = useWorkspaceStore((s) => s.theme);
  const setTheme = useWorkspaceStore((s) => s.setTheme);
  const role = useWorkspaceStore((s) => s.employeeRole);
  const isAdmin = (role === EmployeeRole.ADMIN || role === EmployeeRole.TECH_ADMIN);
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const { data: sys } = useQuery({
    queryKey: ['preferences', 'system'],
    queryFn: () =>
      api.get<{
        timezone: string;
        rubPrecision: number;
        usdtPrecision: number;
        ratePrecision: number;
        defaultBuyRate: string;
        defaultSellRate: string;
        teamLeadCanEditRates: boolean;
      }>('/preferences/system'),
  });

  const [buyRate, setBuyRate] = useState('90.0000');
  const [sellRate, setSellRate] = useState('91.5000');

  useEffect(() => {
    if (sys) {
      setBuyRate(sys.defaultBuyRate);
      setSellRate(sys.defaultSellRate);
    }
  }, [sys]);

  const saveSysMut = useMutation({
    mutationFn: (patch: Record<string, unknown>) => api.patch('/preferences/system', patch),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['preferences', 'system'] });
      pushToast({ title: 'Финансовые настройки сохранены', variant: 'success' });
    },
    onError: (e: Error) => pushToast({ title: 'Ошибка доступа', description: e.message, variant: 'danger' }),
  });

  const canEditRates = isAdmin || Boolean(sys?.teamLeadCanEditRates);

  return (
    <div className="page-scroll flex-1 overflow-y-auto p-4 md:p-6 space-y-5 max-w-3xl">
      <div>
        <h2 className="text-[17px] font-extrabold text-text-primary">Настройки и ставки</h2>
        <p className="text-[12px] text-text-secondary">
          Действующие курсы автоматически применяются ко всем новым операциям сотрудников
        </p>
      </div>

      {/* Financial Parameters & Rates */}
      <section className="rounded-lg border border-border bg-surface p-4 space-y-4 text-[12px]">
        <div className="text-[14px] font-semibold text-text-primary">Курсы и финансовые параметры</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-text-secondary mb-1">Действующий курс закупки (RUB/USDT)</label>
            <Input value={buyRate} onChange={(e) => setBuyRate(e.target.value)} disabled={!canEditRates} />
          </div>
          <div>
            <label className="block text-text-secondary mb-1">Действующий курс расчёта (RUB/USDT)</label>
            <Input value={sellRate} onChange={(e) => setSellRate(e.target.value)} disabled={!canEditRates} />
          </div>
        </div>
        {isAdmin && sys && (
          <label className="flex items-center gap-2 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={sys.teamLeadCanEditRates}
              onChange={(e) => saveSysMut.mutate({ teamLeadCanEditRates: e.target.checked })}
            />
            <span>Разрешить тимлиду изменять курсы и ставки</span>
          </label>
        )}
        {canEditRates && (
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="primary"
              disabled={saveSysMut.isPending}
              onClick={() => saveSysMut.mutate({ defaultBuyRate: buyRate, defaultSellRate: sellRate })}
            >
              Применить курсы
            </Button>
          </div>
        )}
      </section>

      {/* Theme */}
      <section className="rounded-lg border border-border bg-surface p-4 space-y-3 text-[12px]">
        <div className="text-[14px] font-semibold text-text-primary">Тема оформления</div>
        <div className="flex gap-2">
          <Button size="sm" variant={theme === 'dark' ? 'primary' : 'secondary'} onClick={() => setTheme('dark')}>
            Тёмная (Карусель)
          </Button>
          <Button size="sm" variant={theme === 'light' ? 'primary' : 'secondary'} onClick={() => setTheme('light')}>
            Светлая
          </Button>
        </div>
      </section>

      {/* System Settings (Admin) */}
      {isAdmin && sys && (
        <section className="rounded-lg border border-border bg-surface p-4 space-y-3 text-[12px]">
          <div className="text-[14px] font-semibold text-text-primary">Системные настройки</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-text-secondary mb-1">Часовой пояс отображения</label>
              <select
                value={sys.timezone}
                onChange={(e) => saveSysMut.mutate({ timezone: e.target.value })}
                className="h-[34px] w-full rounded-md border border-border bg-elevated px-2 text-text-primary"
              >
                <option value="Europe/Moscow">Europe/Moscow (UTC+3)</option>
                <option value="UTC">UTC</option>
                <option value="Asia/Yekaterinburg">Asia/Yekaterinburg (UTC+5)</option>
              </select>
            </div>
            <div>
              <label className="block text-text-secondary mb-1">Точность RUB / USDT / Курс</label>
              <div className="h-[34px] flex items-center text-text-primary tabular-nums">
                {sys.rubPrecision} / {sys.usdtPrecision} / {sys.ratePrecision} знаков
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
