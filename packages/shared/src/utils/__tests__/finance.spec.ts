import { releaseDifferences } from '../finance';
import { describe, expect, it } from 'vitest';
import {
  FeeType,
  aggregateOperations,
  aggregateVhodAnalytics,
  calculateOperationFinancials,
  calculateSheetOrderTotals,
  calculateSheetOrderVhod,
  calculateSheetPaymentEffectiveUsdt,
  formatDurationClock,
  formatDurationHuman,
  formatRate,
  formatRub,
  formatUsdt,
  getShiftPeriodFromDate,
  parseCalendarDateBoundary,
  resolveMerchantCoefficientForShift,
  sumScaled,
  toScaledInt,
} from '../../index';

describe('Financial module & formatting', () => {
  it('calculates profitable operation accurately', () => {
    const res = calculateOperationFinancials({
      rubAmount: '100000',
      buyRate: '90.00',
      sellRate: '91.80',
      platformFeeType: FeeType.NONE,
      platformFeeValue: '0',
      merchantFeeType: FeeType.NONE,
      merchantFeeValue: '0',
      additionalExpensesRub: '0',
    });
    expect(res.usdtAmount).toBe('1111.1111');
    expect(res.spreadRub).toBe('1.8000');
    expect(res.spreadPercent).toBe('2.0000');
    expect(res.grossProfitRub).toBe('2000.00');
    expect(res.netProfitRub).toBe('2000.00');
    expect(res.isPreliminary).toBe(false);
  });

  it('calculates unprofitable operation and negative net profit', () => {
    const res = calculateOperationFinancials({
      rubAmount: '90000',
      buyRate: '90.00',
      sellRate: '89.10',
      platformFeeType: FeeType.FIXED_RUB,
      platformFeeValue: '500',
      merchantFeeType: FeeType.NONE,
      merchantFeeValue: '0',
      additionalExpensesRub: '100',
    });
    expect(res.spreadRub).toBe('-0.9000');
    expect(res.grossProfitRub).toBe('-900.00');
    expect(res.netProfitRub).toBe('-1500.00');
  });

  it('handles zero spread cleanly', () => {
    const res = calculateOperationFinancials({
      rubAmount: '90000',
      buyRate: '90.00',
      sellRate: '90.00',
      platformFeeType: FeeType.NONE,
      platformFeeValue: '0',
      merchantFeeType: FeeType.NONE,
      merchantFeeValue: '0',
      additionalExpensesRub: '0',
    });
    expect(res.spreadRub).toBe('0.0000');
    expect(res.grossProfitRub).toBe('0.00');
    expect(res.netProfitRub).toBe('0.00');
  });

  it('calculates percent, fixed RUB, and USDT fees without double-counting', () => {
    const res = calculateOperationFinancials({
      rubAmount: '100000',
      buyRate: '90.00',
      sellRate: '92.00',
      platformFeeType: FeeType.PERCENT_RUB,
      platformFeeValue: '0.5',
      merchantFeeType: FeeType.FIXED_USDT,
      merchantFeeValue: '5',
      additionalExpensesRub: '200',
    });
    expect(res.platformFeeRub).toBe('500.00'); // 0.5% of 100,000
    expect(res.merchantFeeRub).toBe('460.00'); // 5 * 92.00
    expect(res.additionalExpensesRub).toBe('200.00');
    const expectedNet =
      Number(res.grossProfitRub) - Number(res.platformFeeRub) - Number(res.merchantFeeRub) - 200;
    expect(Number(res.netProfitRub)).toBeCloseTo(expectedNet, 2);
  });

  it('marks operation as preliminary when sellRate is missing', () => {
    const res = calculateOperationFinancials({
      rubAmount: '90000',
      buyRate: '90.00',
      sellRate: null,
      platformFeeType: FeeType.FIXED_RUB,
      platformFeeValue: '100',
      merchantFeeType: FeeType.NONE,
      merchantFeeValue: '0',
      additionalExpensesRub: '0',
    });
    expect(res.isPreliminary).toBe(true);
    expect(res.grossProfitRub).toBe('0.00');
    expect(res.netProfitRub).toBe('-100.00');
  });

  it('rejects invalid zero or negative inputs', () => {
    expect(() =>
      calculateOperationFinancials({
        rubAmount: '0',
        buyRate: '90',
        platformFeeType: FeeType.NONE,
        platformFeeValue: '0',
        merchantFeeType: FeeType.NONE,
        merchantFeeValue: '0',
        additionalExpensesRub: '0',
      }),
    ).toThrow();
  });

  it('computes weighted averages across operations of different sizes', () => {
    const agg = aggregateOperations([
      {
        rubAmount: '10000.00',
        usdtAmount: '100.0000',
        sellRate: '102.0000',
        grossProfitRub: '200.00',
        platformFeeRub: '0.00',
        merchantFeeRub: '0.00',
        additionalExpensesRub: '0.00',
        netProfitRub: '200.00',
        netProfitUsdt: '1.9608',
      },
      {
        rubAmount: '90000.00',
        usdtAmount: '1000.0000',
        sellRate: '91.0000',
        grossProfitRub: '1000.00',
        platformFeeRub: '100.00',
        merchantFeeRub: '0.00',
        additionalExpensesRub: '0.00',
        netProfitRub: '900.00',
        netProfitUsdt: '9.8901',
      },
    ]);
    expect(agg.totalRub).toBe('100000.00');
    expect(agg.totalUsdt).toBe('1100.0000');
    expect(agg.totalGrossProfitRub).toBe('1200.00');
    expect(agg.totalNetProfitRub).toBe('1100.00');
    expect(agg.weightedSpreadPercent).toBe('1.2000');
  });

  it('formats currencies and durations', () => {
    expect(formatRub('25000.00')).toBe('25\u00A0000,00\u00A0₽');
    expect(formatUsdt('275.45')).toBe('275,45\u00A0USDT');
    expect(formatRate('90.76')).toBe('90,76\u00A0₽/USDT');
    expect(formatDurationClock(165)).toBe('02:45');
    expect(formatDurationHuman(16338)).toBe('4 ч 32 мин');
  });

  it('formats currency signs consistently for positive, negative, and zero amounts', () => {
    expect(formatRub('1234.5', true)).toBe('+1\u00A0234,50\u00A0₽');
    expect(formatRub('-1234.5', true)).toBe('-1\u00A0234,50\u00A0₽');
    expect(formatUsdt('1.5', true)).toBe('+1,50\u00A0USDT');
    expect(formatUsdt('-1.5', true)).toBe('-1,50\u00A0USDT');
    expect(formatUsdt('0', true)).toBe('0,00\u00A0USDT');
    expect(formatRub('invalid')).toBe('0,00\u00A0₽');
  });

  it('calculates category-based sheet order profit and remaining balance', () => {
    const merch = calculateSheetOrderTotals({
      rubAmount: '100000',
      rate: '90.00',
      profitPercent: '2.0',
      paidRub: '40000',
    });
    expect(merch.usdtAmount).toBe('1111.1111');
    expect(merch.profitRub).toBe('2000.00');
    expect(merch.remainingRub).toBe('60000.00');

    const maker = calculateSheetOrderTotals({
      rubAmount: '100000',
      rate: '90.00',
      profitPercent: '1.5',
      paidRub: '100000',
    });
    expect(maker.profitRub).toBe('1500.00');
    expect(maker.remainingRub).toBe('0.00');
  });

  it('calculates exact Vhod sheet profit with merchant coefficient and unclosed reserve', () => {
    // Реальный кейс из строки 94 "2 Отдел Вход": 4992 RUB @ 89, платёж 5000 RUB / 53.55 USDT @ Ikra_0925 (0.925)
    const eff = calculateSheetPaymentEffectiveUsdt('53.55', '0.925');
    expect(eff).toBe('49.5338');

    const resReleased = calculateSheetOrderVhod({
      rubAmount: '4992',
      rate: '89',
      paidRub: '5000',
      paymentsEffectiveUsdt: eff,
      statusName: 'Релиз',
      personalProfitPercent: '5',
    });
    expect(resReleased.usdtAmount).toBe('56.0899');
    expect(resReleased.remainingRub).toBe('-8.00');
    expect(resReleased.profitUsdt).toBe('6.5561');
    expect(resReleased.personalProfitUsdt).toBe('0.3278');

    // Незакрытый Нерелиз: если платежей нет, остаток полностью резервируется -> прибыль = 0
    const resUnclosed = calculateSheetOrderVhod({
      rubAmount: '50000',
      rate: '91.5',
      paidRub: '0',
      paymentsEffectiveUsdt: '0',
      statusName: 'Нерелиз',
      personalProfitPercent: '20',
    });
    expect(resUnclosed.profitUsdt).toBe('0.0000');

    const resOtherStatus = calculateSheetOrderVhod({
      rubAmount: '50000', rate: '91.5', paidRub: '0', paymentsEffectiveUsdt: '0',
      statusName: 'Передача закрыта', personalProfitPercent: '20',
    });
    expect(resOtherStatus.profitUsdt).toBe(resOtherStatus.usdtAmount);

    const summary = aggregateVhodAnalytics(
      [
        {
          rubAmount: '10000',
          remainingRub: '0',
          rate: '90',
          paidRub: '10000',
          usdtAmount: '111.1111',
          profitRub: '900.00',
          profitUsdt: '10.0000',
          personalProfitUsdt: '0.5000',
          statusName: 'Релиз',
          sourceName: 'Постоянник',
          payments: [
            { effectiveUsdt: '60.0000', coefficient: '0.9250', merchantId: 'm1', merchantName: 'Ikra_0925' },
            { effectiveUsdt: '40.0000', coefficient: '0.8800', merchantId: 'm2', merchantName: 'Caruso' },
          ],
        },
      ],
      { m1: 'Ikra', m2: 'Caruso' },
    );
    expect(summary.postsProfitUsdt).toBe('10.00');
    expect(summary.merchantStats).toEqual([
      { groupName: 'Ikra', checksCount: 1, turnoverUsdt: '60.00', profitShareUsdt: '6.00' },
      { groupName: 'Caruso', checksCount: 1, turnoverUsdt: '40.00', profitShareUsdt: '4.00' },
    ]);
    expect(summary.sourceStats[0]!.sourceName).toBe('Постоянник');
    expect(summary.sourceStats[0]!.personalProfitUsdt).toBe('0.50');
    expect(summary.sourceStats[0]!.ordersCount).toBe(1);
    expect(summary.sourceStats[0]!.turnoverUsdt).toBe('111.11');
  });

  it('resolves per-shift merchant coefficients from СПР (PayLord Apex Night vs Morning/Evening)', () => {
    const apex = {
      coefficient: '0.9400',
      nightCoefficient: '0.9400',
      morningCoefficient: '0.9450',
      eveningCoefficient: '0.9450',
    };
    expect(resolveMerchantCoefficientForShift(apex, 'NIGHT')).toBe('0.9400');
    expect(resolveMerchantCoefficientForShift(apex, 'MORNING')).toBe('0.9450');
    expect(resolveMerchantCoefficientForShift(apex, 'EVENING')).toBe('0.9450');

    // Проверка определения смены по МСК (UTC+3)
    expect(getShiftPeriodFromDate(new Date('2026-11-28T01:30:00Z'))).toBe('NIGHT');   // 04:30 MSK
    expect(getShiftPeriodFromDate(new Date('2026-11-28T09:00:00Z'))).toBe('MORNING'); // 12:00 MSK
    expect(getShiftPeriodFromDate(new Date('2026-11-28T16:00:00Z'))).toBe('EVENING'); // 19:00 MSK
  });

  it('includes LOST (Потеряшка) payments identically to PAID in money totals, merchant stats and analytics while counting them separately', () => {

    // Реальный кейс из строки 49 "2 Отдел Вход": 22850 RUB @ 90, Передача Заявки
    // Платежи: 10652 RUB (122.0580 USDT * 0.88 = 107.4110) + 10000 RUB (108.1198 * 0.925 = 100.0108)
    // Проверяем: пометка одного из платежей как LOST даёт идентичный расчёт с PAID
    const vhod = calculateSheetOrderVhod({
      rubAmount: '22850',
      rate: '90',
      paidRub: '20652',
      paymentsEffectiveUsdt: (122.058 * 0.88 + 108.1197967 * 0.925).toFixed(4),
      statusName: 'Передача Заявки',
      personalProfitPercent: '5',
    });
    expect(vhod.remainingRub).toBe('2198.00');
    expect(Number(vhod.profitUsdt)).toBeCloseTo(22.0448, 3); // Excel P49 = 22.04481469

    const makeOrders = (secondPayStatus: 'PAID' | 'LOST') => [
      {
        rubAmount: '22850',
        remainingRub: vhod.remainingRub,
        rate: '90',
        paidRub: '20652',
        usdtAmount: vhod.usdtAmount, // 253.8889 (N49)
        profitRub: vhod.profitRub,
        profitUsdt: vhod.profitUsdt,
        personalProfitUsdt: vhod.personalProfitUsdt,
        statusName: 'Передача Заявки',
        sourceName: 'Постоянник',
        payments: [
          {
            rubAmount: '10652',
            effectiveUsdt: '107.4110',
            status: 'PAID',
            coefficient: '0.8800',
            merchantId: 'm1',
            merchantName: 'Syndicate +8%',
          },
          {
            rubAmount: '10000',
            effectiveUsdt: '100.0108',
            status: secondPayStatus,
            coefficient: '0.9250',
            merchantId: 'm2',
            merchantName: 'Ikra_0925',
          },
        ],
      },
      {
        rubAmount: '30000',
        remainingRub: '-27',
        rate: '94.51',
        paidRub: '30027',
        usdtAmount: '317.4267',
        profitRub: '1499.89',
        profitUsdt: '15.8702',
        personalProfitUsdt: '3.1740',
        statusName: 'Релиз',
        sourceName: 'Bybit Мерч',
        payments: [
          {
            rubAmount: '30027',
            effectiveUsdt: '301.5565',
            status: 'PAID',
            coefficient: '0.8800',
            merchantId: 'm3',
            merchantName: 'Caruso',
          },
          {
            rubAmount: '1000',
            effectiveUsdt: '0.0000',
            status: 'PAID',
            coefficient: null,
            merchantId: null,
            merchantName: null,
          },
        ],
      },
    ];

    const summaryPaid = aggregateVhodAnalytics(makeOrders('PAID'), { m1: 'Syndicate', m2: 'Ikra', m3: 'Caruso' });
    const summaryLost = aggregateVhodAnalytics(makeOrders('LOST'), { m1: 'Syndicate', m2: 'Ikra', m3: 'Caruso' });

    // Все денежные показатели и распределения совпадают 1-в-1 между PAID и LOST
    expect(summaryLost.paymentsCount).toBe(summaryPaid.paymentsCount);
    expect(summaryLost.totalTurnoverUsdt).toBe(summaryPaid.totalTurnoverUsdt);
    expect(summaryLost.totalProfitUsdt).toBe(summaryPaid.totalProfitUsdt);
    expect(summaryLost.unreleasedUsdt).toBe(summaryPaid.unreleasedUsdt);
    expect(summaryLost.merchantStats).toEqual(summaryPaid.merchantStats);
    expect(summaryLost.sourceStats).toEqual(summaryPaid.sourceStats);

    // Но счётчики потеряшек отражают отмеченный чек отдельно
    expect(summaryPaid.lostPaymentsCount).toBe(0);
    expect(summaryPaid.lostPaymentsRub).toBe('0.00');
    expect(summaryLost.lostPaymentsCount).toBe(1);
    expect(summaryLost.lostPaymentsRub).toBe('10000.00');
    expect(summaryLost.incompleteOrdersCount).toBe(1);

    // Проверочные числа: оборот = (22850 - 2198)/90 + (30000 - (-27))/94.51 = 547.18
    expect(summaryLost.totalTurnoverUsdt).toBe('547.18');
    expect(summaryLost.unreleasedUsdt).toBe('229.47');

    const postSrc = summaryLost.sourceStats.find((s) => s.sourceName === 'Постоянник')!;
    expect(postSrc.ordersCount).toBe(0);
    expect(postSrc.totalOrdersCount).toBe(1);
    expect(postSrc.turnoverUsdt).toBe('253.89');

    const ikraStats = summaryLost.merchantStats.find((m) => m.groupName === 'Ikra')!;
    expect(ikraStats.checksCount).toBe(1);
    expect(ikraStats.turnoverUsdt).toBe('100.01');
  });

  it('rounds half-up in toScaledInt, sums with BigInt via sumScaled, and computes full calendar day in timezone', () => {
    expect(toScaledInt('100.125', 2)).toBe(10013n);
    expect(toScaledInt('100.124', 2)).toBe(10012n);
    expect(toScaledInt('-100.125', 2)).toBe(-10013n);

    expect(sumScaled(['0.10', '0.20', '1000000.05'], 2)).toBe('1000000.35');
    expect(sumScaled(['10.1234', '20.4321'], 4)).toBe('30.5555');

    // 2026-11-30 в Europe/Moscow (UTC+3): начало = 2026-11-29T21:00:00.000Z, конец = 2026-11-30T20:59:59.999Z
    const start = parseCalendarDateBoundary('2026-11-30', false, 'Europe/Moscow');
    const end = parseCalendarDateBoundary('2026-11-30', true, 'Europe/Moscow');
    expect(start.toISOString()).toBe('2026-11-29T21:00:00.000Z');
    expect(end.toISOString()).toBe('2026-11-30T20:59:59.999Z');
  });
});

it('считает недоливы и переливы по релизам раздельно, без переданных остатков', () => {
  const released = { statusName: 'Релиз' };
  expect(releaseDifferences([
    { ...released, remainingRub: '200.15' }, { ...released, remainingRub: '-200.15' },
    { ...released, remainingRub: '30000', handoverState: 'TRANSFERRED' },
    { statusName: 'Нерелиз', remainingRub: '500' },
  ])).toEqual({ underfillRub: '200.15', overfillRub: '200.15' });
});
