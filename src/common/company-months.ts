import { BadRequestException } from '@nestjs/common';
import { addMonths, compareYearMonths, type YearMonth } from '../tax-engine';

/**
 * Throws 400 `month_out_of_range` unless `first ≤ month ≤ last`. `first` is
 * usually the month the company started; `last` the latest month a screen allows.
 */
export function assertMonthInRange(month: YearMonth, first: YearMonth, last: YearMonth): void {
  if (compareYearMonths(month, first) < 0 || compareYearMonths(month, last) > 0) {
    throw new BadRequestException({
      statusCode: 400,
      code: 'month_out_of_range',
      allowed: { from: first, to: last },
    });
  }
}

/** Months from `from` to `to`, inclusive. */
export function monthRange(from: YearMonth, to: YearMonth): YearMonth[] {
  const months: YearMonth[] = [];
  for (let m = from; compareYearMonths(m, to) <= 0; m = addMonths(m, 1)) months.push(m);
  return months;
}

export function activityStartMonth(company: { activityStart: Date }): YearMonth {
  return company.activityStart.toISOString().slice(0, 7);
}
