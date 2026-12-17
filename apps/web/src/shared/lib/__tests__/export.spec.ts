import { describe, expect, it } from 'vitest';
import { formatDurationHuman, formatRub, formatUsdt } from '@processing/shared';
import {
  formatSheetOrdersForClipboard,
  sanitizeCsvCell,
} from '../export';

describe('Web formatting and export security', () => {
  it('formats financial and duration values consistently', () => {
    expect(formatRub('15000')).toBe('15\u00A0000,00\u00A0₽');
    expect(formatUsdt('165.28')).toBe('165,28\u00A0USDT');
    expect(formatDurationHuman(3660)).toBe('1 ч 1 мин');
  });

  it('neutralizes CSV formula injection while preserving plain negative numbers', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe("'=CMD(\"calc\")");
    expect(sanitizeCsvCell('+1+1')).toBe("'+1+1");
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(sanitizeCsvCell('-cmd()')).toBe("'-cmd()");
    expect(sanitizeCsvCell('-123.45')).toBe('-123.45');
    expect(sanitizeCsvCell(-99.5)).toBe('-99.5');
  });

  it('formats sheet orders as TSV without header or left summary column for Google Sheets paste', () => {
    const orders: Parameters<typeof formatSheetOrdersForClipboard>[0] = [
      {
        id: 'o1',
        orderNumber: 108,
        dailyNumber: 1,
        dailyDate: '2026-12-01',
        externalId: '212732',
        employeeId: 'e1',
        employeeName: 'Иван',
        shiftId: 's1',
        shiftPeriod: 'MORNING',
        categoryId: null,
        categoryName: null,
        categoryColor: null,
        sourceId: null,
        sourceName: 'Постоянник',
        sourceColor: null,
        statusId: null,
        statusName: 'Нерелиз',
        statusColor: 'yellow',
        accountId: null,
        accountName: 'Bybit Arzy',
        telegram: '@client',
        telegramId: '12345',
        phone: '+79001112233',
        fullName: 'Иванов Иван',
        bankId: null,
        bankName: 'Т-Банк',
        rate: '90.0000',
        rubAmount: '9000.00',
        usdtAmount: '100.0000',
        paidRub: '9000.00',
        remainingRub: '0.00',
        appliedProfitPercent: null,
        appliedPersonalProfitPercent: null,
        profitRub: '0.00',
        profitUsdt: '0.0000',
        personalProfitUsdt: '0.0000',
        comment: 'Ждём\nчек',
        phones: [],
        payments: [
          {
            id: 'p1',
            sheetOrderId: 'o1',
            rubAmount: '9000.00',
            rate: '90.0000',
            usdtAmount: '100.0000',
            isAutoUsdt: false,
            status: 'PAID' as any,
            coefficient: '0.9250',
            needsMerchant: false,
            effectiveUsdt: '92.5000',
            merchantId: 'm1',
            merchantName: '7X_0865',
            bankId: null,
            bankName: null,
            requisite: null,
            comment: null,
            createdAt: '2026-12-01T08:00:00.000Z',
          },
        ],
        paymentsCount: 1,
        lostPaymentsCount: 0,
        hasIncompleteCalculation: false,
        handoverState: 'NONE',
        handoverFromEmployeeId: null,
        handoverFromEmployeeName: null,
        handoverTargetEmployeeId: null,
        handoverTargetEmployeeName: null,
        handoverComment: null,
        handoverInitiatedAt: null,
        handoverClaimedAt: null,
        createdAt: '2026-12-01T08:00:00.000Z',
        updatedAt: '2026-12-01T08:00:00.000Z',
      },
    ];
    const tsv = formatSheetOrdersForClipboard(orders);
    const original = orders[0]!;
    const phone = {
      id: 'r1', sheetOrderId: original.id, phone: '+7 (900) 111-22-33', fullName: 'Иванов Иван',
      bankId: null, bankName: 'Т-Банк', requisite: null, comment: null, sortOrder: 0,
      createdAt: original.createdAt,
    };
    const second = { ...phone, id: 'r2', phone: '+7 900 444-55-66', fullName: 'Петров Пётр', sortOrder: 1 };
    const cells = (phones: typeof original.phones) =>
      formatSheetOrdersForClipboard([{ ...original, phones }]).split('\t');
    const multiple = cells([phone, second]);
    expect(multiple.slice(5, 8)).toEqual([
      '79001112233 - 79004445566', 'Иванов Иван - Петров Пётр', 'Т-Банк',
    ]);
    expect(multiple.slice(8)).toEqual(tsv.split('\t').slice(8));
    expect(cells([{ ...phone, fullName: null }, second])[6]).toBe('не указано - Петров Пётр');
    expect(cells([phone, { ...second, fullName: null }])[6]).toBe('Иванов Иван - не указано');
    expect(cells([{ ...phone, phone: original.phone!, fullName: null }])[6]).toBe('Иванов Иван');
    const [sent, received] = formatSheetOrdersForClipboard([
      { ...original, statusName: 'Релиз', handoverState: 'TRANSFERRED' },
      { ...original, statusName: 'Релиз', handoverState: 'CLAIMED' },
    ]).split('\n');
    expect(sent?.split('\t')[12]).toContain('-IF(INDIRECT("O"&ROW())>0;');
    expect(received?.split('\t')[12]).toContain('-IF(OR(INDIRECT("Q"&ROW())="Нерелиз";');

    const cols = tsv.split('\t');
    expect(cols.slice(0, 10)).toEqual([
      '212732',
      'Постоянник',
      'Bybit Arzy',
      '@client',
      '12345',
      '79001112233',
      'Иванов Иван',
      'Т-Банк',
      '90',
      '9000',
    ]);
    expect(cols[10]).toBe('=IFERROR(INDIRECT("M"&ROW())/INDIRECT("L"&ROW());"")');
    expect(cols[11]).toContain('=INDIRECT("M"&ROW())-SUM(INDIRECT("S"&ROW());INDIRECT("Z"&ROW())');
    expect(cols[12]).toContain('=INDIRECT("N"&ROW())-SUM(INDIRECT("X"&ROW());INDIRECT("AE"&ROW())');
    expect(cols[13]).toBe('Нерелиз');
    expect(cols[14]).toBe('');
    expect(cols.slice(15)).toEqual([
      '9000',
      '100',
      '7X_0865',
      '',
      '0,925',
      '=IFERROR(INDIRECT("T"&ROW())*INDIRECT("W"&ROW());0)',
      '',
    ]);
  });
});
