import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { queryRows } from '../sheet-orders/order-query';
import { WorkToolsController } from '../sheet-orders/work-tools.controller';

const d = (n: number) => new Prisma.Decimal(n);
const order: Parameters<typeof queryRows>[0] = {
  id: 'test',
  dailyNumber: 1,
  employee: { displayName: 'Тест' },
  shiftPeriod: 'NIGHT',
  createdAt: new Date('2026-12-15T22:00Z'),
  shift: { startedAt: new Date('2026-12-15T20:00Z') },
  source: null,
  statusId: null,
  status: { name: 'Релиз', workflowName: 'Релиз' },
  handoverState: null,
  rate: d(100),
  rubAmount: d(30000),
  remainingRub: d(-300),
  profitUsdt: d(17.402),
  phone: null,
  bankName: null,
  bankId: null,
  fullName: null,
  phones: [],
  payments: [
    [10100, 0.868],
    [15150, 0.98],
    [5050, 0.92],
  ].map(([rub, coef], i) => ({
    rubAmount: d(rub!),
    rate: d(100),
    coefficient: d(coef!),
    effectiveUsdt: d(rub!).div(100).mul(coef!),
    usdtAmount: d(rub!).div(100),
    merchantName: 'Тест',
    status: i === 1 ? 'LOST' : 'PAID',
    bankName: 'Банк',
    bankId: null,
    phoneId: 'p' + i,
    clientRequestId: null,
    requisite: null,
    recipientFullName: 'ФИО ' + i,
    recipientPhone: '700' + i,
  })),
};
describe('Query Вход', () => {
  it('повторяет номер и расход, распределяет перелив и оставляет получателя каждого чека', () => {
    const rows = queryRows(order, 1440000).map((r) => r.cells);
    expect(
      rows.every((r) => r.length === 28 && r[12] === 282.598 && r[18] === 1 && r[16] === 24),
    ).toBe(true);
    expect(rows[0]!.slice(0, 5)).toEqual(['15.12.2026', 'Первый', 'Вход', 'Ночь', 2]);
    expect(rows.map((r) => r[19])).toEqual([1, 2, 3]);
    expect(rows.map((r) => r[14])).toEqual([12.332, 1.53, 3.54]);
    expect(rows.map((r) => r[27])).toEqual(rows.map((r) => r[14]));
    expect(rows[1]![24]).toBe('Потеряшка');
    expect(rows[1]!.slice(7, 10)).toEqual(['7001', 'ФИО 1', 'Банк']);
  });
  it('сохраняет пустые поля без чека и неизвестного времени', () => {
    const [r] = queryRows({ ...order, shift: null, payments: [], profitUsdt: d(0) });
    expect(r!.cells.slice(0, 2)).toEqual(['16.12.2026', 'Второй']);
    expect(r!.cells.slice(19)).toEqual(Array(9).fill(null));
    expect(r!.cells[16]).toBeNull();
  });
  it('при передаче оставляет прибыль именно этой части, без перерасчёта по полному номиналу', () => {
    const rows = queryRows({
      ...order,
      handoverState: 'TRANSFERRED',
      remainingRub: d(5000),
      profitUsdt: d(2.1234),
      payments: order.payments.slice(0, 2),
    });
    expect(rows.reduce((s, r) => s.plus(Number(r.cells[27])), d(0)).toString()).toBe('2.1234');
  });
  it('отсекает неверный период до запроса к базе', async () => {
    const api = new WorkToolsController({} as never);
    await expect(api.orderQuery('2025-01-01', '2025-02-01')).rejects.toThrow('31');
    await expect(api.orderQuery('2025-01-02', '2025-01-01')).rejects.toThrow('31');
  });
});
