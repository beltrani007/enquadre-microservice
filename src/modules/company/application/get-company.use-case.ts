import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/domain/domain-error';
import type { Company } from '../domain/company';
export type { Company };

import { COMPANY_REPOSITORY, type CompanyRepository } from './ports/company.repository';

@Injectable()
export class GetCompany {
  constructor(@Inject(COMPANY_REPOSITORY) private readonly companies: CompanyRepository) {}

  async execute(companyId: string): Promise<Company> {
    const company = await this.companies.findById(companyId);
    if (!company) throw new DomainError('not_found', 'company_not_found');
    return company;
  }
}
