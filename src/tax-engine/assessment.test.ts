import { describe, expect, it } from 'vitest';
import { assessMonth, type AssessmentInput, type CompanySettings } from './assessment';
import type { MonthlyRecord } from './ledger';
import { monthsBefore, type YearMonth } from './year-month';

const R = (reais: number) => Math.round(reais * 100);

const noCpp: CompanySettings = { factorRTarget: 0.28, includeCppInPayroll: false, dependents: 0 };

function history(
  month: YearMonth,
  count: number,
  record: Omit<MonthlyRecord, 'month'>,
): MonthlyRecord[] {
  return monthsBefore(month, count).map((m) => ({ month: m, ...record }));
}

function input(overrides: Partial<AssessmentInput> & Pick<AssessmentInput, 'history'>) {
  return {
    month: '2026-06',
    current: { revenueCents: R(10_000) },
    settings: noCpp,
    ...overrides,
  } satisfies AssessmentInput;
}

const twelveMonths = (proLabore: number) =>
  history('2026-06', 12, {
    revenueCents: R(10_000),
    proLaboreCents: R(proLabore),
    otherPayrollCents: 0,
  });

describe('PRD calculation cases', () => {
  it('CT-01: exactly at the threshold', () => {
    const result = assessMonth(input({ history: twelveMonths(2_800) }));

    expect(result.factorR.ratio).toBe('0.28');
    expect(result.factorR.annex).toBe('III');
    expect(result.das.current.dasCents).toBe(R(600));
    expect(result.das.annexV.dasCents).toBe(R(1_550));
    expect(result.das.savingCents).toBe(R(950));
    expect(result.minimumProLabore.amountCents).toBe(R(2_800));
  });

  it('CT-02: high revenue month', () => {
    const result = assessMonth(
      input({ history: twelveMonths(2_800), current: { revenueCents: R(16_000) } }),
    );

    // 0.28 × 126,000 − 30,800 = 4,480
    expect(result.minimumProLabore.amountCents).toBe(R(4_480));
    expect(result.warnings.map((w) => w.code)).toContain('high_revenue_month');
  });

  it('CT-03: already in Annex V (PRD typo: 24% should read 20%)', () => {
    const result = assessMonth(input({ history: twelveMonths(2_000) }));

    // The PRD says 24.0%, but 24,000 ÷ 120,000 is 20%; the minimum below matches the PRD.
    expect(result.factorR.ratio).toBe('0.2');
    expect(result.factorR.annex).toBe('V');
    expect(result.das.current.dasCents).toBe(R(1_550));
    // 33,600 − 22,000 = 11,600
    expect(result.minimumProLabore.amountCents).toBe(R(11_600));
    expect(result.warnings).toContainEqual({
      code: 'annex_v_recovery',
      values: { factorR: '0.2', minimumProLaboreCents: R(11_600) },
    });
  });

  it('CT-04: minimum wage floor', () => {
    const result = assessMonth(input({ history: twelveMonths(3_500) }));

    expect(result.minimumProLabore.rawCents).toBeLessThan(0);
    expect(result.minimumProLabore.amountCents).toBe(R(1_621));
    expect(result.minimumProLabore.floorApplied).toBe(true);
  });

  describe('CT-05: CPP decides the annex', () => {
    // The CPP paid in the first window month comes from the DAS of the month
    // before it, so the history starts one month earlier (13 records).
    const cppHistory = history('2026-06', 13, {
      revenueCents: R(10_000),
      proLaboreCents: R(2_600),
      otherPayrollCents: 0,
      reportedAnnex: 'III',
    });

    it('with CPP: 600 × 43.40% = 260.40 a month, FS12 = 34,324.80, 28.6%, Annex III', () => {
      const result = assessMonth(
        input({ history: cppHistory, settings: { ...noCpp, includeCppInPayroll: true } }),
      );

      expect(result.factorR.cppCents).toBe(12 * R(260.4));
      expect(result.factorR.fs12Cents).toBe(R(34_324.8));
      expect(Number(result.factorR.ratio)).toBeCloseTo(0.286, 3);
      expect(result.factorR.annex).toBe('III');
    });

    it('without CPP: 26.0%, Annex V', () => {
      const result = assessMonth(input({ history: cppHistory }));

      expect(result.factorR.ratio).toBe('0.26');
      expect(result.factorR.annex).toBe('V');
    });
  });

  it('CT-06: first month of activity', () => {
    const result = assessMonth(
      input({
        history: [],
        current: { revenueCents: R(8_000), proLaboreCents: R(2_500) },
        settings: { ...noCpp, activityStart: '2026-06' },
      }),
    );

    expect(result.factorR.usedOwnMonth).toBe(true);
    expect(result.factorR.ratio).toBe('0.3125');
    expect(result.factorR.annex).toBe('III');
    expect(result.das.current.effectiveRate).toBe('0.06');
    expect(result.das.current.dasCents).toBe(R(480));
  });
});

describe('assessMonth', () => {
  it('reproduces the December 2026 screen numbers', () => {
    const monthly = [
      [9_200, 2_700],
      [9_800, 2_600],
      [10_400, 2_800],
      [10_000, 2_800],
      [9_600, 2_700],
      [10_200, 2_800],
      [10_000, 2_800],
      [9_400, 2_700],
      [10_600, 3_000],
      [10_200, 2_900],
      [10_600, 3_000],
    ] as const;
    // Only months that feed the window M−11..M matter for the minimum.
    const records = monthsBefore('2026-12', 11).map((month, i) => ({
      month,
      revenueCents: R(monthly[i]![0]),
      proLaboreCents: R(monthly[i]![1]),
      otherPayrollCents: 0,
    }));
    const result = assessMonth({
      month: '2026-12',
      history: records,
      current: { revenueCents: R(11_200) },
      settings: noCpp,
    });

    // 0.28 × 121,200 − 30,800 = 3,136 → 3,140
    expect(result.minimumProLabore.amountCents).toBe(R(3_140));
    expect(result.das.annexIII.dasCents).toBe(R(672));
    expect(result.das.savingCents).toBe(R(1_064));
    expect(result.proLaboreCost.netCents).toBe(R(2_794.6));
  });

  it('uses the reported pró-labore and warns when it is below the minimum', () => {
    const result = assessMonth(
      input({
        history: twelveMonths(2_800),
        current: { revenueCents: R(10_000), proLaboreCents: R(2_700) },
      }),
    );

    expect(result.evaluatedProLabore).toEqual({ amountCents: R(2_700), source: 'reported' });
    expect(result.warnings.map((w) => w.code)).toEqual([
      'pro_labore_below_minimum',
      'projected_annex_v',
    ]);
  });

  it('warns when the projected Fator R is between 28% and the target', () => {
    const result = assessMonth(
      input({
        history: twelveMonths(2_800),
        current: { revenueCents: R(10_000), proLaboreCents: R(2_800) },
        settings: { ...noCpp, factorRTarget: 0.29 },
      }),
    );

    expect(result.warnings.map((w) => w.code)).toEqual([
      'pro_labore_below_minimum',
      'projected_factor_r_below_target',
    ]);
  });

  it('warns about incomplete history and proportionalizes the band', () => {
    const result = assessMonth(
      input({
        history: history('2026-06', 6, {
          revenueCents: R(20_000),
          proLaboreCents: R(5_600),
          otherPayrollCents: 0,
        }).filter((r) => r.month !== '2026-03'),
        settings: { ...noCpp, activityStart: '2025-12' },
      }),
    );

    expect(result.warnings[0]).toEqual({
      code: 'incomplete_history',
      values: { activeMonths: 6, missingMonths: ['2026-03'] },
    });
    // 100,000 in 6 active months → 200,000 a year → second band of Annex III.
    expect(result.das.annexIII.bandRevenueCents).toBe(R(200_000));
    expect(result.das.annexIII.bandIndex).toBe(1);
  });

  it('rejects a target outside 28% to 30%', () => {
    expect(() =>
      assessMonth(
        input({ history: twelveMonths(2_800), settings: { ...noCpp, factorRTarget: 0.2 } }),
      ),
    ).toThrow(/factorRTarget/);
  });

  it('fails when no table is valid in the month', () => {
    expect(() => assessMonth(input({ month: '2030-01', history: [] }))).toThrow(
      expect.objectContaining({ code: 'tax_table_not_found' }),
    );
  });
});
