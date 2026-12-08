import { BadRequestException, ConflictException } from '@nestjs/common';
import type { PrismaService } from '../shared/infrastructure/prisma/prisma.service';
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

/** Throws 409 `month_closed` when the month was closed (closing screen). */
export async function assertMonthOpen(
  prisma: PrismaService,
  companyId: string,
  month: YearMonth,
): Promise<void> {
  const record = await prisma.monthlyRecord.findUnique({
    where: { companyId_month: { companyId, month } },
    select: { closedAt: true },
  });
  if (record?.closedAt) throw new ConflictException({ statusCode: 409, code: 'month_closed' });
}
