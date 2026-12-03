import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Download, Power, RotateCcw, X } from 'lucide-react';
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
}: {
  shift: ShiftDto | null;
  open: boolean;
  onClose: () => void;
  onFinished?: (report: ShiftSummaryDto) => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const role = useWorkspaceStore((s) => s.employeeRole) ?? EmployeeRole.EMPLOYEE;
  const [serverError, setServerError] = useState<string | null>(null);
  const [finishedReport, setFinishedReport] = useState<ShiftSummaryDto | null>(null);
  const [exportingReport, setExportingReport] = useState(false);
  const [finishAttempts, setFinishAttempts] = useState(0);
  const attemptsRef = useRef(0);

  useEffect(() => {
    attemptsRef.current = 0;
    setFinishAttempts(0);
    setServerError(null);
  }, [open, shift?.id]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['shifts', 'finish-check', shift?.id],
    queryFn: () => api.get<FinishCheckResponse>(`/shifts/${shift!.id}/finish-check`),
    enabled: open && Boolean(shift?.id) && !finishedReport,
    staleTime: 0,
  });

  const finishMut = useMutation({
    mutationFn: (force: boolean) => api.post<ShiftSummaryDto>(`/shifts/${shift!.id}/finish`, { force }),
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
        setFinishedReport(report);
      }
    },
    onError: (err: unknown) => {
      const msg = err instanceof ApiError ? err.message : 'Не удалось завершить смену';
      setServerError(msg);
      attemptsRef.current = 0;
      setFinishAttempts(0);
      void refetch();
      pushToast({ title: 'Завершение смены заблокировано', description: msg, variant: 'danger' });
    },
  });

  if (!open || (!shift && !finishedReport)) return null;

  if (finishedReport) {
    const tz = finishedReport.timezone || 'Europe/Moscow';
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
        <div className="w-full max-w-[520px] rounded-[8px] border border-border bg-surface shadow-2xl">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <h3 className="text-[14px] font-semibold text-text-primary">Отчёт завершённой смены</h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setFinishedReport(null);
                onClose();
              }}
              className="rounded-[4px] p-1 text-text-muted hover:bg-hover hover:text-text-primary"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-4 space-y-3 text-[12px]">
            <div className="divide-y divide-border rounded-[6px] border border-border tabular-nums">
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
          <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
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
                onClose();
              }}
            >
              Закрыть
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const blocking = data?.blockingOrders ?? [];
  const canFinish = Boolean(data?.canFinish) && !isLoading && !isError;

  const openOrder = (orderId: string) => {
    onClose();
    const base = role === EmployeeRole.EMPLOYEE ? '/' : '/sheet';
    navigate(`${base}?orderId=${encodeURIComponent(orderId)}&tab=info`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-[520px] rounded-[8px] border border-border bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Power className="h-4 w-4 text-danger" />
            <h3 className="text-[14px] font-semibold text-text-primary">Завершение смены</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[4px] p-1 text-text-muted hover:bg-hover hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {isLoading ? (
            <div className="py-4 text-center text-[12px] text-text-muted">
              Проверка незакрытых заявок смены...
            </div>
          ) : isError ? (
            <div className="rounded-[6px] border border-danger/40 bg-danger/10 p-3 text-[12px] text-danger flex items-center justify-between gap-2">
              <span>Не удалось проверить состояние заявок.</span>
              <Button size="sm" variant="secondary" onClick={() => void refetch()}>
                <RotateCcw className="h-3.5 w-3.5" />
                Повторить
              </Button>
            </div>
          ) : blocking.length > 0 ? (
            <div className="space-y-2.5">
              <div className="rounded-[6px] border border-amber-500/40 bg-amber-500/10 p-3 text-[12px] text-amber-200 flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">
                    Остались заявки со статусом «Нерелиз» ({blocking.length} шт.)
                  </div>
                  <div className="mt-1 text-[11px] text-amber-200/80">
                    Завершите работу по этим заявкам (переведите статус в «Релиз») или оформите передачу через карточку заявки.
                  </div>
                  <div className="mt-1 text-[11px] text-amber-200/80">
                    Если нужно уйти сейчас, нажмите «Завершить смену» 7 раз. Заявки останутся незакрытыми в этой смене; тимлид или администратор сможет назначить их на передачу.
                  </div>
                </div>
              </div>

              <div className="max-h-[220px] overflow-y-auto divide-y divide-border rounded-[6px] border border-border bg-bg">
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
            <div className="rounded-[6px] border border-emerald-500/40 bg-emerald-500/10 p-3 text-[12px] text-emerald-200 flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Все заявки смены закрыты или переданы</div>
                <div className="mt-1 text-[11px] text-emerald-200/80">
                  После завершения смены добавление и изменение заявок в ней будет заблокировано. Прошлая смена останется доступна для просмотра.
                </div>
              </div>
            </div>
          )}

          {serverError && (
            <div className="rounded-[6px] border border-danger/40 bg-danger/10 p-2.5 text-[12px] text-danger">
              {serverError}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={finishMut.isPending}>
            Отмена
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={isLoading || isError || (!canFinish && blocking.length === 0) || finishMut.isPending}
            onClick={() => {
              if (canFinish) {
                finishMut.mutate(false);
                return;
              }
              const nextAttempt = attemptsRef.current + 1;
              attemptsRef.current = nextAttempt;
              setFinishAttempts(nextAttempt);
              if (nextAttempt >= 7) finishMut.mutate(true);
            }}
          >
            <Power className="h-3.5 w-3.5" />
            Завершить смену
            {blocking.length > 0 && ` (${Math.min(finishAttempts, 7)}/7)`}
          </Button>
        </div>
      </div>
    </div>
  );
}
