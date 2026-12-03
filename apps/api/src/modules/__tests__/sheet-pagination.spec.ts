import { describe, expect, it, vi } from 'vitest';
import { SheetOrdersService } from '../sheet-orders/sheet-orders.module';

describe('Постраничная загрузка заявок', () => {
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
