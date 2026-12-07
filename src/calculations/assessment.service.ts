import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { monthRange } from '../shared/domain/months';
import type { Company } from '../generated/prisma/client';
import { ResolveMonthlyRecords } from '../modules/bookkeeping/application/resolve-monthly-records.use-case';
import type { ResolvedMonth } from '../modules/bookkeeping/domain/monthly-record';
import { PrismaService } from '../shared/infrastructure/prisma/prisma.service';
import {
  TaxEngineError,
  assessMonth,
  type AssessmentInput,
  type MonthlyAssessment,
  type YearMonth,
} from '../tax-engine';

export interface MonthAssessment {
  company: Company;
  /** The month's record, with the revenue the calculations used. */
  record: ResolvedMonth;
  input: AssessmentInput;
  assessment: MonthlyAssessment;
}

/** Feeds the tax engine with the company's settings and history for one month. */
@Injectable()
export class AssessmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly records: ResolveMonthlyRecords,
  ) {}

  /** `proLaboreCents` replaces the reported pró-labore, e.g. for a payment being recorded. */
  async assess(
    companyId: string,
    month: YearMonth,
    proLaboreCents?: number,
  ): Promise<MonthAssessment> {
    const company = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    const start: YearMonth = company.activityStart.toISOString().slice(0, 7);
    const resolved = await this.records.execute(
      { id: companyId, activityStartMonth: start },
      monthRange(start, month),
    );
    const record = resolved.at(-1)!;

    const input: AssessmentInput = {
      month,
      // Months without revenue are left out; the engine reports them as missing.
      history: resolved.slice(0, -1).flatMap((r) =>
        r.revenueCents === null
          ? []
          : [
              {
                month: r.month,
                revenueCents: r.revenueCents,
                proLaboreCents: r.proLaboreCents ?? 0,
                otherPayrollCents: r.otherPayrollCents,
                actualDasCents: r.actualDasCents,
              },
            ],
      ),
      current: {
        revenueCents: record.revenueCents ?? 0,
        proLaboreCents: proLaboreCents ?? record.proLaboreCents,
        otherPayrollCents: record.otherPayrollCents,
      },
      settings: {
        factorRTarget: company.factorRTarget.toNumber(),
        includeCppInPayroll: company.includeCppInPayroll,
        dependents: company.irrfDependents,
        activityStart: start,
      },
    };
    try {
      return { company, record, input, assessment: assessMonth(input) };
    } catch (error) {
      if (error instanceof TaxEngineError) {
        throw new UnprocessableEntityException({ statusCode: 422, code: error.code });
      }
      throw error;
    }
  }
}
