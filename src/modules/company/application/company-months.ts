import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { DomainError } from '../../../shared/domain/domain-error';
import { assertMonthInRange } from '../../../shared/domain/months';
import { currentMonth } from '../../../shared/domain/time';
import { addMonths, type YearMonth } from '../../../tax-engine';
import { activityStartMonth, type Company } from '../domain/company';
import { COMPANY_REPOSITORY, type CompanyRepository } from './ports/company.repository';

/** Which months of the company a screen may read or change. */
@Injectable()
export class CompanyMonths {
  constructor(
    @Inject(COMPANY_REPOSITORY) private readonly companies: CompanyRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Loads the company and throws `month_out_of_range` unless `month` lies
   * between its activity start and `monthsAhead` months after the current one.
   */
  async assertInRange(companyId: string, month: YearMonth, monthsAhead: number): Promise<Company> {
    const company = await this.companies.findById(companyId);
    if (!company) throw new DomainError('not_found', 'company_not_found');
    const last = addMonths(currentMonth(this.clock.now()), monthsAhead);
    assertMonthInRange(month, activityStartMonth(company), last);
    return company;
  }
}
