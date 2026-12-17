import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkToolsController } from '../sheet-orders/work-tools.controller';

describe('Движения по сменам', () => {
  const employee = { employeeId: 'owner', employeeName: 'Иван', role: 'EMPLOYEE', sessionId: 's' } as const;
  const shift = { id: 's1', startedAt: new Date('2026-12-10T20:55:00Z'), period: 'NIGHT' };
  const body = { amount: '-20.15', comment: 'Перевод' };

  it('после полуночи берёт дату начала и период открытой смены, игнорируя выбор сотрудника', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T00:30:00+03:00'));
    try {
      const tx = { $queryRaw: vi.fn().mockResolvedValue([shift]), workMovement: { create: vi.fn() } };
      const c = new WorkToolsController({ $transaction: (fn: any) => fn(tx) } as any);
      await c.add(employee, { ...body, day: '2026-12-11', period: 'MORNING' });
      expect(tx.workMovement.create).toHaveBeenCalledWith({ data: expect.objectContaining({
        employeeId: 'owner', shiftId: 's1', period: 'NIGHT', day: '2026-12-10',
      }) });
      await expect(c.add(employee, { ...body, shiftId: 'old' })).rejects.toThrow('открытая смена');
      tx.$queryRaw.mockResolvedValue([]);
      await expect(c.add(employee, body)).rejects.toThrow('открытая смена');
      expect(tx.workMovement.create).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });

  it('ограничивает чтение, исправление и удаление сотрудника его активной сменой', async () => {
    const workMovement = {
      findMany: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    };
    const c = new WorkToolsController({ workMovement } as any);
    await c.movements(employee, '2025-01-01');
    await expect(c.edit(employee, 'x', body)).rejects.toThrow('недоступно');
    await expect(c.remove(employee, 'x')).rejects.toThrow('недоступно');
    for (const method of [workMovement.findMany, workMovement.updateMany, workMovement.deleteMany]) {
      expect(method.mock.calls[0]![0].where).toMatchObject({
        employeeId: 'owner', shift: { employeeId: 'owner', status: { in: ['WORKING', 'ON_BREAK'] } },
      });
    }
  });

  it.each(['ADMIN', 'TECH_ADMIN', 'TEAM_LEAD'] as const)('даёт %s выбрать прошедший день без смены', async role => {
    const workMovement = { create: vi.fn() };
    const c = new WorkToolsController({ workMovement } as any);
    const auth = { ...employee, role };
    await c.add(auth, { ...body, day: '2025-01-01', period: 'EVENING' });
    expect(workMovement.create.mock.calls[0]![0].data).toMatchObject({ day: '2025-01-01', period: 'EVENING' });
    await expect(c.add(auth, { ...body, day: '2099-01-01', period: 'EVENING' })).rejects.toThrow('сегодняшней');
  });
});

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
