import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Download, Eye, FileSpreadsheet, RotateCcw, X } from 'lucide-react';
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
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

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
  const hasFilters = Boolean(dateFrom || dateTo || employeeId || shiftPeriod);

  const resetFilters = () => {
    setDateFrom('');
    setDateTo('');
    setEmployeeId('');
    setShiftPeriod('');
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      <div className="px-5 pt-4 pb-3 border-b border-border bg-surface/50 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] bg-accent/20 text-accent border border-accent/40">
              <FileSpreadsheet className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-[14px] font-semibold text-text-primary">Отчёты по сменам</h2>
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
            className="h-8 rounded-[5px] border border-border bg-surface px-2.5 text-[12px] text-text-primary focus:border-accent focus:outline-none"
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
            className="h-8 rounded-[5px] border border-border bg-surface px-2.5 text-[12px] text-text-primary focus:border-accent focus:outline-none"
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
              className="inline-flex items-center gap-1 h-8 rounded-[5px] border border-border bg-surface px-2.5 text-[12px] text-text-secondary hover:bg-hover hover:text-text-primary"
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
            <div className="rounded-[6px] border border-danger/40 bg-danger/10 p-4 text-[13px] text-danger">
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
          <table className="w-full text-left border-collapse text-[12px]">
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
                    <div className="text-[11px] text-amber-400">
                      {formatUsdt(s.sheetOrdersProfitUsdt ?? '0')}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setPreviewShiftId(s.shiftId)}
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

      {/* Модалка предпросмотра отчёта (только чтение) */}
      {previewShiftId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-[960px] max-h-[90vh] flex flex-col rounded-[8px] border border-border bg-surface shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5 bg-elevated/40">
              <div>
                <h3 className="text-[15px] font-semibold text-text-primary">
                  Предпросмотр отчёта смены
                </h3>
                {previewDetail && (
                  <p className="text-[11px] text-text-muted">
                    {previewDetail.shift.employeeName} ·{' '}
                    {previewDetail.shift.shiftPeriod
                      ? SHEET_SHIFT_PERIOD_LABELS[previewDetail.shift.shiftPeriod]
                      : 'Требует проверки'}{' '}
                    · Часовой пояс: {previewDetail.shift.timezone || timezone}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {previewDetail && (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={downloadingId === previewDetail.shift.shiftId}
                    onClick={() => void handleDownload(previewDetail.shift.shiftId)}
                  >
                    <Download className="h-3.5 w-3.5" />
                    {downloadingId === previewDetail.shift.shiftId ? 'Подготовка отчёта...' : 'Скачать отчёт (.xlsx)'}
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewShiftId(null)}
                  className="rounded-[4px] p-1.5 text-text-muted hover:bg-hover hover:text-text-primary"
                  aria-label="Закрыть предпросмотр"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-[12px]">
              {previewLoading ? (
                <div className="py-12 text-center text-text-muted">Загрузка отчёта...</div>
              ) : previewError || !previewDetail ? (
                <div className="py-8 text-center text-danger">
                  Не удалось загрузить детали отчёта смены.
                </div>
              ) : (
                <>
                  {/* Предупреждение о неполном расчёте */}
                  {previewDetail.summary.incompleteOrdersCount > 0 && (
                    <div className="rounded-[6px] border border-amber-500/50 bg-amber-500/15 px-3.5 py-2.5 flex items-center gap-2.5 text-amber-200">
                      <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                      <span>
                        Расчёт неполон: у{' '}
                        <strong>{previewDetail.summary.incompleteOrdersCount}</strong> заявок не задана
                        площадка или коэффициент у одного из платежей — итоговая прибыль не является окончательной.
                      </span>
                    </div>
                  )}

                  {/* Время смены и основные метрики */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-[6px] border border-border divide-y divide-border tabular-nums">
                      <div className="px-3 py-2 flex justify-between">
                        <span className="text-text-muted">Сотрудник</span>
                        <span className="font-medium text-text-primary">{previewDetail.shift.employeeName}</span>
                      </div>
                      <div className="px-3 py-2 flex justify-between items-center">
                        <span className="text-text-muted">Период смены</span>
                        <ShiftPeriodBadge
                          shiftPeriod={previewDetail.shift.shiftPeriod}
                          needsReview={previewDetail.shift.shiftPeriodNeedsReview}
                          compact
                        />
                      </div>
                      <div className="px-3 py-2 flex justify-between">
                        <span className="text-text-muted">
                          Начало ({previewDetail.shift.timezone || timezone})
                        </span>
                        <span>
                          {formatDateTime(
                            previewDetail.shift.startedAt,
                            previewDetail.shift.timezone || timezone,
                            'datetime',
                          )}
                        </span>
                      </div>
                      <div className="px-3 py-2 flex justify-between">
                        <span className="text-text-muted">
                          Завершение ({previewDetail.shift.timezone || timezone})
                        </span>
                        <span>
                          {previewDetail.shift.endedAt
                            ? formatDateTime(
                                previewDetail.shift.endedAt,
                                previewDetail.shift.timezone || timezone,
                                'datetime',
                              )
                            : '—'}
                        </span>
                      </div>
                      <div className="px-3 py-2 flex justify-between">
                        <span className="text-text-muted">Длительность смены</span>
                        <span className="font-medium text-text-primary">{formatDurationHuman(previewDetail.shift.durationSeconds)}</span>
                      </div>
                    </div>

                    <div className="rounded-[6px] border border-border divide-y divide-border tabular-nums">
                      <div className="px-3 py-2 flex justify-between">
                        <span className="text-text-muted">Заявок / Релизов / Платежей</span>
                        <span className="font-medium text-text-primary">
                          {previewDetail.summary.ordersCount} / {previewDetail.summary.releasedOrdersCount} /{' '}
                          {previewDetail.summary.paymentsCount}
                        </span>
                      </div>
                      <div className="px-3 py-2 flex justify-between">
                        <span className="text-text-muted">Потеряшки</span>
                        <span className="font-medium text-rose-300">
                          {previewDetail.summary.lostPaymentsCount} шт. ({formatRub(previewDetail.summary.lostPaymentsRub)})
                        </span>
                      </div>
                      <div className="px-3 py-2">
                        <div className="font-medium">Закрыто потеряшек: {previewDetail.lostClosures.length}</div>
                        <div>{formatRub(previewDetail.lostClosures.reduce((a, c) => a + Number(c.rubAmount), 0))} · {formatUsdt(previewDetail.lostClosures.reduce((a, c) => a + Number(c.usdtAmount), 0))}</div>
                        {previewDetail.lostClosures.map((c) => <div key={c.id} className="text-text-secondary">Заявка #{c.orderNumber} · {formatRub(c.rubAmount)} · {formatUsdt(c.usdtAmount)} · {formatDateTime(c.closedAt, previewDetail.shift.timezone || timezone, 'datetime')}</div>)}
                      </div>
                      <div className="px-3 py-2 flex justify-between">
                        <span className="text-text-muted">Оборот RUB / USDT</span>
                        <span className="font-medium text-text-primary">
                          {formatRub(previewDetail.summary.closedRub)} · {formatUsdt(previewDetail.summary.totalTurnoverUsdt)}
                        </span>
                      </div>
                      <div className="px-3 py-2 flex justify-between">
                        <span className="text-text-muted">Остаток RUB</span>
                        <span className="text-amber-300 font-medium">
                          {formatRub(previewDetail.summary.totalRemainingRub)}
                        </span>
                      </div>
                      <div className="px-3 py-2 flex justify-between">
                        <span className="text-text-muted">
                          Прибыль USDT / Спред
                          {previewDetail.summary.incompleteOrdersCount > 0 && ' (неполный расчёт)'}
                        </span>
                        <span className="font-semibold text-amber-400">
                          {formatUsdt(previewDetail.summary.totalProfitUsdt)} · {previewDetail.summary.spreadPercent}%
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Список заявок и платежей этой смены (только чтение) */}
                  <div className="space-y-2">
                    <h4 className="text-[13px] font-semibold text-text-primary">
                      Заявки и платежи смены ({previewDetail.orders.length})
                    </h4>
                    {previewDetail.orders.length === 0 ? (
                      <div className="rounded-[6px] border border-border p-4 text-center text-text-muted">
                        Заявок в этой смене нет.
                      </div>
                    ) : (
                      <div className="divide-y divide-border rounded-[6px] border border-border">
                        {previewDetail.orders.map((o) => (
                          <div key={o.id} className="p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-text-primary">
                                  №{o.dailyNumber}
                                </span>
                                {o.externalId && (
                                  <span className="font-mono text-[11px] text-accent">{o.externalId}</span>
                                )}
                                <span className="rounded border border-border bg-elevated px-1.5 py-0.5 text-[10.5px]">
                                  {o.statusName ?? '—'}
                                </span>
                                {o.hasIncompleteCalculation && (
                                  <span className="rounded bg-amber-500/20 border border-amber-500/40 px-1.5 py-0.5 text-[10.5px] text-amber-300">
                                    Неполный расчёт
                                  </span>
                                )}
                              </div>
                              <div className="text-text-secondary flex flex-wrap gap-3">
                                <span>Курс: {o.rate}</span>
                                <span>Сумма: {formatRub(o.rubAmount)}</span>
                                <span>Оплачено: {formatRub(o.paidRub)}</span>
                                <span>Остаток: {formatRub(o.remainingRub)}</span>
                                <span className="text-amber-400 font-medium">
                                  Прибыль: {formatUsdt(o.profitUsdt)}
                                </span>
                              </div>
                            </div>

                            {o.payments.length > 0 && (
                              <div className="pl-3 space-y-1">
                                {o.payments.map((p, idx) => {
                                  const isLost = p.status === SheetPaymentStatus.LOST;
                                  return (
                                    <div
                                      key={p.id}
                                      className={cn(
                                        'flex flex-wrap items-center justify-between gap-2 rounded border px-2.5 py-1 text-[11px] tabular-nums',
                                        isLost
                                          ? 'border-rose-500/60 bg-rose-600/20 text-rose-100'
                                          : 'border-border bg-bg text-text-secondary',
                                      )}
                                    >
                                      <div className="flex items-center gap-2">
                                        <span>#{idx + 1}</span>
                                        <span className="font-medium text-text-primary">{formatRub(p.rubAmount)}</span>
                                        <span className="text-sky-400">{formatUsdt(p.usdtAmount)}</span>
                                        <span>
                                          {p.merchantName && p.coefficient !== null
                                            ? `${p.merchantName} ×${Number(p.coefficient)}`
                                            : 'Нет площадки (расчёт неполон)'}
                                        </span>
                                      </div>
                                      <span
                                        className={cn(
                                          'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                          isLost
                                            ? 'bg-rose-600 text-white'
                                            : 'bg-elevated text-text-secondary',
                                        )}
                                      >
                                        {isLost ? 'Потеряшка' : 'Проведён'}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
