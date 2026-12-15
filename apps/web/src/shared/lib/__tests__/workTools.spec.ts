import { describe, it, expect } from 'vitest';
import { movementClipboard, elapsedLabel, orderDuration, runningOrder } from '../workTools';

describe('Рабочая смена', () => {
  it('копирует ровно три колонки без шапки и сохраняет знак и точность USDT', () => {
    expect(
      movementClipboard([
        { amount: '-12.3456', employeeName: 'Анна', comment: 'смена\t2\nмск' },
        { amount: '100', employeeName: 'Иван', comment: '' },
      ]),
    ).toBe('-12,3456\tАнна\tсмена 2 мск\n100\tИван\t');
  });
  it('оставляет текст комментария текстом при вставке', () => {
    expect(movementClipboard([{ amount: '-5', employeeName: 'А', comment: '=1+1' }])).toBe(
      "-5\tА\t'=1+1",
    );
  });
  it('считает минуты и дни с реальной отметки', () => {
    const start = '2026-01-01T22:00:00Z';
    expect(elapsedLabel(start, Date.parse(start) + 61000)).toBe('1 мин');
    expect(elapsedLabel(start, Date.parse(start) + 90000000)).toBe('1 д 1 ч');
  });
  it('показывает длительность заявки без сброса в полночь и без отрицательных значений', () => {
    const start = '2026-01-01T22:00:00Z';
    const now = Date.parse(start);
    expect(orderDuration(start, now - 1000)).toBe('00:00:00');
    expect(orderDuration(start, now + 1029000)).toBe('00:17:09');
    expect(orderDuration(start, now + 90000000)).toBe('25:00:00');
    expect(orderDuration('invalid', now)).toBe('—');
  });
  it('скрывает таймер после релиза и передачи', () => {
    expect(runningOrder({ statusName: 'Готово', statusWorkflowName: 'Релиз' })).toBe(false);
    expect(runningOrder({ statusName: 'Нерелиз', handoverState: 'TRANSFERRED' })).toBe(false);
    expect(runningOrder({ statusName: 'Нерелиз', handoverState: 'CLAIMED' })).toBe(true);
  });
});
