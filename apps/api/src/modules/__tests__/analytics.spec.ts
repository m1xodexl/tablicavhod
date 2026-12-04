import { EmployeeRole } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnalyticsService } from '../analytics/analytics.module';

const admin = { sessionId: 'session', employeeId: 'admin', employeeName: 'Админ', role: EmployeeRole.ADMIN };

function dashboardFixture() {
  const order = {
    employeeId: 'e1', dailyDate: '2027-01-01', createdAt: new Date('2026-12-31T21:30:00Z'),
    rate: 100, rubAmount: 10000, usdtAmount: 100, paidRub: 0, payments: [],
    status: { name: 'В работе', workflowName: 'Нерелиз' },
  };
  const partial = { ...order, paidRub: 4000, payments: [
    { merchantId: 'm1', rubAmount: 4000, effectiveUsdt: 37, status: 'LOST' },
  ] };
  const findMany = vi.fn().mockResolvedValue([order, partial]);
  const service = new AnalyticsService({
    systemSettings: { findFirst: async () => ({ timezone: 'Europe/Moscow' }) },
    sheetOrder: { findMany },
    shift: { count: async () => 0 },
    orderMerchantConfig: { findMany: async () => [{ id: 'm1', name: 'Площадка' }] },
  } as any);
  return { service, findMany };
}

describe('Обзор направления «Вход»', () => {
  afterEach(() => vi.useRealTimers());

  it('считает оборот по оплаченным рублям, а стоимость платежей площадки по коэффициенту', async () => {
    const { service } = dashboardFixture();
    for (const merchantId of [undefined, 'm1']) {
      const result = await service.getDashboard(admin, { period: 'all', merchantId });
      expect(result.summary).toMatchObject({ totalRub: '4000.00', totalUsdt: '40.0000' });
      expect(result.daily[0]?.usdt).toBe(40);
      expect(result.byEmployee[0]?.totalUsdt).toBe('40.0000');
      expect(result.byMerchant[0]?.totalUsdt).toBe('37.0000');
      expect(result.operational.unreleasedCount).toBe(2);
    }
  });

  it.each([
    ['today', '2027-01-01', '2027-01-01'],
    ['yesterday', '2026-12-31', '2026-12-31'],
    ['week', '2026-12-28', '2027-01-01'],
    ['month', '2027-01-01', '2027-01-01'],
    ['prev_month', '2026-12-01', '2026-12-31'],
  ])('период %s совпадает с ручным диапазоном после московской полуночи', async (period, dateFrom, dateTo) => {
    vi.useFakeTimers().setSystemTime(new Date('2026-12-31T21:30:00Z'));
    const { service, findMany } = dashboardFixture();
    await service.getDashboard(admin, { period });
    const automatic = findMany.mock.calls[0]![0].where.createdAt;
    findMany.mockClear();
    await service.getDashboard(admin, { period: 'custom', dateFrom, dateTo });
    expect(automatic).toEqual(findMany.mock.calls[0]![0].where.createdAt);
    if (period === 'today') expect(automatic.gte.toISOString()).toBe('2026-12-31T21:00:00.000Z');
  });
});
