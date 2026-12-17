import { describe, expect, it, vi } from 'vitest';
import { SheetOrdersService, orderQuickCounts } from '../sheet-orders/sheet-orders.module';

describe('Постраничная загрузка заявок', () => {
  it('считает строки во всей выборке, две потеряшки одной заявки дают одну строку', () => {
    expect(orderQuickCounts([
      { statusName: 'Нерелиз', handoverState: 'CLAIMED', payments: [] },
      { statusName: 'Нерелиз', handoverState: 'OPEN', payments: [] },
      { statusName: 'Передача заявки', handoverState: 'TRANSFERRED', payments: [] },
      { statusName: 'Готово', statusWorkflowName: 'Релиз', payments: [{ status: 'LOST' }, { status: 'LOST' }] },
    ])).toEqual({ all: 4, working: 1, handover: 2, released: 1, lost: 1 });
  });
  it('отделяет заявки тимлида от заявок команды, сохраняя фильтрацию сотрудника', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const prisma = {
      sheetOrder: { findMany, count: vi.fn().mockResolvedValue(0) },
      orderMerchantConfig: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = new SheetOrdersService(prisma as any, { log: vi.fn() } as any);
    const lead = { employeeId: 'lead', role: 'TEAM_LEAD' } as any;

    await service.list(lead, { shiftId: 'all', page: '1', excludeSelf: 'true' });
    expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { employeeId: { not: 'lead' } } }));

    await service.list(lead, { shiftId: 'all', page: '1', excludeSelf: 'true', employeeId: 'employee' });
    expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { employeeId: 'employee' } }));

    await service.list({ employeeId: 'employee', role: 'EMPLOYEE' } as any, { shiftId: 'all', page: '1', excludeSelf: 'true', employeeId: 'lead' });
    expect(findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { employeeId: 'employee' } }));
  });

  it('ограничивает подробные строки, сохраняя отдельный полный расчёт итогов', async () => {
    const summaryOrder = {
      rubAmount: '1000.00', remainingRub: '0.00', rate: '100.0000',
      paidRub: '1000.00', usdtAmount: '10.0000', profitRub: '100.00',
      profitUsdt: '1.0000', personalProfitUsdt: '0.0000',
      status: { name: 'Релиз' }, source: { name: 'Постоянник' }, payments: [],
    };
    const findMany = vi.fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([summaryOrder, summaryOrder]);
    const count = vi.fn().mockResolvedValue(125);
    const prisma = {
      sheetOrder: { findMany, count },
      orderMerchantConfig: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = new SheetOrdersService(prisma as any, { log: vi.fn() } as any);
    const auth = { employeeId: 'admin', role: 'ADMIN' } as any;

    const result = await service.list(auth, {
      shiftId: 'all',
      page: '2',
      pageSize: '50',
      onlyLost: 'true',
    });

    expect(findMany).toHaveBeenCalledTimes(2);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      skip: 50,
      take: 50,
      where: expect.objectContaining({ payments: { some: { status: 'LOST' } } }),
    }));
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      select: expect.objectContaining({ payments: expect.any(Object) }),
      where: {},
    }));
    expect(result).toMatchObject({ totalItems: 125, page: 2, pageSize: 50, items: [] });
    expect(result.summary.ordersCount).toBe(2);
    expect(result.summary.totalProfitUsdt).toBe('2.00');

    findMany.mockResolvedValueOnce([]);
    const nextPage = await service.list(auth, { shiftId: 'all', page: '3', pageSize: '50', onlyLost: 'true' });
    expect(findMany).toHaveBeenCalledTimes(3);
    expect(nextPage.summary).toEqual(result.summary);
  });
});
