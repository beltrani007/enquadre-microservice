import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../shared/application/clock';
import { AssertMonthOpen } from '../modules/bookkeeping/application/assert-month-open.use-case';
import { CompanyMonths } from '../modules/company/application/company-months';
import { DeadlinesService } from '../deadlines/deadlines.service';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../shared/infrastructure/prisma/prisma.service';
import {
  TAX_ENGINE_VERSION,
  type FactorR,
  type IsoDate,
  type MinimumProLabore,
  type ProLaboreCost,
  type TrailStep,
  type Warning,
  type YearMonth,
} from '../tax-engine';
import { AssessmentService, type MonthAssessment } from './assessment.service';

export interface ProLaboreView {
  month: YearMonth;
  /** The reported pró-labore, else the minimum one. */
  amountCents: number;
  source: 'reported' | 'minimum';
  paidAt: string | null;
  /** Day the pró-labore is due, from the company settings. */
  dueDate: IsoDate;
  minimumProLabore: MinimumProLabore;
  cost: Omit<ProLaboreCost, 'trail'>;
  projectedFactorR: FactorR;
  warnings: Warning[];
  trail: TrailStep[];
}

function toView({ record, assessment }: MonthAssessment, dueDate: IsoDate): ProLaboreView {
  // The cost steps are already part of the assessment trail.
  const cost: Omit<ProLaboreCost, 'trail'> & { trail?: unknown } = { ...assessment.proLaboreCost };
  delete cost.trail;
  return {
    month: assessment.month,
    amountCents: assessment.evaluatedProLabore.amountCents,
    source: assessment.evaluatedProLabore.source,
    paidAt: record.proLaborePaidAt?.toISOString() ?? null,
    dueDate,
    minimumProLabore: assessment.minimumProLabore,
    cost,
    projectedFactorR: assessment.projectedFactorR,
    warnings: assessment.warnings,
    trail: assessment.trail,
  };
}

/** PRD RF-05 and RF-06: the pró-labore screen and its payment. */
@Injectable()
export class ProLaboreService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly months: CompanyMonths,
    private readonly monthOpen: AssertMonthOpen,
    private readonly deadlines: DeadlinesService,
    private readonly assessments: AssessmentService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async get(companyId: string, month: YearMonth): Promise<ProLaboreView> {
    // From the activity start to next month, to plan ahead.
    const company = await this.months.assertInRange(companyId, month, 1);
    const assessed = await this.assessments.assess(companyId, month);
    return toView(assessed, this.deadlines.dueDate(company, 'pro_labore', month));
  }

  /**
   * Records the pró-labore as paid (the minimum one unless an amount is given),
   * marks its deadline as done and audits the calculation, in one transaction.
   */
  async pay(companyId: string, month: YearMonth, amountCents?: number): Promise<ProLaboreView> {
    // Only a month that has started can be paid.
    const company = await this.months.assertInRange(companyId, month, 0);
    await this.monthOpen.execute(companyId, month);
    const amount =
      amountCents ??
      (await this.assessments.assess(companyId, month)).assessment.minimumProLabore.amountCents;
    const { input, assessment } = await this.assessments.assess(companyId, month, amount);
    const now = this.clock.now();
    const dueDate = this.deadlines.dueDate(company, 'pro_labore', month);

    await this.prisma.$transaction([
      this.prisma.monthlyRecord.upsert({
        where: { companyId_month: { companyId, month } },
        create: { companyId, month, proLaboreCents: amount, proLaborePaidAt: now },
        update: { proLaboreCents: amount, proLaborePaidAt: now },
      }),
      this.deadlines.markDone(companyId, { type: 'pro_labore', reference: month, dueDate }, now),
      this.prisma.auditedCalculation.create({
        data: {
          companyId,
          month,
          inputs: input as unknown as Prisma.InputJsonValue,
          taxTableIds: [assessment.tables.simples, assessment.tables.payroll],
          result: assessment as unknown as Prisma.InputJsonValue,
          engineVersion: TAX_ENGINE_VERSION,
        },
      }),
    ]);
    return this.get(companyId, month);
  }
}
