import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { assertMonthInRange } from '../../../shared/domain/months';
import { currentMonth } from '../../../shared/domain/time';
import { addMonths, type YearMonth } from '../../../tax-engine';
import type { Checklist } from '../domain/checklist';
import { GetInvoiceChecklist } from './get-invoice-checklist.use-case';
import { OpenPatientMonth } from './open-patient-month.use-case';

/**
 * The checklist screen. Visiting it starts the month: the patients' fees are
 * frozen from then on, so it opens the month before reading it.
 */
@Injectable()
export class ViewInvoiceChecklist {
  constructor(
    private readonly open: OpenPatientMonth,
    private readonly checklist: GetInvoiceChecklist,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(company: CompanyRef, month: YearMonth): Promise<Checklist> {
    // From the activity start to next month, to plan ahead.
    const last = addMonths(currentMonth(this.clock.now()), 1);
    assertMonthInRange(month, company.activityStartMonth, last);
    await this.open.execute(company.id, month);
    return this.checklist.execute(company.id, month);
  }
}
