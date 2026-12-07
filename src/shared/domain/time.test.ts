import { describe, expect, it } from 'vitest';
import { currentMonth, today } from './time';

describe('São Paulo calendar', () => {
  it('uses the São Paulo date, not UTC', () => {
    // 02:00 UTC on Dec 1 is still 23:00 on Nov 30 in São Paulo (UTC−3).
    const now = new Date('2026-12-01T02:00:00Z');
    expect(currentMonth(now)).toBe('2026-11');
    expect(today(now)).toBe('2026-11-30');
  });

  it('turns the month at midnight in São Paulo', () => {
    const now = new Date('2026-12-01T03:00:00Z');
    expect(currentMonth(now)).toBe('2026-12');
    expect(today(now)).toBe('2026-12-01');
  });
});
