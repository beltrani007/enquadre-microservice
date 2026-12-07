import type { AssessmentInput, YearMonth } from '../../../tax-engine';

/** A month as the bookkeeping resolved it. */
export interface MonthFigures {
  month: YearMonth;
  revenueCents: number | null;
  proLaboreCents: number | null;
  otherPayrollCents: number;
  actualDasCents: number | null;
}

/** The company settings the engine needs. */
export interface AssessmentSettings {
  factorRTarget: number;
  includeCppInPayroll: boolean;
  irrfDependents: number;
  activityStartMonth: YearMonth;
}

/**
 * The engine input for the last of `months` (the month assessed), with the
 * others as history. `proLaboreCents` replaces the reported pró-labore, e.g.
 * for a payment being recorded.
 */
export function assessmentInput(
  settings: AssessmentSettings,
  months: readonly MonthFigures[],
  proLaboreCents?: number,
): AssessmentInput {
  const current = months.at(-1);
  if (!current) throw new Error('assessmentInput needs the month assessed');
  return {
    month: current.month,
    // Months without revenue are left out; the engine reports them as missing.
    history: months.slice(0, -1).flatMap((m) =>
      m.revenueCents === null
        ? []
        : [
            {
              month: m.month,
              revenueCents: m.revenueCents,
              proLaboreCents: m.proLaboreCents ?? 0,
              otherPayrollCents: m.otherPayrollCents,
              actualDasCents: m.actualDasCents,
            },
          ],
    ),
    current: {
      revenueCents: current.revenueCents ?? 0,
      proLaboreCents: proLaboreCents ?? current.proLaboreCents,
      otherPayrollCents: current.otherPayrollCents,
    },
    settings: {
      factorRTarget: settings.factorRTarget,
      includeCppInPayroll: settings.includeCppInPayroll,
      dependents: settings.irrfDependents,
      activityStart: settings.activityStartMonth,
    },
  };
}
