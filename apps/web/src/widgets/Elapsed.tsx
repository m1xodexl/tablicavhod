import { useSyncExternalStore } from 'react';
import { SheetOrderDto } from '@processing/shared';
import { serverNow } from '../shared/api/client';
import { Clock } from '../shared/ui/icons';
import { elapsedLabel, orderDuration, runningOrder } from '../shared/lib/workTools';

const listeners = new Set<() => void>();
let timer: number | undefined;
function subscribe(callback: () => void) {
  listeners.add(callback);
  if (!timer) timer = window.setInterval(() => listeners.forEach((fn) => fn()), 1000);
  return () => {
    listeners.delete(callback);
    if (!listeners.size) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };
}
const tick = () => Math.floor(serverNow() / 10000);
export function Elapsed({ start, approximate = false }: { start: string; approximate?: boolean }) {
  useSyncExternalStore(subscribe, tick);
  return (
    <span
      className="block text-[11px] leading-4 text-text-secondary tabular-nums"
      title={approximate ? 'Примерно, с момента создания платежа' : 'Прошло с начала работы'}
    >
      {approximate ? '≈ ' : ''}
      {elapsedLabel(start, serverNow())}
    </span>
  );
}
const second = () => Math.floor(serverNow() / 1000);
function OrderTimer({ start }: { start: string }) {
  useSyncExternalStore(subscribe, second);
  const duration = orderDuration(start, serverNow());
  return (
    <span className="order-timer" data-long={duration.length > 8 || undefined} title="Время в работе · часы, минуты, секунды">
      <Clock className="shrink-0" />
      <span className="sr-only">В работе </span>
      {duration}
    </span>
  );
}

export function OrderElapsed({ order }: { order: SheetOrderDto }) {
  return order.shiftStatus !== 'FINISHED' && runningOrder(order) ? (
    <OrderTimer start={order.createdAt} />
  ) : null;
}
