import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { DomainError } from '../../../shared/domain/domain-error';
import type { AccountExport } from '../domain/account-data';
import { ACCOUNT_DATA_READER, type AccountDataReader } from './ports/account-data.reader';

export type { AccountExport };

/** Every piece of the user's account, for the JSON export (PRD RNF-07). */
@Injectable()
export class ExportAccountData {
  constructor(
    @Inject(ACCOUNT_DATA_READER) private readonly reader: AccountDataReader,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(userId: string): Promise<AccountExport> {
    const data = await this.reader.read(userId);
    if (!data) throw new DomainError('not_found', 'user_not_found');
    return { exportedAt: this.clock.now(), ...data };
  }
}
