import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import Decimal from 'decimal.js';
import { assessMonth } from './assessment';
import { computeProLaboreCost } from './payroll';
import { selectPayrollTable } from './tables';
import { monthsBefore } from './year-month';

const cents = (max: number) => fc.integer({ min: 0, max });

const monthArb = fc.record({
  revenueCents: cents(3_000_000),
  proLaboreCents: cents(1_500_000),
  otherPayrollCents: cents(200_000),
});

describe('tax engine properties', () => {
  it('paying the minimum pró-labore brings the projected Fator R to the target', () => {
    fc.assert(
      fc.property(
        fc.array(monthArb, { minLength: 12, maxLength: 12 }),
        cents(3_000_000),
        fc.constantFrom(0.28, 0.29, 0.3),
        fc.boolean(),
        (months, revenueCents, factorRTarget, includeCppInPayroll) => {
          const history = monthsBefore('2026-09', 12).map((month, i) => ({
            month,
            ...months[i]!,
          }));
          const result = assessMonth({
            month: '2026-09',
            history,
            current: { revenueCents },
            settings: { factorRTarget, includeCppInPayroll, dependents: 0 },
          });
          if (result.projectedFactorR.rbt12Cents > 0) {
            expect(new Decimal(result.projectedFactorR.ratio).gte(factorRTarget)).toBe(true);
          }
          expect(
            result.minimumProLabore.amountCents % 1000 === 0 ||
              result.minimumProLabore.floorApplied,
          ).toBe(true);
        },
      ),
    );
  });

  it('IRRF is never negative and net pay never exceeds gross', () => {
    const table = selectPayrollTable('2026-06');
    fc.assert(
      fc.property(cents(10_000_000), fc.integer({ min: 0, max: 6 }), (gross, dependents) => {
        const cost = computeProLaboreCost(table, gross, dependents);
        expect(cost.irrfCents).toBeGreaterThanOrEqual(0);
        expect(cost.reducerCents).toBeGreaterThanOrEqual(0);
        expect(cost.netCents).toBeLessThanOrEqual(gross);
        expect(cost.inssCents).toBeLessThanOrEqual(93_231);
      }),
    );
  });
});
