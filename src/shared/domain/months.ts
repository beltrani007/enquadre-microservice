import { addMonths, compareYearMonths, type YearMonth } from '../../tax-engine';
import { DomainError } from './domain-error';

/** Months from `from` to `to`, inclusive; empty when `from` is after `to`. */
export function monthRange(from: YearMonth, to: YearMonth): YearMonth[] {
  const months: YearMonth[] = [];
  for (let m = from; compareYearMonths(m, to) <= 0; m = addMonths(m, 1)) months.push(m);
  return months;
}

/** Throws `month_out_of_range` unless `first ≤ month ≤ last`. */
export function assertMonthInRange(month: YearMonth, first: YearMonth, last: YearMonth): void {
  if (compareYearMonths(month, first) < 0 || compareYearMonths(month, last) > 0) {
    throw new DomainError('invalid', 'month_out_of_range', { allowed: { from: first, to: last } });
  }
}
