import { describe, expect, it, vi } from 'vitest';
import { SheetOrdersService } from '../sheet-orders/sheet-orders.module';

const sender = { employeeId: 'sender', role: 'EMPLOYEE' } as const;
const recipient = { employeeId: 'recipient', role: 'EMPLOYEE' } as const;

function setup() {
  const now = new Date();
  const source = {
    id: 'original', internalId: 100123, employeeId: sender.employeeId, shiftId: 'first', shift: { status: 'WORKING' },
    status: { workflowName: 'Релиз' }, handoverState: null, createdAt: now, updatedAt: now,
    rubAmount: '50000', rate: '100', usdtAmount: '500', paidRub: '20000', remainingRub: '30000',
    profitUsdt: '310', profitRub: '31000', personalProfitUsdt: '62', appliedPersonalProfitPercent: '20',
    payments: [{ rubAmount: '20000', rate: '100', usdtAmount: '190', coefficient: '1', effectiveUsdt: '190', createdAt: now }],
  };
  const db = {
    $queryRaw: async () => [{ status: 'WORKING', startedAt: now }],
    deletedSheetItem: { findFirst: vi.fn().mockResolvedValue(null) },
    sheetOrder: {
      findFirst: vi.fn().mockResolvedValue(null),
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
  return { db, source, service: new SheetOrdersService(db as any, { log: vi.fn() } as any) };
}

describe('Прибыль при передаче остатка', () => {
  it.each(['ADMIN', 'TECH_ADMIN'])('не разрешает %s забрать или получить передачку', async role => {
    const { service, source, db } = setup();
    const admin = { employeeId: 'admin', role } as any;
    await expect(service.claimHandover(admin, source.id)).rejects.toThrow('только назначить');
    db.employee.findUnique = async () => ({ isActive: true, role });
    await expect(service.assignHandover(admin, source.id, { targetEmployeeId: 'admin' })).rejects.toThrow('нельзя назначить');
  });
  it('не передаёт нулевой и отрицательный остаток', async () => {
    const { source, service } = setup();
    for (const amount of ['50000', '52000']) {
      source.payments[0]!.rubAmount = amount;
      await expect(service.initiateHandover(sender as any, source.id, {})).rejects.toThrow('Нет остатка');
    }
  });

  it('запрещает правки, новые чеки и удаление после принятия остатка', async () => {
    const { source, service } = setup();
    await service.initiateHandover(sender as any, source.id, {});
    await service.claimHandover(recipient as any, source.id);
    for (const edit of [
      () => service.update(sender as any, source.id, { rubAmount: '100' }),
      () => service.addPayment(sender as any, source.id, { merchantId: 'm', rubAmount: '1', usdtAmount: '1' }),
      () => service.updatePayment(sender as any, source.id, 'p', { rubAmount: '50' }),
      () => service.deletePayment(sender as any, source.id, 'p'),
      () => service.remove(sender as any, source.id),
    ]) await expect(edit()).rejects.toThrow('уже передан');
  });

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
      id: 'new', internalId: 'VH-100123', employeeId: recipient.employeeId, shiftId: 'second', statusId: 'Нерелиз',
      rubAmount: '30000.00', paidRub: '0.00', remainingRub: '30000.00', payments: [],
      profitUsdt: '0.0000', profitRub: '0.00', personalProfitUsdt: '0.0000',
    });
    await expect(service.claimHandover(recipient as any, source.id)).rejects.toThrow('уже забрал');
  });

  it('не создаёт копию у отправителя ни в своей, ни в следующей смене', async () => {
    const { source, service, db } = setup();
    await service.initiateHandover(sender as any, source.id, {});
    const original = JSON.stringify(source);
    for (const id of ['first', 'second']) {
      db.shift.findFirst = async () => ({ id, shiftPeriod: 'EVENING' });
      await expect(service.claimHandover(sender as any, source.id)).rejects.toThrow('свою передачку');
      expect(JSON.stringify(source)).toBe(original);
    }
    await expect(service.assignHandover({role:'TEAM_LEAD'} as any, source.id, {targetEmployeeId: sender.employeeId})).rejects.toThrow('свою передачку');
  });

  it.each(['sheetOrder', 'deletedSheetItem'] as const)('не возвращает цепочку предыдущему сотруднику (%s)', async table => {
    const { source, service, db } = setup();
    await service.initiateHandover(sender as any, source.id, {});
    db[table].findFirst.mockResolvedValue({id:'older'});
    await expect(service.claimHandover(recipient as any, source.id)).rejects.toThrow('VH-100123');
    expect(source.handoverState).toBe('OPEN');
  });

  it('не допускает повторную передачу уже выданного остатка', async () => {
    const { source, service } = setup();
    await service.initiateHandover(sender as any, source.id, {});
    await service.claimHandover(recipient as any, source.id);
    await expect(service.initiateHandover(sender as any, source.id, {})).rejects.toThrow('уже передан');
    await expect(service.assignHandover({role:'ADMIN'} as any,source.id,{targetEmployeeId:'other'})).rejects.toThrow('уже передан');
  });
});
