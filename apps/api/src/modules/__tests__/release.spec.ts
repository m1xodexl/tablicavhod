import { describe, expect, it } from 'vitest';
import { checkReceipt, checkRelease } from '../sheet-orders/sheet-orders.module';

describe('Проверки расчёта перед сохранением', () => {
  it('не требует подтверждения при нулевом остатке', () => {
    expect(() => checkRelease('0.00')).not.toThrow();
  });
  it.each(['0.01', '800.00', '5000.00', '-0.01', '-200.00', '-500.01', '-1000.00', '-5000.00'])('подтверждение относится к точной сумме %s', (amount) => {
    expect(() => checkRelease(amount)).toThrow(Number(amount) > 0 ? 'Недолив' : 'Перелив');
    expect(() => checkRelease(amount, 'release:1.00')).toThrow();
    expect(() => checkRelease(amount, 'release:' + amount)).not.toThrow();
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
