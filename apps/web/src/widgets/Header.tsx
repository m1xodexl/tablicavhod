import { useEffect, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Play, Power, Search } from '../shared/ui/icons';
import {
  EmployeeRole,
  SHIFT_STATUS_LABELS,
  formatDateTime,
  ShiftDto,
  ShiftStatus,
  formatDurationClock,
} from '@processing/shared';
import { api } from '../shared/api/client';
import { useWorkspaceStore } from '../shared/store/workspaceStore';
import { Button } from '../shared/ui/primitives';
import { ShiftPeriodBadge, StartShiftModal } from './StartShiftModal';
import { FinishShiftModal } from './FinishShiftModal';

interface HeaderProps {
  title: string;
  shift: ShiftDto | null;
  elapsedSeconds: number;
}

export function Header({ title, shift, elapsedSeconds }: HeaderProps) {
  const queryClient = useQueryClient();
  const setCommandPaletteOpen = useWorkspaceStore((s) => s.setCommandPaletteOpen);
  const role = useWorkspaceStore((s) => s.employeeRole) ?? EmployeeRole.EMPLOYEE;
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const [startModalOpen, setStartModalOpen] = useState(false);
  const [finishModalOpen, setFinishModalOpen] = useState(false);
  const previousId = shift?.periodEnded ? shift.id : null;
  useEffect(() => {
    if (previousId) {
      setStartModalOpen(false);
      setFinishModalOpen(true);
    }
  }, [previousId]);

  const startShiftMut = useMutation({
    mutationFn: () => api.post('/shifts/start', {}),
    onSuccess: () => {
      setStartModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['shifts'] });
      void queryClient.invalidateQueries({ queryKey: ['sheet-orders'] });
      pushToast({ title: 'Смена начата', variant: 'success' });
    },
    onError: (e: Error) => {
      void queryClient.invalidateQueries({ queryKey: ['shifts'] });
      pushToast({ title: 'Ошибка', description: e.message, variant: 'danger' });
    },
  });

  const shiftStatus: ShiftStatus = shift ? (shift.status as ShiftStatus) : ShiftStatus.NOT_IN_SHIFT;

  return (
    <>
    <header className="app-header shrink-0 border-b border-border bg-sidebar flex items-center justify-between gap-3">
      <div className="flex flex-1 items-center justify-between gap-3 min-w-0">
        <h1 className="text-[16px] md:text-[18px] font-extrabold tracking-tight text-text-primary leading-tight">
          {title}
        </h1>
        {role !== EmployeeRole.EMPLOYEE && (
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            aria-label="Поиск по разделам и операциям"
            className="flex items-center gap-2 h-9 px-3 rounded-full border border-border bg-elevated text-[12px] text-text-muted hover:text-text-primary hover:bg-hover transition-colors"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Поиск по разделам и операциям</span>
            <kbd className="hidden lg:inline rounded-sm border border-border bg-surface px-1.5 text-[10px]">
              Ctrl+K
            </kbd>
          </button>
        )}
      </div>

      {role !== EmployeeRole.ADMIN && role !== EmployeeRole.TECH_ADMIN && (
        <div className="flex items-center gap-2 shrink-0">
          {!shift ? (
            <Button
              variant="primary"
              size="sm"
              disabled={startShiftMut.isPending}
              onClick={() => setStartModalOpen(true)}
            >
              <Play className="h-3.5 w-3.5" />
              Начать смену
            </Button>
          ) : shift.periodEnded ? (
            <Button size="sm" variant="secondary" onClick={() => setFinishModalOpen(true)}>
              <Power className="h-3.5 w-3.5 text-warning" />
              Завершить смену
            </Button>
          ) : (
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center gap-2 h-9 rounded-full border border-border bg-elevated px-2.5 text-[12px] font-medium text-text-primary hover:bg-hover tabular-nums"
                >
                  <span className="h-2 w-2 rounded-full bg-success" />
                  <span className="hidden lg:inline">{SHIFT_STATUS_LABELS[shiftStatus]}</span>
                  <ShiftPeriodBadge
                    shiftPeriod={shift.shiftPeriod}
                    needsReview={shift.shiftPeriodNeedsReview}
                    compact
                  />
                  <span className="shift-clock">{formatDurationClock(elapsedSeconds)}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-text-muted" />
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={6}
                  className="z-50 w-60 rounded-md border border-border bg-surface p-1 shadow-xl"
                >
                  <DropdownMenu.Item
                    onSelect={() => setFinishModalOpen(true)}
                    className="flex items-center gap-2 rounded-sm px-2.5 py-1.5 text-[12px] text-danger hover:bg-hover cursor-pointer outline-none"
                  >
                    <Power className="h-3.5 w-3.5" />
                    Завершить смену
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          )}
        </div>
      )}
      <StartShiftModal
        open={startModalOpen}
        isPending={startShiftMut.isPending}
        onClose={() => setStartModalOpen(false)}
        onConfirm={() => startShiftMut.mutate()}
      />
      <FinishShiftModal
        shift={shift}
        open={finishModalOpen}
        onClose={() => setFinishModalOpen(false)}
        onStartNext={() => { setFinishModalOpen(false); setStartModalOpen(true); }}
      />
    </header>
    {shift?.periodEnded && (
      <div role="status" className="shrink-0 border-b border-warning/30 bg-warning/10 px-4 py-2 text-[12px] text-warning">
        Смена от {formatDateTime(shift.startedAt, 'Europe/Moscow', 'datetime')} МСК ещё открыта.
        Закройте или передайте нерелизы и завершите смену, чтобы принимать новые заявки.
      </div>
    )}
    </>
  );
}
