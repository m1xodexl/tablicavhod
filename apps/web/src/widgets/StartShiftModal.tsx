import { useState } from 'react';
import { Moon, Play, Sun, Sunset } from '../shared/ui/icons';
import { SHEET_SHIFT_PERIOD_LABELS, SheetShiftPeriod } from '@processing/shared';
import { Button, Modal, cn } from '../shared/ui/primitives';

export function PeriodChoice({ value, onChange }: {
  value: SheetShiftPeriod | null;
  onChange: (period: SheetShiftPeriod) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-xs font-medium text-text-secondary">Выберите смену</legend>
      <div className="grid grid-cols-3 gap-2">
        {([['MORNING', Sun], ['EVENING', Sunset], ['NIGHT', Moon]] as const).map(([period, Icon]) => (
          <button type="button" key={period} aria-pressed={value === period} onClick={() => onChange(period)}
            className={cn('flex h-10 items-center justify-center gap-1.5 rounded-lg border text-[13px] font-medium',
              value === period ? 'border-accent bg-accent/10 text-accent' : 'border-border bg-surface text-text-primary hover:bg-hover')}>
            <Icon className="h-4 w-4" />{SHEET_SHIFT_PERIOD_LABELS[period]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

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
  onConfirm: (period: SheetShiftPeriod) => void;
}) {
  const [period, setPeriod] = useState<SheetShiftPeriod | null>(null);
  return (
    <Modal open={open} onOpenChange={(value) => { if (!value && !isPending) onClose(); }}
      title="Начало смены" maxWidth="max-w-[440px]">
      <PeriodChoice value={period} onChange={setPeriod} />
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onClose} disabled={isPending}>Отмена</Button>
        <Button variant="primary" size="sm" disabled={isPending || !period} onClick={() => period && onConfirm(period)}>
          <Play className="h-3.5 w-3.5" />
          Начать смену
        </Button>
      </div>
    </Modal>
  );
}
