import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { currentMonth } from '../../../shared/domain/time';
import { compareYearMonths, type YearMonth } from '../../../tax-engine';
import { ForecastRevenue } from '../../invoices/application/forecast-revenue.use-case';
import { resolveMonth, type ResolvedMonth } from '../domain/monthly-record';

export type { ResolvedMonth };
import {
  MONTHLY_RECORD_REPOSITORY,
  type MonthlyRecordRepository,
} from './ports/monthly-record.repository';

/** Records of the given months, with the revenue the calculations use. Reads only. */
@Injectable()
export class ResolveMonthlyRecords {
  constructor(
    @Inject(MONTHLY_RECORD_REPOSITORY) private readonly records: MonthlyRecordRepository,
    private readonly forecast: ForecastRevenue,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(company: CompanyRef, months: readonly YearMonth[]): Promise<ResolvedMonth[]> {
    // The current month is forecast from the active patients even before its checklist opens.
    const thisMonth = currentMonth(this.clock.now());
    const projected =
      compareYearMonths(thisMonth, company.activityStartMonth) >= 0 ? thisMonth : undefined;
    const [records, forecasts] = await Promise.all([
      this.records.findMany(company.id, months),
      this.forecast.execute(company.id, months, projected),
    ]);
    const byMonth = new Map(records.map((r) => [r.month, r]));
    return months.map((m) => resolveMonth(m, byMonth.get(m), forecasts.get(m) ?? null));
  }
}
