import { useState } from 'react';
import { Moon, Play, Sun, Sunset, X } from '../shared/ui/icons';
import { SHEET_SHIFT_PERIOD_LABELS, SheetShiftPeriod } from '@processing/shared';
import { Button, cn } from '../shared/ui/primitives';

export const SHIFT_PERIOD_OPTIONS: Array<{
  value: SheetShiftPeriod;
  label: string;
  icon: typeof Sun;
}> = [
  {
    value: 'MORNING',
    label: 'Утро',
    icon: Sun,
  },
  {
    value: 'EVENING',
    label: 'Вечер',
    icon: Sunset,
  },
  {
    value: 'NIGHT',
    label: 'Ночь',
    icon: Moon,
  },
];

export function ShiftPeriodBadge({
  shiftPeriod,
  needsReview,
  compact = false,
}: {
  shiftPeriod?: SheetShiftPeriod | null;
  needsReview?: boolean;
  compact?: boolean;
}) {
  if (shiftPeriod) {
    return (
      <span
        className={cn(
          'inline-flex items-center text-accent font-medium',
          compact
            ? 'text-[11px]'
            : 'rounded-sm border border-accent/40 bg-accent/15 px-2 py-0.5 text-[11px]',
        )}
      >
        {SHEET_SHIFT_PERIOD_LABELS[shiftPeriod]}
      </span>
    );
  }
  if (needsReview) {
    return (
      <span
        title="Период старой смены не определён достоверно и требует проверки"
        className={cn(
          'inline-flex items-center rounded-sm border border-warning/40 bg-warning/15 text-warning font-medium',
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]',
        )}
      >
        Требует проверки
      </span>
    );
  }
  return null;
}

export function StartShiftModal({
  open,
  isPending,
  onClose,
  onConfirm,
}: {
  open: boolean;
  isPending?: boolean;
  onClose: () => void;
  onConfirm: (shiftPeriod: SheetShiftPeriod) => void;
}) {
  const [selected, setSelected] = useState<SheetShiftPeriod | null>(null);

  if (!open) return null;

  return (
    <div className="scrim fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-[440px] dialog-panel rounded-lg border border-border bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-[14px] font-semibold text-text-primary">Выбор смены перед началом работы</h3>
          <button
            aria-label="Закрыть" type="button"
            onClick={onClose}
            className="rounded-sm p-1 text-text-muted hover:bg-hover hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-2.5">
          {SHIFT_PERIOD_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = selected === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSelected(opt.value)}
                className={cn(
                  'w-full flex items-center gap-3 rounded-md border px-3.5 py-3 text-left transition-colors',
                  active
                    ? 'border-accent bg-accent/15 text-text-primary'
                    : 'border-border bg-elevated/50 text-text-secondary hover:bg-hover hover:text-text-primary',
                )}
              >
                <span
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-md border',
                    active
                      ? 'border-accent/50 bg-accent/20 text-accent'
                      : 'border-border bg-surface text-text-muted',
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold text-text-primary">{opt.label}</div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={isPending}>
            Отмена
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!selected || isPending}
            onClick={() => selected && onConfirm(selected)}
          >
            <Play className="h-3.5 w-3.5" />
            Начать смену
          </Button>
        </div>
      </div>
    </div>
  );
}
