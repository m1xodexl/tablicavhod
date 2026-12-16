import { describe, expect, it } from 'vitest';
import { checkReceipt, checkRelease } from '../sheet-orders/sheet-orders.module';

describe('Проверки расчёта перед сохранением', () => {
  it.each(['0.00', '-200.00', '-500.00'])('не требует подтверждения при остатке %s', (amount) => {
    expect(() => checkRelease(amount, 'EMPLOYEE')).not.toThrow();
  });
  it.each(['0.01', '800.00', '-500.01', '-1000.00'])('подтверждение относится к точной сумме %s', (amount) => {
    expect(() => checkRelease(amount, 'EMPLOYEE', 'release:1.00')).toThrow();
    expect(() => checkRelease(amount, 'EMPLOYEE', 'release:' + amount)).not.toThrow();
  });
  it('проверяет запреты до подтверждения', () => {
    expect(() => checkRelease('800.01', 'TEAM_LEAD', 'release:800.01')).toThrow('800');
    expect(() => checkRelease('-1000.01', 'EMPLOYEE', 'release:-1000.01')).toThrow('тимлиду');
    expect(() => checkRelease('-1000.01', 'TEAM_LEAD')).toThrow('Подтвердить');
    expect(() => checkRelease('-1000.01', 'TEAM_LEAD', 'release:-1000.01')).not.toThrow();
  });
  it.each(['500', '2000'])('проверяет расхождение ровно вдвое в обе стороны (%s ₽)', (rub) => {
    expect(() => checkReceipt(rub, '10', '100')).toThrow('вдвое');
    expect(() => checkReceipt(rub, '10', '100', 'rate:' + rub + ':10:100')).not.toThrow();
  });
  it('не мешает обычным платежам', () => {
    for (const rub of ['500.01', '1999.99']) expect(() => checkReceipt(rub, '10', '100')).not.toThrow();
    expect(() => checkReceipt('10', '0.000001', '100')).toThrow('положительные');
  });
});
