import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import { AlertTriangle, X } from '../shared/ui/icons';
import { formatRub, formatUsdt } from '@processing/shared';
import { Button, Input } from '../shared/ui/primitives';

export interface LostCasePreviewInfo {
  orderNumber?: number;
  dailyNumber?: number;
  telegram?: string | null;
  telegramId?: string | null;
  fullName?: string | null;
  requisite?: string | null;
  bankName?: string | null;
  merchantName?: string | null;
  rubAmount: string;
  usdtAmount: string;
  initialPlatformOrderId?: string | null;
  initialComment?: string | null;
}

export function LostCaseModal({
  open,
  preview,
  isPending,
  onClose,
  onConfirm,
}: {
  open: boolean;
  preview: LostCasePreviewInfo | null;
  isPending?: boolean;
  onClose: () => void;
  onConfirm: (payload: { platformOrderId: string | null; comment: string | null }) => void;
}) {
  const [platformOrderId, setPlatformOrderId] = useState('');
  const [comment, setComment] = useState('');

  useEffect(() => {
    if (open && preview) {
      setPlatformOrderId(preview.initialPlatformOrderId ?? '');
      setComment(preview.initialComment ?? '');
    }
  }, [open, preview]);

  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!isPending) onClose();
      }
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [open, isPending, onClose]);

  if (!open || !preview) return null;

  const tgText = [preview.telegram, preview.telegramId ? `ID: ${preview.telegramId}` : null]
    .filter(Boolean)
    .join(' · ');

  return createPortal(
    <div
      className="scrim fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        role="dialog" aria-modal="true" aria-label="Перевести в потеряшки"
        className="w-full max-w-[460px] max-h-full overflow-y-auto break-words dialog-panel rounded-lg border border-border bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-danger/40 bg-danger/15 text-danger">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-[14px] font-semibold text-text-primary">
                Перевести в потеряшки
                {preview.dailyNumber ? ` · Заявка №${preview.dailyNumber}` : ''}
              </h3>
              <p className="text-[11px] text-text-muted">
                Кейс сразу попадёт в общий пул потеряшек
              </p>
            </div>
          </div>
          <button
            aria-label="Закрыть" type="button"
            onClick={onClose}
            className="rounded-sm p-1 text-text-muted hover:bg-hover hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          {/* Автоматически подтянутые данные из заявки */}
          <div className="rounded-lg border border-border bg-bg p-3 space-y-1.5 text-[12px]">
            <div className="text-[10.5px] uppercase tracking-wider text-text-muted mb-1">
              Данные из заявки
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              <div>
                <span className="text-text-muted">Telegram: </span>
                <span className="text-text-primary font-medium">{tgText || '—'}</span>
              </div>
              <div>
                <span className="text-text-muted">Получатель: </span>
                <span className="text-text-primary font-medium">{preview.fullName || '—'}</span>
              </div>
              <div>
                <span className="text-text-muted">Реквизит: </span>
                <span className="text-text-primary font-mono text-[11.5px]">
                  {preview.requisite || '—'}
                </span>
              </div>
              <div>
                <span className="text-text-muted">Банк: </span>
                <span className="text-text-primary">{preview.bankName || '—'}</span>
              </div>
              <div>
                <span className="text-text-muted">Площадка: </span>
                <span className="text-text-primary">{preview.merchantName || '—'}</span>
              </div>
              <div className="tabular-nums">
                <span className="text-text-muted">Сумма: </span>
                <span className="text-danger font-semibold">
                  {formatRub(preview.rubAmount)}
                </span>{' '}
                <span className="text-text-muted text-[11px]">
                  ({formatUsdt(preview.usdtAmount)})
                </span>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-text-muted mb-1">
              ID ордера <span className="text-text-muted/70">(необязательно)</span>
            </label>
            <Input
              value={platformOrderId}
              onChange={(e) => setPlatformOrderId(e.target.value)}
              placeholder="Введите ID ордера..."
              className="h-[32px] text-[12px]"
            />
          </div>

          <div>
            <label className="block text-[11px] text-text-muted mb-1">
              Комментарий <span className="text-text-muted/70">(причина / статус)</span>
            </label>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Например: Ждём пруф от 7X"
              rows={2}
              className="w-full resize-y rounded-md border border-border bg-bg px-2.5 py-2 text-[12px] text-text-primary focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={isPending}>
            Отмена
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={isPending}
            onClick={() =>
              onConfirm({
                platformOrderId: platformOrderId.trim() || null,
                comment: comment.trim() || null,
              })
            }
          >
            Перевести в потеряшки
          </Button>
        </div>
      </div>
    </div>, document.body,
  );
}
