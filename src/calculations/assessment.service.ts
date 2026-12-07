import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { activityStartMonth, monthRange } from '../common/company-months';
import type { Company } from '../generated/prisma/client';
import {
  MonthlyRecordsService,
  type MonthlyRecordResponse,
} from '../monthly-records/monthly-records.service';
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
  record: MonthlyRecordResponse;
  input: AssessmentInput;
  assessment: MonthlyAssessment;
}

/** Feeds the tax engine with the company's settings and history for one month. */
@Injectable()
export class AssessmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly records: MonthlyRecordsService,
  ) {}

  /** `proLaboreCents` replaces the reported pró-labore, e.g. for a payment being recorded. */
  async assess(
    companyId: string,
    month: YearMonth,
    proLaboreCents?: number,
  ): Promise<MonthAssessment> {
    const company = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    const start = activityStartMonth(company);
    const resolved = await this.records.resolve(companyId, monthRange(start, month));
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
