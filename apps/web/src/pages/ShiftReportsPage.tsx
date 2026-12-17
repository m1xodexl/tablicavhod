import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, ChevronDown, Download, Eye, FileSpreadsheet, RotateCcw, Search, X } from '../shared/ui/icons';
import {
  AdminShiftReportDetailDto,
  EmployeeDto,
  PaginatedResponse,
  SHEET_SHIFT_PERIOD_LABELS,
  SheetPaymentStatus,
  SheetShiftPeriod,
  ShiftSummaryDto,
  formatDateTime,
  formatDurationHuman,
  formatRub,
  formatUsdt,
} from '@processing/shared';
import { api, ApiError } from '../shared/api/client';
import { averageTimeLabel } from '../shared/lib/workTools';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { Button, EmptyState, Input, cn } from '../shared/ui/primitives';
import { ShiftPeriodBadge } from '../widgets/StartShiftModal';

interface AdminReportsListResponse extends PaginatedResponse<ShiftSummaryDto> {
  timezone: string;
}

export function ShiftReportsPage() {
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [shiftPeriod, setShiftPeriod] = useState<'' | SheetShiftPeriod>('');
  const [page, setPage] = useState(1);
  const [previewShiftId, setPreviewShiftId] = useState<string | null>(null);
  const previewTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [reportSearch, setReportSearch] = useState('');
  const [expandedOrders, setExpandedOrders] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setReportSearch('');
    setExpandedOrders(new Set());
  }, [previewShiftId]);

  const { data: employees = [] } = useQuery({
    queryKey: ['employees-list-filter'],
    queryFn: () => api.get<EmployeeDto[]>('/employees'),
  });

  const queryString = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: '50' });
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (employeeId) params.set('employeeId', employeeId);
    if (shiftPeriod) params.set('shiftPeriod', shiftPeriod);
    return params.toString();
  }, [dateFrom, dateTo, employeeId, shiftPeriod, page]);

  useEffect(() => { setPage(1); }, [dateFrom, dateTo, employeeId, shiftPeriod]);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['shifts', 'admin-reports', queryString],
    queryFn: () => api.get<AdminReportsListResponse>(`/shifts/admin-reports?${queryString}`),
  });

  const {
    data: previewDetail,
    isLoading: previewLoading,
    isError: previewError,
  } = useQuery({
    queryKey: ['shifts', 'admin-report-detail', previewShiftId],
    queryFn: () => api.get<AdminShiftReportDetailDto>(`/shifts/admin-reports/${previewShiftId}`),
    enabled: Boolean(previewShiftId),
  });

  const handleDownload = async (shiftId: string) => {
    setDownloadingId(shiftId);
    try {
      const detail = await api.get<AdminShiftReportDetailDto>(`/shifts/admin-reports/${shiftId}`);
      const { exportAdminShiftReportXlsx } = await import('../shared/lib/export');
      exportAdminShiftReportXlsx(detail);
    } catch (err) {
      pushToast({
        title: 'Ошибка скачивания отчёта',
        description: err instanceof ApiError ? err.message : undefined,
        variant: 'danger',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const items = data?.items ?? [];
  const timezone = data?.timezone || 'Europe/Moscow';
  const searchTerm = reportSearch.trim().toLocaleLowerCase('ru-RU').replace(/^#/, '');
  const visibleOrders = (previewDetail?.orders ?? []).filter((order) =>
    !searchTerm || [String(order.dailyNumber), String(order.orderNumber), order.externalId ?? '']
      .some((value) => value.toLocaleLowerCase('ru-RU').includes(searchTerm)),
  );
  const ordersWithPayments = visibleOrders.filter((order) => order.payments.length > 0);
  const allVisibleExpanded = ordersWithPayments.length > 0 && ordersWithPayments.every((order) => expandedOrders.has(order.id));

  const toggleVisiblePayments = () => {
    setExpandedOrders((previous) => {
      const next = new Set(previous);
      ordersWithPayments.forEach((order) => {
        if (allVisibleExpanded) next.delete(order.id);
        else next.add(order.id);
      });
      return next;
    });
  };
  const hasFilters = Boolean(dateFrom || dateTo || employeeId || shiftPeriod);

  const resetFilters = () => {
    setDateFrom('');
    setDateTo('');
    setEmployeeId('');
    setShiftPeriod('');
  };

  return (
    <div className="queue-page flex-1 flex flex-col min-h-0 overflow-hidden">
      <div className="px-5 pt-4 pb-3 border-b border-border bg-bg space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-accent/20 text-accent border border-accent/40">
              <FileSpreadsheet className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-[16px] font-extrabold text-text-primary">Отчёты по сменам</h2>
              <p className="text-[11px] text-text-muted">
                Сохранено на момент завершения смены · Часовой пояс: {timezone}
              </p>
            </div>
          </div>
          <div className="text-[11px] text-text-muted tabular-nums">
            Найдено смен: {data?.total ?? 0}
          </div>
        </div>

        {/* Фильтры */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-[12px] text-text-muted">
            <span>с</span>
            <Input
              aria-label="Дата с"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-8 w-[135px] text-[12px]"
            />
            <span>по</span>
            <Input
              aria-label="Дата по"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-8 w-[135px] text-[12px]"
            />
          </div>

          <select
            aria-label="Фильтр по сотруднику"
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            className="h-8 rounded-sm border border-border bg-surface px-2.5 text-[12px] text-text-primary focus:border-accent focus:outline-none"
          >
            <option value="">Все сотрудники</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.displayName}
              </option>
            ))}
          </select>

          <select
            aria-label="Фильтр по периоду смены"
            value={shiftPeriod}
            onChange={(e) => setShiftPeriod(e.target.value as '' | SheetShiftPeriod)}
            className="h-8 rounded-sm border border-border bg-surface px-2.5 text-[12px] text-text-primary focus:border-accent focus:outline-none"
          >
            <option value="">Все периоды</option>
            <option value="MORNING">Утро</option>
            <option value="EVENING">Вечер</option>
            <option value="NIGHT">Ночь</option>
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 h-8 rounded-sm border border-border bg-surface px-2.5 text-[12px] text-text-secondary hover:bg-hover hover:text-text-primary"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Сбросить
            </button>
          )}
        </div>
      </div>

      {/* Таблица завершённых смен */}
      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="p-8 text-center text-[13px] text-text-muted">Загрузка отчётов по сменам...</div>
        ) : isError ? (
          <div className="p-8 max-w-md mx-auto text-center space-y-3">
            <div className="rounded-md border border-danger/40 bg-danger/10 p-4 text-[13px] text-danger">
              Не удалось загрузить отчёты: {error instanceof Error ? error.message : 'Ошибка сервера'}
            </div>
            <Button size="sm" variant="secondary" onClick={() => void refetch()}>
              <RotateCcw className="h-3.5 w-3.5" />
              Повторить
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="Завершённые смены не найдены"
              description={
                hasFilters
                  ? 'Попробуйте изменить или сбросить фильтры.'
                  : 'Пока нет завершённых смен.'
              }
            />
          </div>
        ) : (
          <table className="data-grid w-full text-left border-collapse text-[12px]">
            <thead className="sticky top-0 z-10 bg-surface border-b border-border text-[11px] uppercase tracking-wider text-text-muted">
              <tr>
                <th className="py-2.5 px-3 font-medium">Сотрудник</th>
                <th className="py-2.5 px-3 font-medium">Период</th>
                <th className="py-2.5 px-3 font-medium">Начало ({timezone})</th>
                <th className="py-2.5 px-3 font-medium">Завершение ({timezone})</th>
                <th className="py-2.5 px-3 font-medium">Длительность</th>
                <th className="py-2.5 px-3 font-medium text-right">Заявки / Прибыль</th>
                <th className="py-2.5 px-3 font-medium text-right">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {items.map((s) => (
                <tr key={s.shiftId} className="hover:bg-hover/60">
                  <td className="py-2.5 px-3 font-medium text-text-primary">{s.employeeName}</td>
                  <td className="py-2.5 px-3">
                    <ShiftPeriodBadge
                      shiftPeriod={s.shiftPeriod}
                      needsReview={s.shiftPeriodNeedsReview}
                      compact
                    />
                  </td>
                  <td className="py-2.5 px-3 text-text-secondary">
                    {formatDateTime(s.startedAt, timezone, 'datetime')}
                  </td>
                  <td className="py-2.5 px-3 text-text-secondary">
                    {s.endedAt ? formatDateTime(s.endedAt, timezone, 'datetime') : '—'}
                  </td>
                  <td className="py-2.5 px-3">{formatDurationHuman(s.durationSeconds)}</td>
                  <td className="py-2.5 px-3 text-right">
                    <div>{s.sheetOrdersCount ?? 0} шт. · {formatRub(s.sheetOrdersRub ?? '0')}</div>
                    <div className="text-[11px] text-warning">
                      {formatUsdt(s.sheetOrdersProfitUsdt ?? '0')}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={(event) => {
                          previewTriggerRef.current = event.currentTarget;
                          setPreviewShiftId(s.shiftId);
                        }}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Предпросмотр
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={downloadingId === s.shiftId}
                        onClick={() => void handleDownload(s.shiftId)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        {downloadingId === s.shiftId ? 'Подготовка...' : 'Скачать'}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {(data?.totalPages ?? 1) > 1 && (
        <div className="shrink-0 border-t border-border bg-surface px-5 py-2.5 flex items-center justify-between text-[12px] text-text-secondary">
          <span>Страница {data?.page} из {data?.totalPages} · всего {data?.total} смен</span>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Назад</Button>
            <Button size="sm" variant="secondary" disabled={page >= (data?.totalPages ?? 1)} onClick={() => setPage((p) => p + 1)}>Далее</Button>
          </div>
        </div>
      )}

      <Dialog.Root open={Boolean(previewShiftId)} onOpenChange={(open) => { if (!open) setPreviewShiftId(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="report-preview-overlay scrim fixed inset-0 z-50 bg-black/65" />
          <Dialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              const trigger = previewTriggerRef.current;
              if (trigger?.isConnected) { event.preventDefault(); trigger.focus(); }
            }}
            className="report-preview-content fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100%-24px)] max-w-[960px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-2xl focus:outline-none"
          >
            <div className="shrink-0 border-b border-border bg-elevated px-4 py-3 sm:px-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Dialog.Title className="text-[15px] font-semibold text-text-primary">Отчёт по смене</Dialog.Title>
                  {previewDetail && (
                    <p className="mt-0.5 text-[12px] text-text-secondary">
                      {previewDetail.shift.employeeName} · {previewDetail.shift.shiftPeriod
                        ? SHEET_SHIFT_PERIOD_LABELS[previewDetail.shift.shiftPeriod]
                        : 'Требует проверки'}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {previewDetail && (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={downloadingId === previewDetail.shift.shiftId}
                      onClick={() => void handleDownload(previewDetail.shift.shiftId)}
                      aria-label={downloadingId === previewDetail.shift.shiftId ? 'Подготовка отчёта' : 'Скачать отчёт в Excel'}
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">{downloadingId === previewDetail.shift.shiftId ? 'Подготовка…' : 'Скачать Excel'}</span>
                      <span className="sm:hidden">{downloadingId === previewDetail.shift.shiftId ? 'Подготовка…' : 'Excel'}</span>
                    </Button>
                  )}
                  <Dialog.Close asChild>
                    <button type="button" className="rounded-md p-2 text-text-secondary hover:bg-hover hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent" aria-label="Закрыть предпросмотр">
                      <X className="h-4 w-4" />
                    </button>
                  </Dialog.Close>
                </div>
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-[12px] sm:p-5">
              {previewLoading ? (
                <div className="py-12 text-center text-text-muted" role="status">Загрузка отчёта…</div>
              ) : previewError || !previewDetail ? (
                <div className="py-8 text-center text-danger" role="alert">Не удалось загрузить детали отчёта смены.</div>
              ) : (
                <>
                  {previewDetail.summary.incompleteOrdersCount > 0 && (
                    <div className="flex items-start gap-2 rounded-lg border border-warning bg-warning/10 px-3 py-2.5 text-warning">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                      <span>Расчёт неполон: у <strong>{previewDetail.summary.incompleteOrdersCount}</strong> заявок не задана площадка или коэффициент у одного из платежей. Итоговая прибыль не является окончательной.</span>
                    </div>
                  )}

                  <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-border bg-bg tabular-nums sm:grid-cols-4">
                    <div className="min-w-0 border-b border-r border-border p-3 sm:border-b-0">
                      <div className="text-[11px] text-text-secondary">Оборот</div>
                      <div className="mt-1 break-words text-[15px] font-semibold text-text-primary">{formatUsdt(previewDetail.summary.totalTurnoverUsdt)}</div>
                      <div className="mt-0.5 text-[11px] text-text-muted">{formatRub(previewDetail.summary.closedRub)}</div>
                    </div>
                    <div className="min-w-0 border-b border-border p-3 sm:border-b-0 sm:border-r">
                      <div className="text-[11px] text-text-secondary">Прибыль</div>
                      <div className="mt-1 break-words text-[15px] font-semibold text-warning">{formatUsdt(previewDetail.summary.totalProfitUsdt)}</div>
                      <div className="mt-0.5 text-[11px] text-text-muted">Спред {previewDetail.summary.spreadPercent}%</div>
                    </div>
                    <div className="min-w-0 border-r border-border p-3">
                      <div className="text-[11px] text-text-secondary">Заявки / релизы</div>
                      <div className="mt-1 text-[15px] font-semibold text-text-primary">{previewDetail.summary.ordersCount} / {previewDetail.summary.releasedOrdersCount}</div>
                      <div className="mt-0.5 text-[11px] text-text-muted">Чеков: {previewDetail.summary.paymentsCount}</div>
                    </div>
                    <div className="min-w-0 p-3">
                      <div className="text-[11px] text-text-secondary">Потеряшки</div>
                      <div className={cn('mt-1 text-[15px] font-semibold', previewDetail.summary.lostPaymentsCount > 0 ? 'text-danger' : 'text-text-primary')}>{previewDetail.summary.lostPaymentsCount}</div>
                      <div className="mt-0.5 text-[11px] text-text-muted">{formatRub(previewDetail.summary.lostPaymentsRub)}</div>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <section className="rounded-lg border border-border p-3">
                      <h4 className="font-semibold text-text-primary">Время смены</h4>
                      <dl className="mt-2 space-y-1.5 text-text-secondary">
                        <div className="flex justify-between gap-2"><dt>Начало</dt><dd className="text-right tabular-nums">{formatDateTime(previewDetail.shift.startedAt, previewDetail.shift.timezone || timezone, 'datetime')}</dd></div>
                        <div className="flex justify-between gap-2"><dt>Завершение</dt><dd className="text-right tabular-nums">{previewDetail.shift.endedAt ? formatDateTime(previewDetail.shift.endedAt, previewDetail.shift.timezone || timezone, 'datetime') : '—'}</dd></div>
                        <div className="flex justify-between gap-2"><dt>Длительность</dt><dd className="font-medium text-text-primary">{formatDurationHuman(previewDetail.shift.durationSeconds)}</dd></div>
                      </dl>
                      <p className="mt-2 text-[11px] text-text-muted">Часовой пояс: {previewDetail.shift.timezone || timezone}</p>
                    </section>
                    <section className="rounded-lg border border-border p-3">
                      <h4 className="font-semibold text-text-primary">Дополнительно</h4>
                      <dl className="mt-2 space-y-1.5 text-text-secondary">
                        <div className="flex justify-between gap-2" title="От создания или получения до релиза или отправки в передачки">
                          <dt>Среднее время заявки</dt>
                          <dd className="text-right tabular-nums">{averageTimeLabel(previewDetail.averageSeconds)}
                            {!!previewDetail.timedOrders && ' · ' + previewDetail.timedOrders + ' шт.'}</dd>
                        </div>
                        <div className="flex justify-between gap-2"><dt>Остаток</dt><dd className="text-right tabular-nums">{formatRub(previewDetail.summary.totalRemainingRub)}</dd></div>
                        {previewDetail.summary.underfillRub != null && <>
                          <div className="flex justify-between gap-2"><dt>Недоливы</dt><dd className="tabular-nums">{formatRub(previewDetail.summary.underfillRub)}</dd></div>
                          <div className="flex justify-between gap-2"><dt>Переливы</dt><dd className="tabular-nums">{formatRub(previewDetail.summary.overfillRub ?? '0')}</dd></div>
                        </>}
                        <div className="flex justify-between gap-2"><dt>Закрыто потеряшек</dt><dd className="text-right tabular-nums">{previewDetail.lostClosures.length}</dd></div>
                        <div className="flex justify-between gap-2"><dt>Сумма закрытых</dt><dd className="text-right tabular-nums">{formatRub(previewDetail.lostClosures.reduce((sum, closure) => sum + Number(closure.rubAmount), 0))} · {formatUsdt(previewDetail.lostClosures.reduce((sum, closure) => sum + Number(closure.usdtAmount), 0))}</dd></div>
                      </dl>
                      {previewDetail.lostClosures.length > 0 && (
                        <ul className="mt-2 space-y-1 border-t border-border pt-2 text-[11px] text-text-secondary">
                          {previewDetail.lostClosures.map((closure) => (
                            <li key={closure.id}>Заявка #{closure.orderNumber} · {formatRub(closure.rubAmount)} · {formatUsdt(closure.usdtAmount)} · {formatDateTime(closure.closedAt, previewDetail.shift.timezone || timezone, 'datetime')}</li>
                          ))}
                        </ul>
                      )}
                    </section>
                  </div>

                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-[13px] font-semibold text-text-primary">Заявки и платежи смены ({previewDetail.orders.length})</h4>
                      <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                        <div className="relative min-w-[180px] flex-1 sm:w-[220px] sm:flex-none">
                          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
                          <Input value={reportSearch} onChange={(event) => setReportSearch(event.target.value)} aria-label="Поиск по номеру или ID заявки" placeholder="Номер или ID заявки…" className="h-8 pl-8 text-[12px]" />
                        </div>
                        <Button size="sm" variant="secondary" disabled={ordersWithPayments.length === 0} onClick={toggleVisiblePayments} className="h-8">
                          {allVisibleExpanded ? 'Свернуть все чеки' : 'Развернуть все чеки'}
                        </Button>
                      </div>
                    </div>
                    {previewDetail.orders.length === 0 ? (
                      <div className="rounded-lg border border-border p-4 text-center text-text-muted">Заявок в этой смене нет.</div>
                    ) : visibleOrders.length === 0 ? (
                      <div className="rounded-lg border border-border p-4 text-center text-text-muted">По этому номеру или ID заявки не найдены.</div>
                    ) : (
                      <div className="space-y-2">
                        {visibleOrders.map((order) => {
                          const expanded = expandedOrders.has(order.id);
                          return (
                            <article key={order.id} className="overflow-hidden rounded-lg border border-border bg-bg">
                              <div className="flex flex-wrap items-start justify-between gap-2 p-3 tabular-nums">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-text-primary">№{order.dailyNumber}</span>
                                    {order.externalId && <span className="break-all font-mono text-[11px] text-accent">{order.externalId}</span>}
                                    <span className="rounded border border-border bg-elevated px-1.5 py-0.5 text-[10.5px]">{order.statusName ?? '—'}</span>
                                    {order.hasIncompleteCalculation && <span className="rounded border border-warning bg-warning/10 px-1.5 py-0.5 text-[10.5px] text-warning">Неполный расчёт</span>}
                                  </div>
                                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-text-secondary">
                                    <span>Курс: {order.rate}</span>
                                    <span>Сумма: {formatRub(order.rubAmount)}</span>
                                    <span>Оплачено: {formatRub(order.paidRub)}</span>
                                    <span>{Number(order.remainingRub) < 0 ? 'Перелив' : 'Остаток'} {formatRub(Math.abs(Number(order.remainingRub)))}</span>
                                    <span className="font-medium text-warning">Прибыль: {formatUsdt(order.profitUsdt)}</span>
                                  </div>
                                </div>
                                {order.payments.length > 0 && (
                                  <button
                                    type="button"
                                    aria-expanded={expanded}
                                    aria-controls={`report-payments-${order.id}`}
                                    onClick={() => setExpandedOrders((previous) => {
                                      const next = new Set(previous);
                                      if (next.has(order.id)) next.delete(order.id);
                                      else next.add(order.id);
                                      return next;
                                    })}
                                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-elevated px-2.5 text-text-secondary transition-colors hover:bg-hover hover:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                                  >
                                    Чеки: {order.payments.length}
                                    {order.payments.some((payment) => payment.status === SheetPaymentStatus.LOST) && <span className="rounded bg-critical px-1.5 py-0.5 text-[10px] font-semibold text-white">Потеряшка</span>}
                                    <ChevronDown className={cn('h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none', expanded && 'rotate-180')} />
                                  </button>
                                )}
                              </div>
                              {order.payments.length > 0 && (
                                <div id={`report-payments-${order.id}`} aria-hidden={!expanded} className={cn('grid transition-[grid-template-rows,opacity] duration-200 motion-reduce:transition-none', expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
                                  <div className="min-h-0 overflow-hidden">
                                    <div className="space-y-1.5 border-t border-border p-3">
                                      {order.payments.map((payment, index) => {
                                        const isLost = payment.status === SheetPaymentStatus.LOST;
                                        return (
                                          <div key={payment.id} className={cn('flex flex-wrap items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-[11px] tabular-nums', isLost ? 'border-danger bg-danger/20 text-danger' : 'border-border bg-surface text-text-secondary')}>
                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                              <span>#{index + 1}</span>
                                              <span className="font-medium text-text-primary">{formatRub(payment.rubAmount)}</span>
                                              <span className="text-info">{formatUsdt(payment.usdtAmount)}</span>
                                              <span>{payment.merchantName && payment.coefficient !== null ? `${payment.merchantName} ×${Number(payment.coefficient)}` : 'Нет площадки (расчёт неполон)'}</span>
                                            </div>
                                            <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold', isLost ? 'bg-critical text-white' : 'bg-elevated text-text-secondary')}>{isLost ? 'Потеряшка' : 'Проведён'}</span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
