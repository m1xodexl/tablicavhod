import {
  ArrowRightLeft,
  Check,
  Clock,
  Download,
  FileSpreadsheet,
  Inbox,
  Play,
  Profit,
  RotateCcw,
  Ruble,
  Status,
  UserCheck,
  Wallet,
} from '../shared/ui/icons';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';

import {
  EmployeeDto,
  EmployeeRole,
  SHEET_SHIFT_PERIOD_LABELS,
  SheetOrderDto,
  ShiftDto,
  SheetShiftPeriod,
  formatDateTime,
  formatRub,
  formatUsdt,
} from '@processing/shared';
import { api, ApiError } from '../shared/api/client';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { Button, EmptyState, Input, cn } from '../shared/ui/primitives';
import { StartShiftModal } from '../widgets/StartShiftModal';

interface HandoversResponse {
  items: SheetOrderDto[];
  totalCount: number;
}

interface HandoversReportResponse {
  timezone: string;
  items: SheetOrderDto[];
  summary: {
    totalCount: number;
    releasedCount: number;
    unreleasedCount: number;
    totalInitialRemainingRub: string;
    totalCurrentRemainingRub: string;
    totalProfitUsdt: string;
  };
}

export function HandoversPage({ shift }: { shift: ShiftDto | null }) {
  const [exportingReport, setExportingReport] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const role = useWorkspaceStore((s) => s.employeeRole) ?? EmployeeRole.EMPLOYEE;
  const employeeId = useWorkspaceStore((s) => s.employeeId);
  const isManager = (role === EmployeeRole.ADMIN || role === EmployeeRole.TECH_ADMIN) || role === EmployeeRole.TEAM_LEAD;
  const isAdmin = (role === EmployeeRole.ADMIN || role === EmployeeRole.TECH_ADMIN);

  const [tab, setTab] = useState<'queue' | 'report'>('queue');
  const [reportStatusFilter, setReportStatusFilter] = useState<'all' | 'released' | 'unreleased'>('all');
  const [reportDateFrom, setReportDateFrom] = useState('');
  const [reportDateTo, setReportDateTo] = useState('');
  const [includeClaimed, setIncludeClaimed] = useState(false);
  const [assignTargets, setAssignTargets] = useState<Record<string, string>>({});
  const [startShiftModalOpen, setStartShiftModalOpen] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['handovers', includeClaimed],
    queryFn: () =>
      api.get<HandoversResponse>(
        includeClaimed ? '/sheet-orders/handovers?includeClaimed=true' : '/sheet-orders/handovers',
      ),
  });

  const { data: employees = [] } = useQuery({
    queryKey: ['employees-list-filter'],
    queryFn: () => api.get<EmployeeDto[]>('/employees'),
    enabled: isManager,
  });

  const reportParams = new URLSearchParams({ statusFilter: reportStatusFilter });
  if (reportDateFrom) reportParams.set('dateFrom', reportDateFrom);
  if (reportDateTo) reportParams.set('dateTo', reportDateTo);

  const {
    data: reportData,
    isLoading: reportLoading,
    isError: reportError,
    refetch: refetchReport,
  } = useQuery({
    queryKey: ['handovers', 'admin-report', reportParams.toString()],
    queryFn: () => api.get<HandoversReportResponse>(`/sheet-orders/handovers/report?${reportParams.toString()}`),
    enabled: isAdmin && tab === 'report',
  });

  const startShiftMut = useMutation({
    mutationFn: (shiftPeriod: SheetShiftPeriod) => api.post('/shifts/start', { shiftPeriod }),
    onSuccess: () => {
      setStartShiftModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['shifts'] });
      void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
      pushToast({ title: 'Смена начата — теперь можно забрать передачку', variant: 'success' });
    },
    onError: (err: unknown) => {
      void queryClient.invalidateQueries({ queryKey: ['shifts'] });
      pushToast({
        title: 'Не удалось начать смену',
        description: err instanceof ApiError ? err.message : undefined,
        variant: 'danger',
      });
    },
  });

  const claimMut = useMutation({
    mutationFn: (orderId: string) => api.post<{ order: SheetOrderDto }>(`/sheet-orders/${orderId}/handover/claim`),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['handovers'] });
      void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['shifts'] });
      pushToast({
        title: `Создана заявка №${res.order.dailyNumber} на ${formatRub(res.order.rubAmount)}`,
        variant: 'success',
      });
    },
    onError: (err: unknown) => {
      void queryClient.invalidateQueries({ queryKey: ['handovers'] });
      void queryClient.invalidateQueries({ queryKey: ['shifts'] });
      pushToast({
        title: 'Не удалось забрать заявку',
        description: err instanceof ApiError ? err.message : undefined,
        variant: 'danger',
      });
    },
  });

  const assignMut = useMutation({
    mutationFn: ({ orderId, targetEmployeeId }: { orderId: string; targetEmployeeId: string }) =>
      api.post<{ order: SheetOrderDto }>(`/sheet-orders/${orderId}/handover/assign`, { targetEmployeeId }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['handovers'] });
      void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
      pushToast({
        title: `Заявка №${res.order.dailyNumber} назначена сотруднику ${res.order.handoverTargetEmployeeName ?? ''}`,
        variant: 'success',
      });
    },
    onError: (err: unknown) => {
      pushToast({
        title: 'Ошибка назначения',
        description: err instanceof ApiError ? err.message : undefined,
        variant: 'danger',
      });
    },
  });

  const items = data?.items ?? [];

  return (
    <div className="queue-page flex-1 flex flex-col min-h-0 overflow-hidden">
      <div className="px-5 pt-4 pb-3 border-b border-border bg-bg flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-accent/20 text-accent border border-accent/40">
            <ArrowRightLeft className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-[16px] font-extrabold text-text-primary flex items-center gap-2">
              Передачки
              <span className="inline-flex items-center rounded-sm bg-accent/25 border border-accent/40 px-1.5 py-0.5 text-[11px] font-medium text-accent tabular-nums">
                {items.length}
              </span>
            </h2>
            <p className="text-[11px] text-text-muted">
              {isAdmin ? 'Назначьте получателя. Заявку на остаток заберёт сотрудник в своей смене.' :
                'Вы получите новую заявку на остаток с нулевой прибылью. Чеки и прибыль за оплаченную часть останутся у отправителя.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <div className="flex items-center rounded-md border border-border bg-bg p-0.5 text-[12px]">
              <button
                type="button"
                onClick={() => setTab('queue')}
                className={cn(
                  'rounded-sm px-2.5 py-1 transition-colors',
                  tab === 'queue' ? 'tab-active font-bold text-text-primary' : 'text-text-muted hover:text-text-primary',
                )}
              >
                Очередь ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('report')}
                className={cn(
                  'rounded-sm px-2.5 py-1 transition-colors inline-flex items-center gap-1.5',
                  tab === 'report' ? 'tab-active font-bold text-text-primary' : 'text-text-muted hover:text-text-primary',
                )}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-accent" />
                Отчёт по передачкам
              </button>
            </div>
          )}
          {!isAdmin && !shift && (
            <button
              type="button"
              onClick={() => setStartShiftModalOpen(true)}
              className="inline-flex items-center gap-1.5 h-8 rounded-sm border border-warning/50 bg-warning/15 px-3 text-[12px] font-medium text-warning hover:bg-warning/25"
            >
              <Play className="h-3.5 w-3.5" />
              Нет активной смены — начать смену
            </button>
          )}
          {isManager && tab === 'queue' && (
            <label className="inline-flex items-center gap-2 text-[12px] text-text-secondary cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeClaimed}
                onChange={(e) => setIncludeClaimed(e.target.checked)}
                className="rounded border-border"
              />
              Показывать уже забранные
            </label>
          )}
        </div>
      </div>

      {isAdmin && tab === 'report' ? (
        <div className="queue-page flex-1 flex flex-col min-h-0 overflow-hidden">
          <div className="px-5 py-3 border-b border-border bg-bg space-y-3">
            <div className="metric-grid grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 tabular-nums">
              <div className="metric">
              <Inbox className="metric-icon text-accent" />
                <div className="text-[10.5px] text-text-muted">Всего забранных</div>
                <div className="text-[17px] font-extrabold text-text-primary">
                  {reportData?.summary.totalCount ?? 0}
                </div>
              </div>
              <div className="metric">
              <Status className="metric-icon text-success" />
                <div className="text-[10.5px] text-success">Зарелизились (Релиз)</div>
                <div className="text-[16px] font-semibold text-success">
                  {reportData?.summary.releasedCount ?? 0}
                </div>
              </div>
              <div className="metric">
              <Clock className="metric-icon text-warning" />
                <div className="text-[10.5px] text-warning">В работе (Нерелиз)</div>
                <div className="text-[16px] font-semibold text-warning">
                  {reportData?.summary.unreleasedCount ?? 0}
                </div>
              </div>
              <div className="metric">
              <Wallet className="metric-icon text-warning" />
                <div className="text-[10.5px] text-text-muted">Изначальный остаток</div>
                <div className="text-[15px] font-semibold text-text-primary">
                  {formatRub(reportData?.summary.totalInitialRemainingRub ?? '0')}
                </div>
              </div>
              <div className="metric">
              <Ruble className="metric-icon text-accent" />
                <div className="text-[10.5px] text-text-muted">Текущий остаток</div>
                <div className="text-[15px] font-semibold text-warning">
                  {formatRub(reportData?.summary.totalCurrentRemainingRub ?? '0')}
                </div>
              </div>
              <div className="metric">
              <Profit className="metric-icon text-success" />
                <div className="text-[10.5px] text-text-muted">Прибыль (USDT)</div>
                <div className="text-[15px] font-semibold text-accent">
                  {formatUsdt(reportData?.summary.totalProfitUsdt ?? '0')}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-[12px]">
                <select
                  aria-label="Фильтр статуса передачек"
                  value={reportStatusFilter}
                  onChange={(e) => setReportStatusFilter(e.target.value as 'all' | 'released' | 'unreleased')}
                  className="h-8 rounded-sm border border-border bg-surface px-2.5 text-text-primary"
                >
                  <option value="all">Все забранные</option>
                  <option value="released">Только «Релиз»</option>
                  <option value="unreleased">Только «Нерелиз»</option>
                </select>
                <span className="text-text-muted">с</span>
                <Input
                  type="date"
                  value={reportDateFrom}
                  onChange={(e) => setReportDateFrom(e.target.value)}
                  className="h-8 w-[135px] text-[12px]"
                />
                <span className="text-text-muted">по</span>
                <Input
                  type="date"
                  value={reportDateTo}
                  onChange={(e) => setReportDateTo(e.target.value)}
                  className="h-8 w-[135px] text-[12px]"
                />
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={exportingReport || !reportData || reportData.items.length === 0}
                onClick={async () => {
                  if (!reportData) return;
                  setExportingReport(true);
                  try {
                    const { exportHandoversReportXlsx } = await import('../shared/lib/export');
                    exportHandoversReportXlsx(reportData.items, reportData.timezone);
                  } catch (error) {
                    pushToast({ title: 'Не удалось скачать отчёт', description: error instanceof Error ? error.message : undefined, variant: 'danger' });
                  } finally { setExportingReport(false); }
                }}
              >
                <Download className="h-3.5 w-3.5" />
                {exportingReport ? 'Подготовка отчёта...' : 'Скачать отчёт (.xlsx)'}
              </Button>
            </div>
          </div>

          <div className="flex-1 overflow-auto">
            {reportLoading ? (
              <div className="p-8 text-center text-[13px] text-text-muted">Загрузка отчёта...</div>
            ) : reportError ? (
              <div className="p-8 text-center space-y-2">
                <div className="text-[13px] text-danger">Ошибка загрузки отчёта по передачкам</div>
                <Button size="sm" variant="secondary" onClick={() => void refetchReport()}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Повторить
                </Button>
              </div>
            ) : (reportData?.items.length ?? 0) === 0 ? (
              <div className="p-8">
                <EmptyState
                  title="Забранных передачек не найдено"
                  description="Попробуйте изменить фильтр статуса или дат."
                />
              </div>
            ) : (
              <table className="data-grid w-full text-left border-collapse text-[12px]">
                <thead className="sticky top-0 z-10 bg-surface border-b border-border text-[11px] uppercase tracking-wider text-text-muted">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Заявка</th>
                    <th className="py-2.5 px-3 font-medium">От кого / Комментарий</th>
                    <th className="py-2.5 px-3 font-medium">Кто забрал / Когда</th>
                    <th className="py-2.5 px-3 font-medium">Статус</th>
                    <th className="py-2.5 px-3 font-medium text-right">Сумма ₽</th>
                    <th className="py-2.5 px-3 font-medium text-right">Изначальный ост. ₽</th>
                    <th className="py-2.5 px-3 font-medium text-right">Текущий ост. ₽</th>
                    <th className="py-2.5 px-3 font-medium text-right">Прибыль $</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {reportData!.items.map((o) => {
                    const isReleased = (o.statusWorkflowName ?? o.statusName)?.toLowerCase() === 'релиз';
                    const tz = reportData?.timezone || 'Europe/Moscow';
                    const initRem = o.handoverInitialRemainingRub ?? o.remainingRub;
                    return (
                      <tr
                        key={o.id}
                        onClick={() => navigate(`/sheet?orderId=${encodeURIComponent(o.id)}&tab=payments`)}
                        className="cursor-pointer hover:bg-hover/60"
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-text-primary">
                            №{o.dailyNumber}{' '}
                            <span className="text-[11px] text-text-muted">{o.internalId ?? ('#' + o.orderNumber)}</span>
                          </div>
                          {o.externalId && (
                            <div className="text-[11px] font-mono text-accent">{o.externalId}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 max-w-[240px]">
                          <div className="font-medium text-text-primary">
                            {o.handoverFromEmployeeName ?? '—'}
                          </div>
                          <div className="text-[11px] text-text-muted">
                            {o.handoverInitiatedAt
                              ? formatDateTime(o.handoverInitiatedAt, tz, 'datetime')
                              : '—'}
                          </div>
                          {o.handoverComment && (
                            <div className="mt-1 rounded-sm bg-accent/10 px-2 py-1 text-[11px] leading-4 text-accent line-clamp-3 break-words" title={o.handoverComment}>
                              Передача: {o.handoverComment}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-text-primary">{o.employeeName}</div>
                          <div className="text-[11px] text-text-muted">
                            {SHEET_SHIFT_PERIOD_LABELS[o.shiftPeriod]} ·{' '}
                            {o.handoverClaimedAt ? formatDateTime(o.handoverClaimedAt, tz, 'datetime') : '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={cn(
                              'inline-flex rounded px-2 py-0.5 text-[11px] font-medium border',
                              isReleased
                                ? 'border-success/40 bg-success/15 text-success'
                                : 'border-warning/40 bg-warning/15 text-warning',
                            )}
                          >
                            {o.statusName ?? '—'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">{formatRub(o.rubAmount)}</td>
                        <td className="py-2.5 px-3 text-right font-medium text-text-primary">
                          {formatRub(initRem)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-medium text-warning">
                          {formatRub(o.remainingRub)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-medium text-accent">
                          {formatUsdt(o.profitUsdt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
      <div className="flex-1 overflow-auto p-5">
        {isLoading ? (
          <div className="p-8 text-center text-[13px] text-text-muted">Загрузка передачек...</div>
        ) : isError ? (
          <div className="p-8 max-w-md mx-auto text-center space-y-3">
            <div className="rounded-md border border-danger/40 bg-danger/10 p-4 text-[13px] text-danger">
              Ошибка загрузки передачек: {error instanceof Error ? error.message : 'Ошибка сети'}
            </div>
            <Button size="sm" variant="secondary" onClick={() => void refetch()}>
              <RotateCcw className="h-3.5 w-3.5" />
              Повторить
            </Button>
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            title="Передачек нет"
            description="Сейчас нет заявок, ожидающих передачи."
          />
        ) : (
          <div className="space-y-2.5">
            {items.map((o) => {
              const isOpen =
                o.handoverState === 'OPEN' ||
                (!o.handoverState && (o.statusWorkflowName ?? o.statusName ?? '').toLowerCase().includes('передача'));
              const isAssigned = o.handoverState === 'ASSIGNED';
              const isClaimed = o.handoverState === 'CLAIMED';
              const alreadyHandled = o.employeeId === employeeId || o.alreadyHandled;
              const canClaim =
                !isAdmin && !isClaimed && !alreadyHandled &&
                (isOpen ||
                  isManager ||
                  (isAssigned && o.handoverTargetEmployeeId === employeeId));

              return (
                <div
                  key={o.id}
                  className={cn(
                    'rounded-lg border p-3.5 flex flex-wrap items-center justify-between gap-4 transition-colors',
                    isClaimed
                      ? 'border-border bg-bg opacity-75'
                      : isAssigned
                        ? 'border-info/40 bg-info/10'
                        : 'border-accent/40 bg-accent/10',
                  )}
                >
                  <div className="space-y-1 min-w-0 basis-[320px] grow break-words">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const base = isManager ? '/sheet' : '/';
                          navigate(`${base}?orderId=${encodeURIComponent(o.id)}&tab=payments`);
                        }}
                        className="text-[13px] font-semibold text-text-primary hover:underline"
                      >
                        Заявка №{o.dailyNumber}
                        <span className="ml-1.5 text-[11px] text-text-muted">{o.internalId ?? ('#' + o.orderNumber)}</span>
                      </button>
                      {o.externalId && (
                        <span className="font-mono text-[11px] text-accent bg-accent/10 px-1.5 py-0.5 rounded">
                          ID: {o.externalId}
                        </span>
                      )}
                      {isOpen && (
                        <span className="rounded bg-accent/20 border border-accent/40 px-1.5 py-0.5 text-[10.5px] font-medium text-accent">
                          Открытая передача
                        </span>
                      )}
                      {isAssigned && (
                        <span className="rounded bg-info/20 border border-info/40 px-1.5 py-0.5 text-[10.5px] font-medium text-info inline-flex items-center gap-1">
                          <UserCheck className="h-3 w-3" />
                          Назначена: {o.handoverTargetEmployeeName ?? 'сотруднику'}
                        </span>
                      )}
                      {isClaimed && (
                        <span className="rounded bg-success/20 border border-success/40 px-1.5 py-0.5 text-[10.5px] font-medium text-success inline-flex items-center gap-1">
                          <Check className="h-3 w-3" />
                          Забрал: {o.employeeName}
                        </span>
                      )}
                    </div>

                    <div className="text-[12px] text-text-secondary flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                      <span>
                        От кого:{' '}
                        <strong className="text-text-primary">
                          {o.handoverFromEmployeeName ?? o.employeeName}
                        </strong>{' '}
                        (смена: {SHEET_SHIFT_PERIOD_LABELS[o.shiftPeriod]})
                      </span>
                      <span>
                        Ответственный сейчас: <strong className="text-text-primary">{o.employeeName}</strong>
                      </span>
                      {o.handoverInitiatedAt && (
                        <span>Передана: {formatDateTime(o.handoverInitiatedAt, 'Europe/Moscow', 'datetime')}</span>
                      )}
                    </div>

                    <div className="text-[12px] text-text-secondary flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                      <span>Сумма: <strong className="text-text-primary">{formatRub(o.rubAmount)}</strong></span>
                      <span>Оплачено ({o.paymentsCount} чек.): <strong className="text-success">{formatRub(o.paidRub)}</strong></span>
                      <span>Остаток: <strong className="text-warning">{formatRub(o.remainingRub)}</strong></span>
                      <span>Статус: {o.statusName ?? '—'}</span>
                    </div>

                    {o.handoverComment && (
                      <div className="rounded-md border border-accent/25 bg-accent/10 px-2.5 py-2 text-[11px] leading-5 text-accent whitespace-pre-wrap break-words">
                        <span className="font-semibold">Комментарий при передаче:</span> {o.handoverComment}
                      </div>
                    )}
                  </div>

                  <div className="flex max-w-full flex-wrap items-center gap-2">
                    {isManager && !isClaimed && (
                      <div className="flex max-w-full flex-wrap items-center gap-1.5">
                        <select
                          aria-label={`Назначить заявку ${o.dailyNumber} сотруднику`}
                          value={assignTargets[o.id] ?? o.handoverTargetEmployeeId ?? ''}
                          onChange={(e) =>
                            setAssignTargets((prev) => ({ ...prev, [o.id]: e.target.value }))
                          }
                          className="h-8 rounded-sm border border-border bg-surface px-2 text-[12px] text-text-primary"
                        >
                          <option value="">— Назначить сотруднику —</option>
                          {employees.filter(emp => emp.role !== EmployeeRole.ADMIN && emp.role !== EmployeeRole.TECH_ADMIN && emp.id !== o.employeeId && !o.previousEmployeeIds?.includes(emp.id)).map((emp) => (
                            <option key={emp.id} value={emp.id}>
                              {emp.displayName}
                            </option>
                          ))}
                        </select>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={
                            assignMut.isPending ||
                            o.previousEmployeeIds?.includes(assignTargets[o.id] ?? o.handoverTargetEmployeeId ?? '') ||
                            !(assignTargets[o.id] ?? o.handoverTargetEmployeeId)
                          }
                          onClick={() => {
                            const targetEmployeeId = assignTargets[o.id] ?? o.handoverTargetEmployeeId;
                            if (targetEmployeeId) {
                              assignMut.mutate({ orderId: o.id, targetEmployeeId });
                            }
                          }}
                        >
                          Назначить
                        </Button>
                      </div>
                    )}

                    {!isClaimed && alreadyHandled && (
                      <span className="max-w-[240px] text-[12px] leading-5 text-text-secondary">
                        {o.employeeId === employeeId ? 'Ваша передача. Ожидает другого сотрудника.' : 'Эта заявка уже была у вас.'}
                      </span>
                    )}
                    {canClaim && (
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={claimMut.isPending}
                        onClick={() => {
                          if (!shift) {
                            setStartShiftModalOpen(true);
                            return;
                          }
                          claimMut.mutate(o.id);
                        }}
                      >
                        Забрать
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      <StartShiftModal key={String(startShiftModalOpen)}
        open={startShiftModalOpen}
        isPending={startShiftMut.isPending}
        onClose={() => setStartShiftModalOpen(false)}
        onConfirm={(period) => startShiftMut.mutate(period)}
      />
    </div>
  );
}
