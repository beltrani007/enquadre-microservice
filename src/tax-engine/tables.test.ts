import { describe, expect, it } from 'vitest';
import {
  selectPayrollTable,
  selectSimplesTable,
  validatePayrollTable,
  type PayrollTable,
  type SimplesTable,
} from './tables';
import { computeEffectiveRate, findBand } from './simples';

describe('tax tables', () => {
  it('selects tables by validity', () => {
    expect(selectSimplesTable('2026-01').id).toBe('simples-nacional-2018');
    expect(selectPayrollTable('2026-12').id).toBe('payroll-2026');
    expect(() => selectPayrollTable('2025-12')).toThrow(/No payroll table/);
  });

  it('rejects overlapping tables', () => {
    const table = selectSimplesTable('2026-01');
    const copies: SimplesTable[] = [table, { ...table, id: 'copy' }];
    expect(() => selectSimplesTable('2026-01', copies)).toThrow(/More than one/);
  });

  it('rejects unsorted IRRF brackets', () => {
    const table = selectPayrollTable('2026-01');
    const broken: PayrollTable = {
      ...table,
      irrf: { ...table.irrf, brackets: [...table.irrf.brackets].reverse() },
    };
    expect(() => validatePayrollTable(broken)).toThrow(/unsorted/);
  });

  it('includes the band limit in the band', () => {
    const table = selectSimplesTable('2026-01');
    expect(findBand(table, 'III', 18_000_000).index).toBe(0);
    expect(findBand(table, 'III', 18_000_001).index).toBe(1);
    expect(() => findBand(table, 'III', 480_000_001)).toThrow(/above the Simples/);
  });

  it('computes the effective rate of the second band', () => {
    const table = selectSimplesTable('2026-01');
    // (240,000 × 11.2% − 9,360) ÷ 240,000 = 7.3%
    expect(computeEffectiveRate(table, 'III', 24_000_000).effectiveRate).toBe('0.073');
    expect(computeEffectiveRate(table, 'V', 0).effectiveRate).toBe('0.155');
  });
});
