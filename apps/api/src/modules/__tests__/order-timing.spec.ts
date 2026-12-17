import { expect, it } from 'vitest';
import { averageTime, orderTimes } from '../sheet-orders/order-timing';

const at = (minute: number) => new Date(minute * 60000);
const row = (id: string, start = 0, handoverState: string | null = null) => ({
  id, createdAt: at(start), handoverState, statusId: handoverState ? 'send' : 'release',
  status: { workflowName: handoverState ? 'Передача заявки' : 'Релиз' },
});
const log = (entityId: string, minute: number, action: string, before?: string, after?: string) => ({
  entityId, createdAt: at(minute), action: 'SHEET_ORDER_' + action,
  previousData: { statusId: before }, newData: { statusId: after },
});
const db = (events: ReturnType<typeof log>[]) => ({
  auditLog: { findMany: async () => events },
  orderStatusConfig: { findMany: async () => [
    { id: 'release', workflowName: 'Релиз' }, { id: 'send', workflowName: 'Передача заявки' },
  ] },
}) as any;

it('разделяет работу отправителя и получателя, пропускает очередь, правки и строки без начала', async () => {
  const rows = [row('a', 0, 'TRANSFERRED'), row('b', 60), row('excel')];
  const times = await orderTimes(db([
    log('a', 0, 'CREATED'), log('a', 10, 'HANDOVER_INITIATED'), log('a', 35, 'HANDOVER_ASSIGNED'),
    log('b', 60, 'HANDOVER_CLAIMED'), log('b', 80, 'UPDATED', 'open', 'release'),
    log('b', 120, 'UPDATED', 'release', 'release'), log('excel', 125, 'UPDATED', 'open', 'release'),
  ]), rows);
  expect(averageTime([rows[0]!], times)).toEqual({ timedOrders: 1, averageSeconds: 600 });
  expect(averageTime([rows[1]!], times)).toEqual({ timedOrders: 1, averageSeconds: 1200 });
  expect(averageTime(rows, times)).toEqual({ timedOrders: 2, averageSeconds: 900 });
  expect(averageTime([rows[2]!], times)).toEqual({ timedOrders: 0, averageSeconds: null });
});

it('после отмены передачи добавляет только время фактической работы', async () => {
  const rows = [row('a')];
  const times = await orderTimes(db([
    log('a', 0, 'CREATED'), log('a', 5, 'UPDATED', 'open', 'send'),
    log('a', 25, 'UPDATED', 'send', 'open'), log('a', 35, 'UPDATED', 'open', 'release'),
  ]), rows);
  expect(averageTime(rows, times)).toEqual({ timedOrders: 1, averageSeconds: 900 });
});
