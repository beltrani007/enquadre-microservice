import {
  TAX_ENGINE_VERSION,
  type Annex,
  type AssessmentInput,
  type MonthlyAssessment,
  type YearMonth,
} from '../../../tax-engine';

/** What went into the engine, field by field (PRD RNF-02). */
export interface AuditInputs {
  month: YearMonth;
  history: {
    month: YearMonth;
    revenueCents: number;
    proLaboreCents: number;
    otherPayrollCents: number;
    actualDasCents: number | null;
    reportedAnnex: Annex | null;
  }[];
  current: { revenueCents: number; proLaboreCents: number | null; otherPayrollCents: number };
  settings: {
    factorRTarget: number;
    includeCppInPayroll: boolean;
    dependents: number;
    activityStart: YearMonth | null;
  };
}

/** What came out of the engine. */
export type AuditResult = Pick<
  MonthlyAssessment,
  | 'month'
  | 'tables'
  | 'factorR'
  | 'das'
  | 'minimumProLabore'
  | 'evaluatedProLabore'
  | 'projectedFactorR'
  | 'proLaboreCost'
  | 'warnings'
  | 'trail'
>;

/** One audited calculation: enough to explain a payment years later. */
export interface AuditEntry {
  companyId: string;
  month: YearMonth;
  inputs: AuditInputs;
  result: AuditResult;
  taxTableIds: string[];
  engineVersion: string;
}

export function auditEntry(
  companyId: string,
  input: AssessmentInput,
  assessment: MonthlyAssessment,
): AuditEntry {
  return {
    companyId,
    month: input.month,
    inputs: {
      month: input.month,
      history: input.history.map((m) => ({
        month: m.month,
        revenueCents: m.revenueCents,
        proLaboreCents: m.proLaboreCents,
        otherPayrollCents: m.otherPayrollCents,
        actualDasCents: m.actualDasCents ?? null,
        reportedAnnex: ('reportedAnnex' in m ? m.reportedAnnex : null) ?? null,
      })),
      current: {
        revenueCents: input.current.revenueCents,
        proLaboreCents: input.current.proLaboreCents ?? null,
        otherPayrollCents: input.current.otherPayrollCents ?? 0,
      },
      settings: {
        factorRTarget: input.settings.factorRTarget,
        includeCppInPayroll: input.settings.includeCppInPayroll,
        dependents: input.settings.dependents,
        activityStart: input.settings.activityStart ?? null,
      },
    },
    result: {
      month: assessment.month,
      tables: assessment.tables,
      factorR: assessment.factorR,
      das: assessment.das,
      minimumProLabore: assessment.minimumProLabore,
      evaluatedProLabore: assessment.evaluatedProLabore,
      projectedFactorR: assessment.projectedFactorR,
      proLaboreCost: assessment.proLaboreCost,
      warnings: assessment.warnings,
      trail: assessment.trail,
    },
    taxTableIds: [assessment.tables.simples, assessment.tables.payroll],
    engineVersion: TAX_ENGINE_VERSION,
  };
}
