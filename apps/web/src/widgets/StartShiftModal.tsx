import { useEffect, useState } from 'react';
import { Moon, Play, Sun, Sunset } from '../shared/ui/icons';
import { getShiftPeriodEnd, getShiftPeriodFromDate, SHEET_SHIFT_PERIOD_LABELS, SheetShiftPeriod } from '@processing/shared';
import { serverNow } from '../shared/api/client';
import { Button, Modal, cn } from '../shared/ui/primitives';

const periods = {
  MORNING: { hours: '08:00–16:00', icon: Sun },
  EVENING: { hours: '16:00–00:00', icon: Sunset },
  NIGHT: { hours: '00:00–08:00', icon: Moon },
};

export function useShiftClock() {
  const [, refresh] = useState(0);
  const now = serverNow();
  const end = getShiftPeriodEnd(new Date(now));
  useEffect(() => {
    const update = () => refresh((n) => n + 1);
    const timer = window.setTimeout(update, Math.max(0, end - serverNow()) + 50);
    window.addEventListener('focus', update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', update);
    };
  }, [end]);
  return now;
}

export function CurrentPeriod() {
  const now = useShiftClock();
  const period = getShiftPeriodFromDate(new Date(now));
  const { icon: Icon, hours } = periods[period];
  return (
    <div className="flex items-center gap-3 rounded-lg border border-accent/30 bg-accent/10 px-3 py-3" role="status">
      <Icon className="h-5 w-5 shrink-0 text-accent" />
      <strong className="text-[14px]">{SHEET_SHIFT_PERIOD_LABELS[period]}</strong>
      <span className="ml-auto text-[12px] text-text-secondary tabular-nums">{hours} МСК</span>
    </div>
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
  onConfirm: () => void;
}) {
  return (
    <Modal open={open} onOpenChange={(value) => { if (!value && !isPending) onClose(); }}
      title="Начало смены" description="Период определяется по московскому времени." maxWidth="max-w-[440px]">
      <CurrentPeriod />
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onClose} disabled={isPending}>Отмена</Button>
        <Button variant="primary" size="sm" disabled={isPending} onClick={onConfirm}>
          <Play className="h-3.5 w-3.5" />
          Начать смену
        </Button>
      </div>
    </Modal>
  );
}
