import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../shared/application/unit-of-work';
import { DomainError } from '../../../shared/domain/domain-error';
import { currentMonth } from '../../../shared/domain/time';
import type { IsoDate } from '../../../tax-engine';
import { AcceptTerms } from '../../identity/application/accept-terms.use-case';
import {
  DEFAULT_SETTINGS,
  resolveInvoiceDay,
  type Company,
  type CompanySettings,
} from '../domain/company';
import { COMPANY_REPOSITORY, type CompanyRepository } from './ports/company.repository';
import {
  HISTORY_IMPORTER,
  type HistoryImporter,
  type HistoryMonth,
} from './ports/history-importer';

export interface OnboardingInput {
  tradeName: string;
  activityStart: IsoDate;
  termsVersion: string;
  settings?: Partial<CompanySettings> | undefined;
  history: HistoryMonth[];
}

/** First access: the company, the accepted terms and the previous months, all or nothing. */
@Injectable()
export class OnboardCompany {
  constructor(
    @Inject(COMPANY_REPOSITORY) private readonly companies: CompanyRepository,
    @Inject(HISTORY_IMPORTER) private readonly history: HistoryImporter,
    private readonly acceptTerms: AcceptTerms,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(userId: string, input: OnboardingInput): Promise<Company> {
    const now = this.clock.now();
    const thisMonth = currentMonth(now);
    const startMonth = input.activityStart.slice(0, 7);
    const invalid = input.history.filter((m) => m.month >= thisMonth || m.month < startMonth);
    if (invalid.length > 0) {
      throw new DomainError('invalid', 'invalid_history_months', {
        months: invalid.map((m) => m.month),
      });
    }
    const settings = { ...DEFAULT_SETTINGS, ...input.settings };
    settings.invoiceDay = resolveInvoiceDay(settings.invoiceMode, input.settings?.invoiceDay);
    if (await this.companies.findIdByUserId(userId)) {
      throw new DomainError('conflict', 'already_onboarded');
    }

    return this.uow.run(async () => {
      await this.acceptTerms.execute(userId, input.termsVersion, now);
      const company = await this.companies.create({
        userId,
        tradeName: input.tradeName,
        activityStart: input.activityStart,
        createdAt: now,
        ...settings,
      });
      await this.history.import(company.id, input.history);
      return company;
    });
  }
}
