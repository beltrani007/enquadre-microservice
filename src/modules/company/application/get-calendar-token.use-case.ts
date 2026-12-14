import { Inject, Injectable } from '@nestjs/common';
import { CIPHER, type Cipher } from '../../../shared/application/cipher';
import { CALENDAR_TOKEN_CONTEXT } from '../domain/calendar-token';
import { COMPANY_REPOSITORY, type CompanyRepository } from './ports/company.repository';

/** The company's calendar feed token, decrypted, or null before the user creates a link. */
@Injectable()
export class GetCalendarToken {
  constructor(
    @Inject(COMPANY_REPOSITORY) private readonly companies: CompanyRepository,
    @Inject(CIPHER) private readonly cipher: Cipher,
  ) {}

  async execute(companyId: string): Promise<string | null> {
    const sealed = await this.companies.findCalendarToken(companyId);
    return sealed === null ? null : this.cipher.decrypt(sealed, CALENDAR_TOKEN_CONTEXT);
  }
}
