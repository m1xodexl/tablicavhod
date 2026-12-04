import { describe, expect, it, vi } from 'vitest';
import { ShiftsService } from '../shifts/shifts.module';

describe('История смен сотрудника', () => {
  it('показывает оборот и прибыль из заявок, даже если старых операций нет', async () => {
    const prisma = {
      shift: {
        count: vi.fn().mockResolvedValue(1),
        findMany: vi.fn().mockResolvedValue([{
          id: 'shift-1',
          employeeId: 'employee-1',
          employee: { displayName: 'Сотрудник' },
          status: 'FINISHED',
          shiftPeriod: 'MORNING',
          startedAt: new Date('2026-11-30T06:00:00Z'),
          endedAt: new Date('2026-11-30T14:00:00Z'),
          breaks: [],
          operations: [],
          sheetOrders: [{ rubAmount: '12000.00', usdtAmount: '125.0000', profitUsdt: '13.0000' }],
        }]),
      },
    };
    const service = new ShiftsService(prisma as any, { log: vi.fn() } as any);

    const result = await service.getHistory({ employeeId: 'employee-1', page: 1, pageSize: 20 });

    expect(result.items[0]).toMatchObject({
      sheetOrdersCount: 1,
      sheetOrdersRub: '12000.00',
      sheetOrdersUsdt: '125.0000',
      sheetOrdersProfitUsdt: '13.0000',
    });
  });

  it('возвращает сохранённый итог завершённой смены после передачи заявки', async () => {
    const saved = { shiftId: 'shift-1', sheetOrdersCount: 2, sheetOrdersProfitUsdt: '13.0000' };
    const prisma = {
      shift: { count: vi.fn().mockResolvedValue(1), findMany: vi.fn().mockResolvedValue([{ status: 'FINISHED', reportSnapshot: { summary: saved }, sheetOrders: [] }]) },
    };
    const service = new ShiftsService(prisma as any, { log: vi.fn() } as any);
    const result = await service.getHistory({ employeeId: 'employee-1', page: 1, pageSize: 20 });
    expect(result.items[0]).toEqual(saved);
  });

  it('записывает отчёт в той же транзакции, в которой завершается смена', async () => {
    const snapshotCreate = vi.fn().mockResolvedValue({});
    const tx = {
      shift: { findUnique: vi.fn().mockResolvedValue({ id: 'shift-1', employeeId: 'employee-1', status: 'WORKING' }), update: vi.fn().mockResolvedValue({}) },
      sheetOrder: { findMany: vi.fn().mockResolvedValue([]) },
      shiftBreak: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      shiftReportSnapshot: { create: snapshotCreate },
    };
    const prisma = { $transaction: (fn: any) => fn(tx) };
    const service = new ShiftsService(prisma as any, { log: vi.fn() } as any);
    vi.spyOn(service, 'getShiftSummary').mockResolvedValue({ shiftId: 'shift-1' } as any);
    vi.spyOn(service, 'getAdminReportDetail').mockResolvedValue({ shift: { shiftId: 'shift-1' } } as any);

    await service.finishShift('shift-1', 'employee-1');

    expect(tx.shift.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'FINISHED' }) }));
    expect(snapshotCreate).toHaveBeenCalledWith({ data: { shiftId: 'shift-1', summary: { shiftId: 'shift-1' }, detail: { shift: { shiftId: 'shift-1' } } } });
  });

  it('не завершает смену с нерелизами и не изменяет заявку', async () => {
    const blockingOrder = { id: 'order-1', orderNumber: 1, dailyNumber: 1, externalId: null, rubAmount: '1000', remainingRub: '1000', status: { name: 'В работе' } };
    const audit = { log: vi.fn() };
    const tx = {
      shift: { findUnique: vi.fn().mockResolvedValue({ id: 'shift-1', employeeId: 'employee-1', status: 'WORKING' }), update: vi.fn() },
      sheetOrder: { findMany: vi.fn().mockResolvedValue([blockingOrder]), update: vi.fn() },
      shiftBreak: { updateMany: vi.fn() },
      shiftReportSnapshot: { create: vi.fn() },
    };
    const service = new ShiftsService({ $transaction: (fn: any) => fn(tx) } as any, audit as any);
    vi.spyOn(service, 'getShiftSummary').mockResolvedValue({ shiftId: 'shift-1' } as any);
    vi.spyOn(service, 'getAdminReportDetail').mockResolvedValue({ shift: { shiftId: 'shift-1' } } as any);

    await expect(service.finishShift('shift-1', 'employee-1')).rejects.toThrow('Нельзя завершить смену');
    await expect(service.finishShift('shift-1', 'another-employee')).rejects.toThrow('Смена не найдена');
    expect(tx.sheetOrder.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ status: { workflowName: { equals: 'Нерелиз', mode: 'insensitive' } } }),
    }));
    expect(tx.shift.update).not.toHaveBeenCalled();
    expect(tx.sheetOrder.update).not.toHaveBeenCalled();
    expect(tx.shiftReportSnapshot.create).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });
});
