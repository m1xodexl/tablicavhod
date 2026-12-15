import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Download, Power, RotateCcw, X } from '../shared/ui/icons';
import {
  EmployeeRole,
  SHEET_SHIFT_PERIOD_LABELS,
  ShiftDto,
  ShiftSummaryDto,
  formatDateTime,
  formatDurationHuman,
  formatRub,
} from '@processing/shared';
import { api, ApiError } from '../shared/api/client';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { Button } from '../shared/ui/primitives';

interface FinishCheckResponse {
  canFinish: boolean;
  blockingOrders: Array<{
    id: string;
    orderNumber: number;
    dailyNumber: number;
    externalId: string | null;
    rubAmount: string;
    remainingRub: string;
    statusName: string;
  }>;
}

export function FinishShiftModal({
  shift,
  open,
  onClose,
  onFinished,
  onStartNext,
}: {
  shift: ShiftDto | null;
  open: boolean;
  onClose: () => void;
  onFinished?: (report: ShiftSummaryDto) => void;
  onStartNext?: () => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const role = useWorkspaceStore((s) => s.employeeRole) ?? EmployeeRole.EMPLOYEE;
  const [serverError, setServerError] = useState<string | null>(null);
  const [finishedReport, setFinishedReport] = useState<ShiftSummaryDto | null>(null);
  const [offerNext, setOfferNext] = useState(false);
  const [exportingReport, setExportingReport] = useState(false);

  useEffect(() => {
    setServerError(null);
  }, [open, shift?.id]);

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['shifts', 'finish-check', shift?.id],
    queryFn: () => api.get<FinishCheckResponse>(`/shifts/${shift!.id}/finish-check`),
    enabled: open && Boolean(shift?.id) && !finishedReport,
    staleTime: 0,
  });

  const finishMut = useMutation({
    mutationFn: () => api.post<ShiftSummaryDto>(`/shifts/${shift!.id}/finish`),
    onSuccess: (report) => {
      setServerError(null);
      queryClient.setQueryData(['shifts', 'current'], null);
      void queryClient.invalidateQueries({ queryKey: ['shifts'] });
      void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
      pushToast({ title: 'Смена завершена', variant: 'success' });
      if (onFinished) {
        onFinished(report);
        onClose();
      } else {
        setOfferNext(Boolean(shift?.periodEnded));
        setFinishedReport(report);
      }
    },
    onError: (err: unknown) => {
      const msg = err instanceof ApiError ? err.message : 'Не удалось завершить смену';
      setServerError(msg);
      void refetch();
      pushToast({ title: 'Завершение смены заблокировано', description: msg, variant: 'danger' });
    },
  });

  if (!open || (!shift && !finishedReport)) return null;

  if (finishedReport) {
    const tz = finishedReport.timezone || 'Europe/Moscow';
    return (
      <div className="scrim fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
        <div className="w-full max-w-[520px] dialog-panel rounded-lg border border-border bg-surface shadow-2xl">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-success" />
              <h3 className="text-[14px] font-semibold text-text-primary">Отчёт завершённой смены</h3>
            </div>
            <button
              type="button"
              aria-label="Закрыть отчёт"
              onClick={() => {
                setFinishedReport(null);
                onClose();
              }}
              className="rounded-sm p-1 text-text-muted hover:bg-hover hover:text-text-primary"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-4 space-y-3 text-[12px]">
            <div className="divide-y divide-border rounded-md border border-border tabular-nums">
              <div className="px-3 py-2 flex justify-between">
                <span className="text-text-secondary">Сотрудник</span>
                <span className="font-medium text-text-primary">{finishedReport.employeeName}</span>
              </div>
              <div className="px-3 py-2 flex justify-between">
                <span className="text-text-secondary">Выбранная смена</span>
                <span className="font-medium text-text-primary">
                  {finishedReport.shiftPeriod
                    ? SHEET_SHIFT_PERIOD_LABELS[finishedReport.shiftPeriod]
                    : 'Требует проверки'}
                </span>
              </div>
              <div className="px-3 py-2 flex justify-between">
                <span className="text-text-secondary">Начало ({tz})</span>
                <span className="font-medium">{formatDateTime(finishedReport.startedAt, tz, 'datetime')}</span>
              </div>
              <div className="px-3 py-2 flex justify-between">
                <span className="text-text-secondary">Завершение ({tz})</span>
                <span className="font-medium">
                  {finishedReport.endedAt ? formatDateTime(finishedReport.endedAt, tz, 'datetime') : '—'}
                </span>
              </div>
              <div className="px-3 py-2 flex justify-between">
                <span className="text-text-secondary">Общая длительность</span>
                <span>{formatDurationHuman(finishedReport.durationSeconds)}</span>
              </div>
              <div className="px-3 py-2 flex justify-between">
                <span className="text-text-secondary">Заявок (Вход) / Оборот</span>
                <span className="font-medium">
                  {finishedReport.sheetOrdersCount ?? 0} шт. · {formatRub(finishedReport.sheetOrdersRub ?? '0')}
                </span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3">
            <Button variant="secondary" size="sm" disabled={exportingReport} onClick={async () => {
              setExportingReport(true);
              try {
                const { exportShiftSummaryXlsx } = await import('../shared/lib/export');
                exportShiftSummaryXlsx(finishedReport);
              } catch (error) {
                pushToast({ title: 'Не удалось скачать отчёт', description: error instanceof Error ? error.message : undefined, variant: 'danger' });
              } finally { setExportingReport(false); }
            }}>
              <Download className="h-3.5 w-3.5" />
              {exportingReport ? 'Подготовка отчёта...' : 'Скачать отчёт (.xlsx)'}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setFinishedReport(null);
                if (offerNext && onStartNext) onStartNext();
                else onClose();
              }}
            >
              {offerNext && onStartNext ? 'Перейти к новой смене' : 'Закрыть'}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const blocking = data?.blockingOrders ?? [];
  const canFinish = Boolean(data?.canFinish) && !isFetching && !isError;

  const openOrder = (orderId: string) => {
    onClose();
    const base = role === EmployeeRole.EMPLOYEE ? '/' : '/sheet';
    navigate(`${base}?orderId=${encodeURIComponent(orderId)}&tab=info`);
  };

  return (
    <div className="scrim fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-[520px] dialog-panel rounded-lg border border-border bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Power className="h-4 w-4 text-danger" />
            <h3 className="text-[14px] font-semibold text-text-primary">{shift?.periodEnded ? 'Завершите предыдущую смену' : 'Завершение смены'}</h3>
          </div>
          <button
            aria-label="Закрыть" type="button"
            onClick={onClose}
            className="rounded-sm p-1 text-text-muted hover:bg-hover hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {shift?.periodEnded && (
            <p className="text-[12px] leading-5 text-text-secondary">
              Смена началась {formatDateTime(shift.startedAt, 'Europe/Moscow', 'datetime')} МСК.
              Период уже закончился. Завершите смену, чтобы сохранить отчёт и начать новую.
            </p>
          )}
          {isLoading ? (
            <div className="py-4 text-center text-[12px] text-text-muted">
              Проверка незакрытых заявок смены...
            </div>
          ) : isError ? (
            <div className="rounded-md border border-danger/40 bg-danger/10 p-3 text-[12px] text-danger flex items-center justify-between gap-2">
              <span>Не удалось проверить состояние заявок.</span>
              <Button size="sm" variant="secondary" onClick={() => void refetch()}>
                <RotateCcw className="h-3.5 w-3.5" />
                Повторить
              </Button>
            </div>
          ) : blocking.length > 0 ? (
            <div className="space-y-2.5">
              <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-[12px] text-warning flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">
                    Остались заявки со статусом «Нерелиз» ({blocking.length} шт.)
                  </div>
                  <div className="mt-1 text-[11px] text-warning">
                    Завершите работу по этим заявкам (переведите статус в «Релиз») или оформите передачу через карточку заявки.
                  </div>
                </div>
              </div>

              <div className="max-h-[220px] overflow-y-auto divide-y divide-border rounded-md border border-border bg-bg">
                {blocking.map((o) => (
                  <div key={o.id} className="px-3 py-2 flex items-center justify-between gap-2 text-[12px]">
                    <div>
                      <div className="font-medium text-text-primary">
                        Заявка №{o.dailyNumber}{' '}
                        <span className="text-[11px] text-text-muted">(#{o.orderNumber})</span>
                        {o.externalId && (
                          <span className="ml-1.5 font-mono text-[11px] text-accent">{o.externalId}</span>
                        )}
                      </div>
                      <div className="text-[11px] text-text-muted tabular-nums">
                        Сумма: {formatRub(o.rubAmount)} · Остаток: {formatRub(o.remainingRub)} · {o.statusName}
                      </div>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => openOrder(o.id)}>
                      Открыть
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-success/40 bg-success/10 p-3 text-[12px] text-success flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-success shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Все заявки смены закрыты или переданы</div>
                <div className="mt-1 text-[11px] text-success">
                  После завершения смены добавление и изменение заявок в ней будет заблокировано. Прошлая смена останется доступна для просмотра.
                </div>
              </div>
            </div>
          )}

          {serverError && (
            <div className="rounded-md border border-danger/40 bg-danger/10 p-2.5 text-[12px] text-danger">
              {serverError}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={finishMut.isPending}>
            {shift?.periodEnded ? 'Вернуться' : 'Отмена'}
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={!canFinish || finishMut.isPending}
            onClick={() => finishMut.mutate()}
          >
            <Power className="h-3.5 w-3.5" />
            Завершить смену
          </Button>
        </div>
      </div>
    </div>
  );
}
