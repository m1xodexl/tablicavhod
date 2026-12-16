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
    await vi.advanceTimersByTimeAsync(0);
    try {
      expect(findUnique).toHaveBeenCalledWith({ where: { day: '2026-12-09' } });
      await vi.advanceTimersByTimeAsync(3100);
      expect(findUnique).toHaveBeenLastCalledWith({ where: { day: '2026-12-10' } });
      expect(findUnique).toHaveBeenCalledTimes(2);
    } finally {
      service.onModuleDestroy();
    }
  });

  it('ждёт последнюю открытую смену и учитывает поздний чек ровно один раз', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T00:01:00+03:00'));
    let active = true;
    let paid = 0;
    let saved: any = null;
    const db = {
      sheetOrder: {
        findFirst: async () => active ? { id: 'order' } : null,
        findMany: async () => [{ employeeId: 'emp', employee: { displayName: 'Иван' }, shiftPeriod: 'NIGHT',
          paidRub: paid, rate: 100, profitUsdt: 0, personalProfitUsdt: 0, _count: { payments: paid ? 1 : 0 } }],
      },
      workDayReport: { findUnique: async () => saved, upsert: vi.fn(({ create }) => saved = { ...create, generatedAt: new Date() }) },
      workMovement: { aggregate: async () => ({ _sum: { amount: null } }) },
      lostPaymentClosure: { count: async () => 0 },
      $transaction: (queries: Promise<unknown>[]) => Promise.all(queries),
    };
    const c = new WorkToolsController(db as any);
    c.onModuleInit();
    try {
      await vi.advanceTimersByTimeAsync(0);
      const report = () => c.report({ role: 'ADMIN' } as any, '2026-12-10');
      expect(await report()).toMatchObject({ savedAt: null, checks: 0 });
      paid = 5000;
      expect(await report()).toMatchObject({ savedAt: null, paid: '5000.00', checks: 1 });
      active = false;
      await vi.advanceTimersByTimeAsync(60001);
      expect(saved.totals).toMatchObject({ paid: '5000.00', checks: 1 });
      paid = 7000;
      expect((await report()).paid).toBe('5000.00');
      expect(db.workDayReport.upsert).toHaveBeenCalledTimes(1);
    } finally { c.onModuleDestroy(); }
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
