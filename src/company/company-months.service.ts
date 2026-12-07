import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../shared/application/clock';
import { activityStartMonth, assertMonthInRange, assertMonthOpen } from '../common/company-months';
import { currentMonth } from '../shared/domain/time';
import type { Company } from '../generated/prisma/client';
import { PrismaService } from '../shared/infrastructure/prisma/prisma.service';
import { addMonths, type YearMonth } from '../tax-engine';

/** Which months of the company a screen may read or change. */
@Injectable()
export class CompanyMonthsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Loads the company and throws 400 `month_out_of_range` unless `month` lies
   * between its activity start and `monthsAhead` months after the current one.
   */
  async assertInRange(companyId: string, month: YearMonth, monthsAhead: number): Promise<Company> {
    const company = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    const last = addMonths(currentMonth(this.clock.now()), monthsAhead);
    assertMonthInRange(month, activityStartMonth(company), last);
    return company;
  }

  /** Throws 409 `month_closed` when the month was closed. */
  assertOpen(companyId: string, month: YearMonth): Promise<void> {
    return assertMonthOpen(this.prisma, companyId, month);
  }
}
