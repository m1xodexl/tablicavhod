import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Lock, Search } from '../shared/ui/icons';
import {
  EMPLOYEE_ROLE_LABELS,
  EmployeeDto,
  EmployeeRole,
  SHIFT_STATUS_LABELS,
  SheetShiftPeriod,
  ShiftStatus,
  formatDateTime,
} from '@processing/shared';
import { api } from '../shared/api/client';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { Brand, Button, Input, cn } from '../shared/ui/primitives';
import { SHIFT_PERIOD_OPTIONS, ShiftPeriodBadge } from '../widgets/StartShiftModal';

export function EmployeeSelectPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setSession = useWorkspaceStore((s) => s.setSession);
  const lastEmployeeId = useWorkspaceStore((s) => s.employeeId);
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(lastEmployeeId);
  const [shiftPeriod, setShiftPeriod] = useState<SheetShiftPeriod | null>(null);
  const [password, setPassword] = useState('');

  const {
    data: employees = [],
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['employees'],
    queryFn: () => api.get<EmployeeDto[]>('/employees'),
  });

  const filtered = useMemo(() => {
    const searchTerm = search.trim().toLowerCase();
    if (!searchTerm) return employees;
    return employees.filter((employee) => employee.displayName.toLowerCase().includes(searchTerm));
  }, [employees, search]);

  const enterMutation = useMutation({
    mutationFn: async ({
      empId,
      startShift,
      period,
      pwd,
      hasPwd,
    }: {
      empId: string;
      startShift: boolean;
      period?: SheetShiftPeriod | null;
      pwd: string;
      hasPwd: boolean;
    }) => {
      queryClient.clear();
      const auth = await api.post<{ sessionToken: string; employee: EmployeeDto }>(
        '/employees/select',
        hasPwd ? { employeeId: empId, password: pwd } : { employeeId: empId, newPassword: pwd },
      );
      setSession(
        auth.sessionToken,
        auth.employee.id,
        auth.employee.displayName,
        auth.employee.role,
      );
      if (startShift) {
        await api.post('/shifts/start', period ? { shiftPeriod: period } : {});
      }
      return auth.employee;
    },
    onSuccess: (emp) => {
      void queryClient.invalidateQueries({ queryKey: ['shifts'] });
      pushToast({ title: `Вход: ${emp.displayName}`, variant: 'success' });
      navigate('/');
    },
    onError: (err: Error) => {
      pushToast({ title: 'Ошибка входа', description: err.message, variant: 'danger' });
    },
  });

  const selectedEmployee = employees.find((e) => e.id === selectedId) ?? null;

  const isAdmin =
    selectedEmployee?.role === EmployeeRole.ADMIN ||
    selectedEmployee?.role === EmployeeRole.TECH_ADMIN;

  return (
    <main className="login">
      <div className="login-shell">
        <h1>
          <Brand />
        </h1>
        <div className="login-card">
          <section className="profiles">
            <h2>Выберите профиль</h2>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Поиск сотрудника по имени"
                placeholder="Поиск сотрудника по имени..."
                className="pl-9 h-11"
                autoFocus
              />
            </div>

            {error && (
              <div className="rounded-md border border-danger/40 bg-[var(--danger-muted)] p-3 text-[12px] text-danger">
                Не удалось загрузить список сотрудников. Проверьте подключение и{' '}
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className="font-semibold underline"
                >
                  попробуйте ещё раз
                </button>
                .
              </div>
            )}

            <div className="profile-list overflow-y-auto">
              {isLoading ? (
                <div className="p-6 text-center text-[13px] text-text-muted">Загрузка...</div>
              ) : filtered.length === 0 ? (
                <div className="p-6 text-center text-[13px] text-text-muted">
                  Сотрудники не найдены
                </div>
              ) : (
                filtered.map((emp) => {
                  const isSelected = emp.id === selectedId;
                  const initials = emp.displayName
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2);

                  return (
                    <button
                      key={emp.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        if (!isSelected) {
                          setPassword('');
                          setShiftPeriod(null);
                          setSelectedId(emp.id);
                        }
                      }}
                      className={cn(
                        'profile-row w-full flex items-center justify-between gap-2 text-left transition-colors',
                        isSelected ? 'bg-[var(--accent-muted)]' : 'hover:bg-hover',
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="avatar">{initials}</div>
                        <div className="min-w-0">
                          <div className="text-[14px] font-bold text-text-primary truncate">
                            {emp.displayName}
                          </div>
                          <div className="text-[11px] text-text-muted">
                            {EMPLOYEE_ROLE_LABELS[emp.role]}
                            {emp.role !== EmployeeRole.ADMIN &&
                              emp.role !== EmployeeRole.TECH_ADMIN &&
                              emp.activeShiftStartedAt &&
                              ` · Смена с ${formatDateTime(emp.activeShiftStartedAt, 'Europe/Moscow', 'time')}`}
                          </div>
                        </div>
                      </div>

                      {emp.role !== EmployeeRole.ADMIN && emp.role !== EmployeeRole.TECH_ADMIN && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {emp.shiftStatus !== ShiftStatus.NOT_IN_SHIFT && (
                            <ShiftPeriodBadge
                              shiftPeriod={emp.activeShiftPeriod}
                              needsReview={emp.activeShiftPeriodNeedsReview}
                              compact
                            />
                          )}
                          <span
                            className={cn(
                              'status-pill px-2 py-0.5 text-[11px] font-bold',
                              emp.shiftStatus === ShiftStatus.WORKING ||
                                emp.shiftStatus === ShiftStatus.ON_BREAK
                                ? 'bg-[var(--success-muted)] text-success'
                                : 'bg-elevated text-text-muted',
                            )}
                          >
                            {SHIFT_STATUS_LABELS[emp.shiftStatus]}
                          </span>
                        </div>
                      )}
                      {isSelected && <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" />}
                    </button>
                  );
                })
              )}
            </div>
          </section>
          <section className="login-details">
            <div className="flex items-center gap-3">
              <Lock className="h-5 w-5 text-accent" />
              <h2>Вход в систему</h2>
            </div>
            {!selectedEmployee && (
              <p className="text-[13px] text-text-secondary">
                Выберите своё имя в списке, чтобы войти в «Таблицу Входа».
              </p>
            )}
            {selectedEmployee && (
              <div className="space-y-2">
                <div className="text-[12px] font-medium text-text-primary">
                  {selectedEmployee.hasPassword
                    ? `Пароль для входа (${selectedEmployee.displayName})`
                    : `Первый вход: задайте личный пароль для ${selectedEmployee.displayName} (минимум 6 символов)`}
                </div>
                <Input
                  aria-label="Пароль"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    selectedEmployee.hasPassword
                      ? 'Введите пароль...'
                      : 'Новый пароль (мин. 6 символов)...'
                  }
                  autoComplete={selectedEmployee.hasPassword ? 'current-password' : 'new-password'}
                />
              </div>
            )}

            {selectedEmployee &&
              !isAdmin &&
              selectedEmployee.shiftStatus === ShiftStatus.NOT_IN_SHIFT && (
                <div className="space-y-2">
                  <div className="text-[12px] font-medium text-text-primary">
                    Выберите смену перед началом работы:
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {SHIFT_PERIOD_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const active = shiftPeriod === opt.value;
                      return (
                        <button
                          aria-pressed={active}
                          key={opt.value}
                          type="button"
                          onClick={() => setShiftPeriod(opt.value)}
                          className={cn(
                            'flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-[12px] font-medium transition-colors',
                            active
                              ? 'border-accent bg-accent/15 text-text-primary'
                              : 'border-border bg-surface text-text-secondary hover:bg-hover hover:text-text-primary',
                          )}
                        >
                          <Icon
                            className={cn(
                              'h-3.5 w-3.5',
                              active ? 'text-accent' : 'text-text-muted',
                            )}
                          />
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

            {selectedEmployee && (
              <div className="login-actions">
                <Button
                  variant={isAdmin ? 'primary' : 'secondary'}
                  disabled={
                    !selectedEmployee ||
                    enterMutation.isPending ||
                    (selectedEmployee.hasPassword ? password.length === 0 : password.length < 6)
                  }
                  onClick={() =>
                    selectedEmployee &&
                    enterMutation.mutate({
                      empId: selectedEmployee.id,
                      startShift: false,
                      pwd: password,
                      hasPwd: Boolean(selectedEmployee.hasPassword),
                    })
                  }
                >
                  {isAdmin ? 'Войти' : 'Войти без смены'}
                </Button>
                {!isAdmin && (
                  <Button
                    variant="primary"
                    disabled={
                      !selectedEmployee ||
                      enterMutation.isPending ||
                      (selectedEmployee.hasPassword
                        ? password.length === 0
                        : password.length < 6) ||
                      (selectedEmployee.shiftStatus === ShiftStatus.NOT_IN_SHIFT && !shiftPeriod)
                    }
                    onClick={() =>
                      selectedEmployee &&
                      enterMutation.mutate({
                        empId: selectedEmployee.id,
                        startShift: true,
                        period:
                          selectedEmployee.shiftStatus === ShiftStatus.NOT_IN_SHIFT
                            ? shiftPeriod
                            : null,
                        pwd: password,
                        hasPwd: Boolean(selectedEmployee.hasPassword),
                      })
                    }
                  >
                    {selectedEmployee && selectedEmployee.shiftStatus !== ShiftStatus.NOT_IN_SHIFT
                      ? 'Продолжить смену'
                      : 'Войти и начать смену'}
                  </Button>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
