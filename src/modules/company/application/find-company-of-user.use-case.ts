import { Inject, Injectable } from '@nestjs/common';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { activityStartMonth } from '../domain/company';
import { COMPANY_REPOSITORY, type CompanyRepository } from './ports/company.repository';

/** The company of a user, or null before the onboarding. */
@Injectable()
export class FindCompanyOfUser {
  constructor(@Inject(COMPANY_REPOSITORY) private readonly companies: CompanyRepository) {}

  async execute(userId: string): Promise<CompanyRef | null> {
    const company = await this.companies.findByUserId(userId);
    return company ? { id: company.id, activityStartMonth: activityStartMonth(company) } : null;
  }
}
