import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { assertMonthInRange } from '../../../shared/domain/months';
import { currentMonth } from '../../../shared/domain/time';
import { addMonths, type YearMonth } from '../../../tax-engine';
import { GetDueDate } from '../../deadlines/application/get-due-date.use-case';
import { costWithoutTrail, type ProLaboreView } from '../domain/views';
import { AssessMonth } from './assess-month.use-case';

/** PRD RF-05: the pró-labore of a month, its cost and its effect on the Fator R. */
@Injectable()
export class GetProLabore {
  constructor(
    private readonly assess: AssessMonth,
    private readonly dueDate: GetDueDate,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(company: CompanyRef, month: YearMonth): Promise<ProLaboreView> {
    // From the activity start to next month, to plan ahead.
    const last = addMonths(currentMonth(this.clock.now()), 1);
    assertMonthInRange(month, company.activityStartMonth, last);
    const { company: settings, record, assessment } = await this.assess.execute(company, month);
    return {
      month: assessment.month,
      amountCents: assessment.evaluatedProLabore.amountCents,
      source: assessment.evaluatedProLabore.source,
      paidAt: record.proLaborePaidAt,
      dueDate: this.dueDate.execute(settings, 'pro_labore', month),
      minimumProLabore: assessment.minimumProLabore,
      cost: costWithoutTrail(assessment.proLaboreCost),
      projectedFactorR: assessment.projectedFactorR,
      warnings: assessment.warnings,
      trail: assessment.trail,
    };
  }
}
