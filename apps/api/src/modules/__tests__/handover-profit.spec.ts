import { describe, expect, it, vi } from 'vitest';
import { SheetOrdersService } from '../sheet-orders/sheet-orders.module';

const sender = { employeeId: 'sender', role: 'EMPLOYEE' } as const;
const recipient = { employeeId: 'recipient', role: 'EMPLOYEE' } as const;

function setup() {
  const now = new Date();
  const source = {
    id: 'original', employeeId: sender.employeeId, shiftId: 'first', shift: { status: 'WORKING' },
    status: { workflowName: 'Релиз' }, handoverState: null, createdAt: now, updatedAt: now,
    rubAmount: '50000', rate: '100', usdtAmount: '500', paidRub: '20000', remainingRub: '30000',
    profitUsdt: '310', profitRub: '31000', personalProfitUsdt: '62', appliedPersonalProfitPercent: '20',
    payments: [{ rubAmount: '20000', rate: '100', usdtAmount: '190', coefficient: '1', effectiveUsdt: '190', createdAt: now }],
  };
  const db = {
    $queryRaw: async () => [{ status: 'WORKING', startedAt: now }],
    sheetOrder: {
      findUnique: async () => source,
      update: async ({ data }: any) => Object.assign(source, data),
      aggregate: async () => ({ _max: { dailyNumber: 1 } }),
      create: async ({ data }: any) => ({ ...data, id: 'new', createdAt: now, updatedAt: now }),
    },
    employee: { findMany: async () => [], findUnique: async () => ({ isActive: true }) },
    shift: { findFirst: async () => ({ id: 'second', shiftPeriod: 'EVENING' }) },
    orderStatusConfig: {
      findFirst: async ({ where }: any) => ({ id: where.workflowName.equals ?? 'Передача заявки' }),
    },
    systemSettings: { findFirst: async () => null },
    $transaction: (fn: any) => fn(db),
  };
  return { source, service: new SheetOrdersService(db as any, { log: vi.fn() } as any) };
}

describe('Прибыль при передаче остатка', () => {
  it.each(['open', 'assign', 'legacy'])('разделяет чеки и прибыль при передаче через %s', async (path) => {
    const { source, service } = setup();
    const expected = { profitUsdt: '10.0000', profitRub: '1000.00', personalProfitUsdt: '2.0000' };
    if (path === 'legacy') {
      // Заявка попала в очередь до исправления и хранит прибыль «Релиза».
      Object.assign(source, { handoverState: 'OPEN' });
    } else {
      const { order } = path === 'open'
        ? await service.initiateHandover(sender as any, source.id, {})
        : await service.assignHandover({ employeeId: 'admin', role: 'ADMIN' } as any, source.id, {
            targetEmployeeId: recipient.employeeId,
          });
      expect(order).toMatchObject(expected);
    }

    const { order } = await service.claimHandover(recipient as any, source.id);
    expect(source).toMatchObject({ ...expected, paidRub: '20000.00', handoverState: 'TRANSFERRED' });
    expect(source.payments).toHaveLength(1);
    expect(order).toMatchObject({
      id: 'new', employeeId: recipient.employeeId, shiftId: 'second', statusId: 'Нерелиз',
      rubAmount: '30000.00', paidRub: '0.00', remainingRub: '30000.00', payments: [],
      profitUsdt: '0.0000', profitRub: '0.00', personalProfitUsdt: '0.0000',
    });
    await expect(service.claimHandover(recipient as any, source.id)).rejects.toThrow('уже забрал');
  });
});
