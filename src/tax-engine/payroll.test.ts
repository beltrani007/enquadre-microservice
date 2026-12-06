import { describe, expect, it } from 'vitest';
import { computeProLaboreCost } from './payroll';
import { selectPayrollTable } from './tables';

const table = selectPayrollTable('2026-12');
const R = (reais: number) => Math.round(reais * 100);

describe('computeProLaboreCost', () => {
  it('CT-07: the reducer zeroes the IRRF', () => {
    const cost = computeProLaboreCost(table, R(4_200));

    expect(cost.inssCents).toBe(R(462));
    expect(cost.deductionKind).toBe('simplified');
    expect(cost.irrfBaseCents).toBe(R(3_592.8));
    expect(cost.taxBeforeReducerCents).toBe(R(144.76));
    expect(cost.reducerCents).toBe(R(144.76));
    expect(cost.irrfCents).toBe(0);
    expect(cost.netCents).toBe(R(3_738));
  });

  it('CT-08: partial reducer', () => {
    const cost = computeProLaboreCost(table, R(6_000));

    expect(cost.inssCents).toBe(R(660));
    expect(cost.irrfBaseCents).toBe(R(5_340));
    expect(cost.taxBeforeReducerCents).toBe(R(559.77));
    expect(cost.reducerCents).toBe(R(179.75));
    expect(cost.irrfCents).toBe(R(380.02));
    expect(cost.netCents).toBe(R(4_959.98));
  });

  it('CT-09: above the INSS ceiling', () => {
    const cost = computeProLaboreCost(table, R(9_000));

    expect(cost.inssCents).toBe(R(932.31));
    expect(cost.inssCapped).toBe(true);
    expect(cost.irrfBaseCents).toBe(R(8_067.69));
    expect(cost.reducerCents).toBe(0);
    expect(cost.irrfCents).toBe(R(1_309.88));
    expect(cost.netCents).toBe(R(6_757.81));
    expect(cost.darfCents).toBe(R(932.31 + 1_309.88));
  });

  it('applies the full reducer up to R$ 5,000.00 and the partial one above it', () => {
    expect(computeProLaboreCost(table, R(5_000)).irrfCents).toBe(0);
    // The partial formula is built to meet the full one at R$ 5,000: still zero here.
    expect(computeProLaboreCost(table, R(5_000.01)).irrfCents).toBe(0);
    const cost = computeProLaboreCost(table, R(5_100));
    expect(cost.taxBeforeReducerCents).toBe(R(335.39));
    expect(cost.reducerCents).toBe(R(299.58));
    expect(cost.irrfCents).toBe(R(35.81));
  });

  it('stops reducing at R$ 7,350.00', () => {
    const atLimit = computeProLaboreCost(table, R(7_350));
    expect(atLimit.reducerCents).toBe(0);
    expect(computeProLaboreCost(table, R(7_350.01)).reducerCents).toBe(0);
  });

  it('uses the legal deduction when dependents make it larger', () => {
    const cost = computeProLaboreCost(table, R(4_200), 2);

    expect(cost.deductionKind).toBe('legal');
    expect(cost.deductionCents).toBe(R(462 + 2 * 189.59));
  });

  it('pays the minimum wage with no IRRF', () => {
    const cost = computeProLaboreCost(table, R(1_621));
    expect(cost.inssCents).toBe(R(178.31));
    expect(cost.irrfCents).toBe(0);
  });

  it('rejects amounts that are not integer cents', () => {
    expect(() => computeProLaboreCost(table, 10.5)).toThrow(/integer/);
  });
});
