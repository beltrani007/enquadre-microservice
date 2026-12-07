import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { currentMonth } from '../../../shared/domain/time';
import type { YearMonth } from '../../../tax-engine';
import { historyMonths, type ResolvedMonth } from '../domain/monthly-record';
import { ResolveMonthlyRecords } from './resolve-monthly-records.use-case';

/** History screen; defaults to the 12 months ending in the current one. */
@Injectable()
export class ListMonthlyRecords {
  constructor(
    private readonly resolve: ResolveMonthlyRecords,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(company: CompanyRef, from?: YearMonth, to?: YearMonth): Promise<ResolvedMonth[]> {
    const months = historyMonths(currentMonth(this.clock.now()), from, to);
    return await this.resolve.execute(company, months);
  }
}
