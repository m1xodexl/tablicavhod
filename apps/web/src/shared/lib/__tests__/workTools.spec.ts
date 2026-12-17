import { describe, it, expect } from 'vitest';
import { averageTimeLabel, compactOrderDuration, movementClipboard, elapsedLabel, orderDuration, orderTimerTone, runningOrder } from '../workTools';

describe('Рабочая смена', () => {
  it('отличает отсутствие измерений от короткой работы и показывает часы', () => {
    expect(averageTimeLabel(null)).toBe('—');
    expect(averageTimeLabel(0)).toBe('< 1 с');
    expect(averageTimeLabel(93)).toBe('1 мин 33 с');
    expect(averageTimeLabel(3900)).toBe('1 ч 5 мин');
  });
  it('копирует ровно три колонки без шапки и сохраняет знак и точность USDT', () => {
    expect(
      movementClipboard([
        { amount: '-12.3456', employeeName: 'Анна', comment: 'смена\t2\nмск' },
        { amount: '100', employeeName: 'Иван', comment: '' },
      ]).text,
    ).toBe('-12,3456\tАнна\tсмена 2 мск\n100\tИван\t');
  });
  it('оставляет текст комментария текстом при вставке', () => {
    expect(movementClipboard([{ amount: '-5', employeeName: 'А', comment: '=1+1' }]).text).toBe(
      "-5\tА\t'=1+1",
    );
  });
  it('передаёт в Sheets одну сумму, имя и широкий текстовый комментарий на каждую строку', () => {
    const { html } = movementClipboard([
      { amount: '-12.3456', employeeName: 'Иван', comment: '00123' },
      { amount: '5', employeeName: 'Анна', comment: '' },
      { amount: '1', employeeName: 'А & Б', comment: '=1+1</td><td>"тест"' },
    ]);
    expect(html.match(/<tr>/g)).toHaveLength(3);
    expect(html.match(/<td /g)).toHaveLength(9);
    expect(html.match(/colspan="5"/g)).toHaveLength(3);
    expect(html).toContain('>-12,3456</td>');
    expect(html).toContain('А &amp; Б');
    expect(html).toContain("'=1+1&lt;/td&gt;&lt;td&gt;&quot;тест&quot;");
    const values = Array.from(html.matchAll(/data-sheets-value="([^"]+)"/g), (match) =>
      JSON.parse(match[1]!.replaceAll('&quot;', '"')),
    );
    expect(values[0]).toEqual({ 1: 3, 3: -12.3456 });
    expect(values[2]).toEqual({ 1: 2, 2: '00123' });
    expect(values[5]).toEqual({ 1: 2, 2: '' });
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
  it('сокращает таймер заявки и отличает минуты от часов', () => {
    expect(compactOrderDuration('00:00:00')).toBe('00:00');
    expect(compactOrderDuration('00:59:59')).toBe('59:59');
    expect(compactOrderDuration('01:00:00')).toBe('1ч00м');
    expect(compactOrderDuration('25:05:42')).toBe('25ч05м');
    expect(compactOrderDuration('100:00:00')).toBe('4д4ч');
    expect(compactOrderDuration('—')).toBe('—');
  });
  it('меняет цвет ровно через час и через три часа', () => {
    expect(orderTimerTone('00:59:59')).toBe('success');
    expect(orderTimerTone('01:00:00')).toBe('warning');
    expect(orderTimerTone('02:59:59')).toBe('warning');
    expect(orderTimerTone('03:00:00')).toBe('danger');
    expect(orderTimerTone('100:00:00')).toBe('danger');
    expect(orderTimerTone('—')).toBeUndefined();
  });
  it('скрывает таймер после релиза и передачи', () => {
    expect(runningOrder({ statusName: 'Готово', statusWorkflowName: 'Релиз' })).toBe(false);
    expect(runningOrder({ statusName: 'Нерелиз', handoverState: 'TRANSFERRED' })).toBe(false);
    expect(runningOrder({ statusName: 'Нерелиз', handoverState: 'CLAIMED' })).toBe(true);
  });
});
