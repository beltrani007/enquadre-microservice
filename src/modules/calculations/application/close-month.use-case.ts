import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../shared/application/unit-of-work';
import { assertMonthInRange } from '../../../shared/domain/months';
import { currentMonth } from '../../../shared/domain/time';
import type { YearMonth } from '../../../tax-engine';
import { AssertMonthOpen } from '../../bookkeeping/application/assert-month-open.use-case';
import { CloseMonthlyRecord } from '../../bookkeeping/application/close-monthly-record.use-case';
import { OpenPatientMonth } from '../../invoices/application/open-patient-month.use-case';
import type { Closing } from '../domain/views';
import { GetClosing } from './get-closing.use-case';

/**
 * Closes the month. Nothing on the checklist is required; a revenue still
 * forecast from the patients is frozen, so later edits cannot change it.
 */
@Injectable()
export class CloseMonth {
  constructor(
    private readonly monthOpen: AssertMonthOpen,
    private readonly openPatientMonth: OpenPatientMonth,
    private readonly closeRecord: CloseMonthlyRecord,
    private readonly closing: GetClosing,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(company: CompanyRef, month: YearMonth): Promise<Closing> {
    const now = this.clock.now();
    const thisMonth = currentMonth(now);
    assertMonthInRange(month, company.activityStartMonth, thisMonth);
    await this.monthOpen.execute(company.id, month);
    // All or nothing: if the screen cannot be calculated, the month stays open.
    return this.uow.run(async () => {
      // The current month is forecast from its active patients: opening it
      // freezes their fees in the checklist, matching the revenue frozen below.
      if (month === thisMonth) await this.openPatientMonth.execute(company.id, month);
      await this.closeRecord.execute(company, month, now);
      return this.closing.execute(company, month);
    });
  }
}
