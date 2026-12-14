import { Inject, Injectable } from '@nestjs/common';
import { CIPHER, type Cipher } from '../../../shared/application/cipher';
import { TOKEN_GENERATOR, type TokenGenerator } from '../../../shared/application/token-generator';
import { CALENDAR_TOKEN_CONTEXT } from '../domain/calendar-token';
import { COMPANY_REPOSITORY, type CompanyRepository } from './ports/company.repository';

/**
 * Creates a new calendar feed token, replacing the previous one. Only its hash
 * (to find the company) and an encrypted copy (to show the link again) are stored.
 */
@Injectable()
export class RenewCalendarToken {
  constructor(
    @Inject(COMPANY_REPOSITORY) private readonly companies: CompanyRepository,
    @Inject(TOKEN_GENERATOR) private readonly tokens: TokenGenerator,
    @Inject(CIPHER) private readonly cipher: Cipher,
  ) {}

  async execute(companyId: string): Promise<string> {
    const token = this.tokens.generate();
    await this.companies.setCalendarToken(companyId, {
      hash: this.tokens.hash(token),
      encrypted: this.cipher.encrypt(token, CALENDAR_TOKEN_CONTEXT),
    });
    return token;
  }
}
