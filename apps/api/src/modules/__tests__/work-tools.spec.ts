import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkToolsController } from '../sheet-orders/work-tools.controller';

describe('Суточный отчёт по Москве', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it('сохраняет предыдущий день при старте и завершившийся день после полуночи', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T20:59:58Z'));
    const findUnique = vi.fn().mockResolvedValue({ totals: {} });
    const service = new WorkToolsController({ workDayReport: { findUnique } } as any);
    service.onModuleInit();
    try {
      expect(findUnique).toHaveBeenCalledWith({ where: { day: '2026-12-09' } });
      await vi.advanceTimersByTimeAsync(3100);
      expect(findUnique).toHaveBeenLastCalledWith({ where: { day: '2026-12-10' } });
      expect(findUnique).toHaveBeenCalledTimes(2);
    } finally {
      service.onModuleDestroy();
    }
  });

  it('считает оплаты двух частей один раз, движения отдельно, сравнение доступно администраторам', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
    const row = (id: string, paid: number, profit: number, period: string) => ({
      employee: { displayName: id },
      employeeId: id,
      shiftPeriod: period,
      paidRub: paid,
      rate: 100,
      profitUsdt: profit,
      personalProfitUsdt: profit / 5,
      _count: { payments: 1 },
      status: { workflowName: id === 'A' ? 'Передача заявки' : 'Релиз' },
    });
    const orders = vi
      .fn()
      .mockResolvedValue([row('A', 20000, 12, 'NIGHT'), row('B', 30000, 18, 'MORNING')]);
    const db = {
      sheetOrder: { findMany: orders },
      workMovement: { aggregate: async () => ({ _sum: { amount: -7.1 } }) },
      lostPaymentClosure: { count: async () => 2 },
      $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
    };
    const c = new WorkToolsController(db as any);
    const r = await c.report({ role: 'ADMIN' } as any);
    expect(r).toMatchObject({
      paid: '50000.00',
      turnover: '500.00',
      profit: '30.0000',
      personal: '6.0000',
      released: 1,
      checks: 2,
      closed: 2,
      movements: '-7.1',
    });
    expect(r.employees).toHaveLength(2);
    expect((await c.report({ role: 'TEAM_LEAD' } as any)).employees).toEqual([]);
    expect(orders.mock.calls[0]![0].where.createdAt).toEqual({
      gte: new Date('2026-12-09T21:00:00Z'),
      lt: new Date('2026-12-10T21:00:00Z'),
    });
    await c.performance('2026-12-10', '7');
    expect(orders.mock.calls.at(-1)![0].where.createdAt.gte).toEqual(
      new Date('2026-12-03T21:00:00Z'),
    );
    await expect(c.performance('2026-12-10', '0')).rejects.toThrow('Доступные периоды');
  });
});
