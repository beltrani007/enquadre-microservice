import { Inject, Injectable } from '@nestjs/common';
import { COMPANY_REPOSITORY, type CompanyRepository } from './ports/company.repository';

/** The company of a user, or null before the onboarding. */
@Injectable()
export class FindCompanyOfUser {
  constructor(@Inject(COMPANY_REPOSITORY) private readonly companies: CompanyRepository) {}

  execute(userId: string): Promise<string | null> {
    return this.companies.findIdByUserId(userId);
  }
}
