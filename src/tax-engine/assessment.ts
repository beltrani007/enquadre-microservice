import { Dec, assertCents, ceilToMultiple, roundToCents, sumCents, type Cents } from './money';
import { TaxEngineError } from './errors';
import { Ledger, type FactorR, type MonthlyRecord } from './ledger';
import { computeProLaboreCost, type ProLaboreCost } from './payroll';
import { computeDas, type EffectiveRate } from './simples';
import {
  selectPayrollTable,
  selectSimplesTable,
  type Annex,
  type PayrollTable,
  type SimplesTable,
} from './tables';
import type { TrailStep } from './trail';
import { addMonths, compareYearMonths, monthsBefore, type YearMonth } from './year-month';

export const MIN_FACTOR_R_TARGET = 0.28;
export const MAX_FACTOR_R_TARGET = 0.3;
/** RF-05: the minimum pró-labore is rounded up to a multiple of R$ 10. */
export const PRO_LABORE_ROUNDING_CENTS = 1000;
/** RF-08: a month is "high revenue" when it is more than 30% above the average. */
export const HIGH_REVENUE_FACTOR = 1.3;

export interface CompanySettings {
  /** Fator R target t used for the minimum pró-labore (0.28 to 0.30). */
  factorRTarget: number;
  /** Whether the CPP paid in the month counts as payroll in the Fator R (RF-03). */
  includeCppInPayroll: boolean;
  /** IRRF dependents of the partner. */
  dependents: number;
  /** First month of activity; months before it are not history. */
  activityStart?: YearMonth;
}

export interface CurrentMonthInput {
  /** Revenue of M: the reported one or the forecast from patients (RF-02). */
  revenueCents: Cents;
  /** Pró-labore already reported for M, if any. */
  proLaboreCents?: Cents | null;
  otherPayrollCents?: Cents;
}

export interface AssessmentInput {
  month: YearMonth;
  /** Records of the months before M. Months after M are ignored. */
  history: readonly Omit<MonthlyRecord, 'reportedAnnex'>[] | readonly MonthlyRecord[];
  current: CurrentMonthInput;
  settings: CompanySettings;
  tables?: { simples?: readonly SimplesTable[]; payroll?: readonly PayrollTable[] };
}

export type WarningCode =
  | 'incomplete_history'
  | 'annex_v_recovery'
  | 'pro_labore_below_minimum'
  | 'projected_factor_r_below_target'
  | 'projected_annex_v'
  | 'high_revenue_month';

export interface Warning {
  code: WarningCode;
  values: Record<string, string | number | string[]>;
}

export interface DasEstimate {
  annex: Annex;
  dasCents: Cents;
  effectiveRate: string;
  nominalRate: number;
  bandIndex: number;
  bandRevenueCents: Cents;
}

export interface MinimumProLabore {
  amountCents: Cents;
  /** Unrounded amount from the formula; may be zero or negative. */
  rawCents: Cents;
  floorApplied: boolean;
  target: number;
}

export interface MonthlyAssessment {
  month: YearMonth;
  tables: { simples: string; payroll: string };
  factorR: FactorR;
  das: { current: DasEstimate; annexIII: DasEstimate; annexV: DasEstimate; savingCents: Cents };
  minimumProLabore: MinimumProLabore;
  /** Pró-labore evaluated below: the reported one, else the minimum. */
  evaluatedProLabore: { amountCents: Cents; source: 'reported' | 'minimum' };
  /** Fator R of M+1 if the evaluated pró-labore is paid in M. */
  projectedFactorR: FactorR;
  proLaboreCost: ProLaboreCost;
  warnings: Warning[];
  trail: TrailStep[];
}

function validateSettings(settings: CompanySettings): void {
  const { factorRTarget } = settings;
  if (
    !Number.isFinite(factorRTarget) ||
    factorRTarget < MIN_FACTOR_R_TARGET ||
    factorRTarget > MAX_FACTOR_R_TARGET
  ) {
    throw new TaxEngineError(
      'invalid_settings',
      `factorRTarget must be between ${MIN_FACTOR_R_TARGET} and ${MAX_FACTOR_R_TARGET}`,
    );
  }
}

function toDasEstimate(revenueCents: Cents, rate: EffectiveRate): DasEstimate {
  return {
    annex: rate.annex,
    dasCents: computeDas(revenueCents, rate),
    effectiveRate: rate.effectiveRate,
    nominalRate: rate.band.nominalRate,
    bandIndex: rate.bandIndex,
    bandRevenueCents: rate.bandRevenueCents,
  };
}

function buildLedger(input: AssessmentInput, proLaboreCents: Cents): Ledger {
  const history = input.history.filter((r) => compareYearMonths(r.month, input.month) < 0);
  const current: MonthlyRecord = {
    month: input.month,
    revenueCents: input.current.revenueCents,
    proLaboreCents,
    otherPayrollCents: input.current.otherPayrollCents ?? 0,
  };
  return new Ledger([...history, current], {
    includeCppInPayroll: input.settings.includeCppInPayroll,
    activityStart: input.settings.activityStart,
    simplesTables: input.tables?.simples,
  });
}

/**
 * RF-05: smallest pró-labore paid in M that keeps the Fator R of M+1 at the target:
 * t × ΣR(M−11..M) − ΣF(M−11..M−1) − OF(M) − CPP(M), rounded up to R$ 10 and
 * never below the minimum wage.
 */
function computeMinimumProLabore(
  ledger: Ledger,
  month: YearMonth,
  target: number,
  payroll: PayrollTable,
): { minimum: MinimumProLabore; step: TrailStep } {
  const window = [...monthsBefore(month, 11), month];
  const revenueCents = sumCents(window.map((m) => ledger.revenue(m)));
  const previousPayrollCents = sumCents(monthsBefore(month, 11).map((m) => ledger.payroll(m)));
  const otherPayrollCents = ledger.record(month)?.otherPayrollCents ?? 0;
  const cppCents = ledger.cppPaidIn(month);

  const raw = new Dec(revenueCents)
    .mul(target)
    .minus(previousPayrollCents)
    .minus(otherPayrollCents)
    .minus(cppCents);
  const rounded = raw.lte(0) ? 0 : ceilToMultiple(raw, PRO_LABORE_ROUNDING_CENTS);
  const floorApplied = rounded < payroll.minimumWageCents;
  const amountCents = floorApplied ? payroll.minimumWageCents : rounded;
  const rawCents = roundToCents(raw);

  return {
    minimum: { amountCents, rawCents, floorApplied, target },
    step: {
      key: 'minimum_pro_labore',
      values: {
        target,
        revenue12Cents: revenueCents,
        previousPayroll11Cents: previousPayrollCents,
        otherPayrollCents,
        cppCents,
        rawCents,
        roundingCents: PRO_LABORE_ROUNDING_CENTS,
        minimumWageCents: payroll.minimumWageCents,
      },
      result: amountCents,
    },
  };
}

function factorRStep(key: string, factorR: FactorR): TrailStep {
  return {
    key,
    values: {
      rbt12Cents: factorR.rbt12Cents,
      fs12Cents: factorR.fs12Cents,
      cppCents: factorR.cppCents,
      usedOwnMonth: factorR.usedOwnMonth,
    },
    result: factorR.ratio,
  };
}

function computeWarnings(
  input: AssessmentInput,
  ledger: Ledger,
  factorR: FactorR,
  projected: FactorR,
  minimum: MinimumProLabore,
  threshold: number,
): Warning[] {
  const warnings: Warning[] = [];
  const { month, current, settings } = input;
  const reported = current.proLaboreCents ?? null;

  if (factorR.activeMonths < 12 || factorR.missingMonths.length > 0) {
    warnings.push({
      code: 'incomplete_history',
      values: { activeMonths: factorR.activeMonths, missingMonths: factorR.missingMonths },
    });
  }
  if (factorR.annex === 'V') {
    warnings.push({
      code: 'annex_v_recovery',
      values: { factorR: factorR.ratio, minimumProLaboreCents: minimum.amountCents },
    });
  }
  if (reported !== null) {
    if (reported < minimum.amountCents) {
      warnings.push({
        code: 'pro_labore_below_minimum',
        values: { reportedCents: reported, minimumProLaboreCents: minimum.amountCents },
      });
    }
    const ratio = new Dec(projected.ratio);
    if (ratio.lt(threshold)) {
      warnings.push({ code: 'projected_annex_v', values: { projectedFactorR: projected.ratio } });
    } else if (ratio.lt(settings.factorRTarget)) {
      warnings.push({
        code: 'projected_factor_r_below_target',
        values: { projectedFactorR: projected.ratio, target: settings.factorRTarget },
      });
    }
  }

  const activeWindow = monthsBefore(month, 12).filter((m) => ledger.isActive(m));
  if (activeWindow.length > 0) {
    const average = new Dec(sumCents(activeWindow.map((m) => ledger.revenue(m)))).div(
      activeWindow.length,
    );
    if (average.gt(0) && average.mul(HIGH_REVENUE_FACTOR).lt(current.revenueCents)) {
      warnings.push({
        code: 'high_revenue_month',
        values: {
          revenueCents: current.revenueCents,
          averageRevenueCents: roundToCents(average),
          extraProLaboreCents: roundToCents(
            new Dec(current.revenueCents).minus(average).mul(settings.factorRTarget),
          ),
        },
      });
    }
  }
  return warnings;
}

/**
 * Everything the dashboard needs for month M: Fator R and annex of M, DAS in
 * both annexes, the minimum pró-labore for M, the Fator R of M+1 it leads to,
 * the cost of the pró-labore and the RF-08 warnings, with the calculation trail.
 */
export function assessMonth(input: AssessmentInput): MonthlyAssessment {
  validateSettings(input.settings);
  const { month, current, settings } = input;
  assertCents(current.revenueCents, 'current.revenueCents');
  if (current.revenueCents < 0) throw new TaxEngineError('invalid_amount', 'Negative revenue');
  if (current.proLaboreCents != null) assertCents(current.proLaboreCents, 'proLaboreCents');

  const simples = selectSimplesTable(month, input.tables?.simples);
  const payroll = selectPayrollTable(month, input.tables?.payroll);

  const reported = current.proLaboreCents ?? null;
  const draft = buildLedger(input, reported ?? 0);
  const { minimum, step: minimumStep } = computeMinimumProLabore(
    draft,
    month,
    settings.factorRTarget,
    payroll,
  );

  const evaluatedCents = reported ?? minimum.amountCents;
  const ledger = reported === null ? buildLedger(input, evaluatedCents) : draft;
  const factorR = ledger.factorR(month);
  const projected = ledger.factorR(addMonths(month, 1));

  const annexIII = toDasEstimate(current.revenueCents, ledger.effectiveRate(month, 'III'));
  const annexV = toDasEstimate(current.revenueCents, ledger.effectiveRate(month, 'V'));
  const currentDas = factorR.annex === 'III' ? annexIII : annexV;
  const cost = computeProLaboreCost(payroll, evaluatedCents, settings.dependents);

  return {
    month,
    tables: { simples: simples.id, payroll: payroll.id },
    factorR,
    das: {
      current: currentDas,
      annexIII,
      annexV,
      savingCents: annexV.dasCents - annexIII.dasCents,
    },
    minimumProLabore: minimum,
    evaluatedProLabore: {
      amountCents: evaluatedCents,
      source: reported === null ? 'minimum' : 'reported',
    },
    projectedFactorR: projected,
    proLaboreCost: cost,
    warnings: computeWarnings(input, ledger, factorR, projected, minimum, simples.factorRThreshold),
    trail: [
      factorRStep('factor_r', factorR),
      {
        key: 'annex',
        values: { factorR: factorR.ratio, threshold: simples.factorRThreshold },
        result: factorR.annex,
      },
      {
        key: 'das',
        values: {
          revenueCents: current.revenueCents,
          bandRevenueCents: currentDas.bandRevenueCents,
          nominalRate: currentDas.nominalRate,
          effectiveRate: currentDas.effectiveRate,
        },
        result: currentDas.dasCents,
      },
      {
        key: 'saving',
        values: { annexVCents: annexV.dasCents, annexIIICents: annexIII.dasCents },
        result: annexV.dasCents - annexIII.dasCents,
      },
      minimumStep,
      factorRStep('projected_factor_r', projected),
      ...cost.trail,
    ],
  };
}
