import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../common/clock';
import { activityStartMonth, assertMonthInRange, assertMonthOpen } from '../common/company-months';
import { currentMonth } from '../common/time';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  TAX_ENGINE_VERSION,
  addMonths,
  generateDeadlines,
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

function proLaboreDueDate(company: MonthAssessment['company'], month: YearMonth): IsoDate {
  const deadline = generateDeadlines(month, {
    proLaboreDay: company.proLaboreDay,
    invoiceMode: company.invoiceMode,
    invoiceDay: company.invoiceDay,
  }).find((d) => d.type === 'pro_labore');
  return deadline!.dueDate;
}

function toView({ company, record, assessment }: MonthAssessment): ProLaboreView {
  // The cost steps are already part of the assessment trail.
  const cost: Omit<ProLaboreCost, 'trail'> & { trail?: unknown } = { ...assessment.proLaboreCost };
  delete cost.trail;
  return {
    month: assessment.month,
    amountCents: assessment.evaluatedProLabore.amountCents,
    source: assessment.evaluatedProLabore.source,
    paidAt: record.proLaborePaidAt,
    dueDate: proLaboreDueDate(company, assessment.month),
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
    private readonly assessments: AssessmentService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async get(companyId: string, month: YearMonth): Promise<ProLaboreView> {
    await this.assertMonth(companyId, month, 1);
    return toView(await this.assessments.assess(companyId, month));
  }

  /**
   * Records the pró-labore as paid (the minimum one unless an amount is given),
   * marks its deadline as done and audits the calculation, in one transaction.
   */
  async pay(companyId: string, month: YearMonth, amountCents?: number): Promise<ProLaboreView> {
    await this.assertMonth(companyId, month, 0);
    await assertMonthOpen(this.prisma, companyId, month);
    const amount =
      amountCents ??
      (await this.assessments.assess(companyId, month)).assessment.minimumProLabore.amountCents;
    const { company, input, assessment } = await this.assessments.assess(companyId, month, amount);
    const now = this.clock.now();
    const dueDate = proLaboreDueDate(company, month);

    await this.prisma.$transaction([
      this.prisma.monthlyRecord.upsert({
        where: { companyId_month: { companyId, month } },
        create: { companyId, month, proLaboreCents: amount, proLaborePaidAt: now },
        update: { proLaboreCents: amount, proLaborePaidAt: now },
      }),
      this.prisma.obligationStatus.upsert({
        where: { companyId_type_reference: { companyId, type: 'pro_labore', reference: month } },
        create: {
          companyId,
          type: 'pro_labore',
          reference: month,
          dueDate: new Date(`${dueDate}T00:00:00Z`),
          doneAt: now,
        },
        update: { doneAt: now },
      }),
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

  /** From the activity start to `ahead` months after the current one. */
  private async assertMonth(companyId: string, month: YearMonth, ahead: number): Promise<void> {
    const company = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    const last = addMonths(currentMonth(this.clock.now()), ahead);
    assertMonthInRange(month, activityStartMonth(company), last);
  }
}
