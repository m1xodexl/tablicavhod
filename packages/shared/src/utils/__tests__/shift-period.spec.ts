import { describe, expect, it } from 'vitest';
import { getShiftPeriodEnd, getShiftPeriodFromDate, isShiftPeriodOver } from '../finance';

describe('Рабочие периоды по Москве', () => {
  it.each([
    ['2026-12-11T00:01:00+03:00', '2026-12-11T08:00:00+03:00', 'NIGHT', 'MORNING'],
    ['2026-12-11T15:59:59+03:00', '2026-12-11T16:00:00+03:00', 'MORNING', 'EVENING'],
    ['2026-12-31T16:00:00+03:00', '2027-01-01T00:00:00+03:00', 'EVENING', 'NIGHT'],
  ])('для старта %s граница наступает в %s', (start, end, period, next) => {
    const boundary = Date.parse(end);
    expect(getShiftPeriodFromDate(new Date(start))).toBe(period);
    expect(getShiftPeriodEnd(start)).toBe(boundary);
    expect(isShiftPeriodOver(start, boundary - 1)).toBe(false);
    expect(isShiftPeriodOver(start, boundary)).toBe(true);
    expect(getShiftPeriodFromDate(new Date(boundary))).toBe(next);
    expect(isShiftPeriodOver(start, Date.parse(start) + 86_400_000)).toBe(true);
  });
});
