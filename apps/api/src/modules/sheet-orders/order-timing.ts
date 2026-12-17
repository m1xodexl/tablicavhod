import type { Prisma } from '@prisma/client';

type TimedOrder = {
  id: string;
  createdAt: Date;
  statusId: string | null;
  status: { workflowName: string } | null;
  handoverState: string | null;
};

// Each recipient has a separate order row. Only audited starts are reliable for imported data.
export async function orderTimes(db: Prisma.TransactionClient, orders: TimedOrder[]) {
  const finished = orders.filter(o => o.id && o.createdAt && (
    o.status?.workflowName.toLowerCase() === 'релиз' ||
    ['OPEN', 'ASSIGNED', 'TRANSFERRED'].includes(o.handoverState ?? '')
  ));
  const durations = new Map<string, number>();
  if (!finished.length) return durations;
  const statuses = await db.orderStatusConfig.findMany({ select: { id: true, workflowName: true } });
  const terminal = new Set(statuses.filter(s => {
    const name = s.workflowName.trim().toLowerCase();
    return name === 'релиз' || name.includes('передача');
  }).map(s => s.id));
  for (let offset = 0; offset < finished.length; offset += 2000) {
    const batch = finished.slice(offset, offset + 2000);
    const events = await db.auditLog.findMany({
      where: {
        entityType: 'SheetOrder',
        entityId: { in: batch.map(o => o.id) },
        action: { in: ['SHEET_ORDER_CREATED', 'SHEET_ORDER_HANDOVER_CLAIMED', 'SHEET_ORDER_UPDATED',
          'SHEET_ORDER_HANDOVER_INITIATED', 'SHEET_ORDER_HANDOVER_ASSIGNED'] },
      },
      select: { entityId: true, action: true, createdAt: true, previousData: true, newData: true },
      orderBy: { createdAt: 'asc' },
    });
    const byId = new Map(batch.map(o => [o.id, o]));
    const starts = new Map<string, number>();
    const elapsed = new Map<string, number>();
    for (const event of events) {
      const id = event.entityId;
      const row = byId.get(id)!;
      const time = event.createdAt.getTime();
      if (event.action === 'SHEET_ORDER_CREATED' || event.action === 'SHEET_ORDER_HANDOVER_CLAIMED') {
        starts.set(id, row.createdAt.getTime());
        continue;
      }
      if (event.action === 'SHEET_ORDER_UPDATED') {
        const before = (event.previousData as Prisma.JsonObject | null)?.statusId;
        const after = (event.newData as Prisma.JsonObject | null)?.statusId;
        if (before === after) continue;
        if (typeof after !== 'string' || !terminal.has(after)) {
          // A cancelled handover or reopened release resumes work without the waiting interval.
          if (durations.has(id)) {
            elapsed.set(id, durations.get(id)!);
            durations.delete(id);
            starts.set(id, time);
          }
          continue;
        }
      }
      const start = starts.get(id);
      if (start !== undefined && time >= start && !durations.has(id)) {
        durations.set(id, (elapsed.get(id) ?? 0) + time - start);
      }
    }
  }
  return durations;
}

export function averageTime(rows: Array<{ id: string }>, times: Map<string, number>) {
  let total = 0;
  let timedOrders = 0;
  for (const row of rows) {
    const ms = times.get(row.id);
    if (ms === undefined) continue;
    total += ms;
    timedOrders++;
  }
  return { timedOrders, averageSeconds: timedOrders ? Math.round(total / timedOrders / 1000) : null };
}
