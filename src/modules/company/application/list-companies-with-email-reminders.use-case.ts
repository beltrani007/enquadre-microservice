import { Inject, Injectable } from '@nestjs/common';
import type { Company } from '../domain/company';
import { COMPANY_REPOSITORY, type CompanyRepository } from './ports/company.repository';

/** Companies whose user turned the daily reminder e-mail on (the default). */
@Injectable()
export class ListCompaniesWithEmailReminders {
  constructor(@Inject(COMPANY_REPOSITORY) private readonly companies: CompanyRepository) {}

  execute(): Promise<Company[]> {
    return this.companies.findWithEmailReminders();
  }
}
