import { Injectable } from '@nestjs/common';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { DomainError } from '../../../shared/domain/domain-error';
import { monthRange } from '../../../shared/domain/months';
import {
  TaxEngineError,
  assessMonth,
  type AssessmentInput,
  type MonthlyAssessment,
  type YearMonth,
} from '../../../tax-engine';
import {
  ResolveMonthlyRecords,
  type ResolvedMonth,
} from '../../bookkeeping/application/resolve-monthly-records.use-case';
import { GetCompany, type Company } from '../../company/application/get-company.use-case';
import { assessmentInput } from '../domain/assessment-input';
import { required } from '../../../shared/domain/required';

export interface MonthAssessment {
  company: Company;
  /** The month's record, with the revenue the calculations used. */
  record: ResolvedMonth;
  input: AssessmentInput;
  assessment: MonthlyAssessment;
}

/** Feeds the tax engine with the company's settings and history for one month. */
@Injectable()
export class AssessMonth {
  constructor(
    private readonly companies: GetCompany,
    private readonly records: ResolveMonthlyRecords,
  ) {}

  /** `proLaboreCents` replaces the reported pró-labore, e.g. for a payment being recorded. */
  async execute(
    ref: CompanyRef,
    month: YearMonth,
    proLaboreCents?: number,
  ): Promise<MonthAssessment> {
    const [company, months] = await Promise.all([
      this.companies.execute(ref.id),
      this.records.execute(ref, monthRange(ref.activityStartMonth, month)),
    ]);
    const input = assessmentInput(
      {
        factorRTarget: company.factorRTarget,
        includeCppInPayroll: company.includeCppInPayroll,
        irrfDependents: company.irrfDependents,
        activityStartMonth: ref.activityStartMonth,
      },
      months,
      proLaboreCents,
    );
    try {
      return {
        company,
        record: required(months.at(-1), 'month record'),
        input,
        assessment: assessMonth(input),
      };
    } catch (error) {
      if (error instanceof TaxEngineError) throw new DomainError('unprocessable', error.code);
      throw error;
    }
  }
}
