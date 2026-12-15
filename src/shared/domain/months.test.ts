import { describe, expect, it } from 'vitest';
import { DomainError } from './domain-error';
import { assertMonthInRange, monthRange } from './months';

describe('months', () => {
  it('lists the months between two months, inclusive', () => {
    expect(monthRange('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(monthRange('2027-02', '2026-11')).toEqual([]);
  });

  it('refuses a month outside the allowed range', () => {
    expect(() => {
      assertMonthInRange('2026-12', '2026-01', '2026-12');
    }).not.toThrow();
    expect(() => {
      assertMonthInRange('2027-01', '2026-01', '2026-12');
    }).toThrow(
      new DomainError('invalid', 'month_out_of_range', {
        allowed: { from: '2026-01', to: '2026-12' },
      }),
    );
  });
});
