import { describe, expect, it, vi } from 'vitest';
import { SheetOrdersService } from '../sheet-orders/sheet-orders.module';

describe('Закрытие потеряшки', () => {
  it('сохраняет суммы и автора, не изменяя данные платежа', async () => {
    const tx = {
      shift: { findFirst: vi.fn().mockResolvedValue({ id: 'shift' }) },
      sheetPayment: { findUnique: vi.fn().mockResolvedValue({ rubAmount: '1000.00', usdtAmount: '10.0000', sheetOrder: { id: 'order', orderNumber: 7, employeeId: 'owner' } }), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      lostPaymentClosure: { create: vi.fn() },
    };
    const service = new SheetOrdersService({ $transaction: (fn: any) => fn(tx) } as any, { log: vi.fn() } as any);
    await expect(service.closeLostPayment({ sessionId: 's', employeeId: 'worker', employeeName: 'Сотрудник', role: 'EMPLOYEE' } as any, 'payment')).resolves.toEqual({ closed: true });
    expect(tx.sheetPayment.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'payment', status: 'LOST' }, data: { status: 'PAID', lostAt: null } }));
    expect(tx.lostPaymentClosure.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ rubAmount: '1000.00', usdtAmount: '10.0000', shiftId: 'shift', closedById: 'worker' }) }));
    tx.sheetPayment.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.closeLostPayment({ sessionId: 's', employeeId: 'worker', employeeName: 'Сотрудник', role: 'EMPLOYEE' } as any, 'payment')).rejects.toThrow('уже закрыта');
  });

  it('позволяет администратору закрыть потеряшку без смены', async () => {
    const tx = {
      shift: { findFirst: vi.fn() },
      sheetPayment: {
        findUnique: vi.fn().mockResolvedValue({ rubAmount: '500.00', usdtAmount: '5.0000', sheetOrder: { id: 'order', orderNumber: 8, employeeId: 'owner' } }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      lostPaymentClosure: { create: vi.fn() },
    };
    const service = new SheetOrdersService({ $transaction: (fn: any) => fn(tx) } as any, { log: vi.fn() } as any);
    await service.closeLostPayment({ sessionId: 's', employeeId: 'admin', employeeName: 'Админ', role: 'ADMIN' } as any, 'payment');
    expect(tx.shift.findFirst).not.toHaveBeenCalled();
    expect(tx.lostPaymentClosure.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ shiftId: null, closedById: 'admin' }) }));
  });
});
