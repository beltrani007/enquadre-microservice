import { Inject, Injectable } from '@nestjs/common';
import { TOKEN_GENERATOR, type TokenGenerator } from '../../../shared/application/token-generator';
import type { Company } from '../domain/company';
import { COMPANY_REPOSITORY, type CompanyRepository } from './ports/company.repository';

/** The company a calendar feed token belongs to, or null for an unknown or replaced token. */
@Injectable()
export class FindCompanyByCalendarToken {
  constructor(
    @Inject(COMPANY_REPOSITORY) private readonly companies: CompanyRepository,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
  ) {}

  execute(token: string): Promise<Company | null> {
    return this.companies.findByCalendarTokenHash(this.tokens.hash(token));
  }
}
