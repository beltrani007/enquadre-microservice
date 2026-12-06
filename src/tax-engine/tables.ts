import simplesNacional2018 from './tables/simples-nacional-2018.json';
import payroll2026 from './tables/payroll-2026.json';
import type { Cents } from './money';
import { TaxEngineError } from './errors';
import { compareYearMonths, type YearMonth } from './year-month';

export type Annex = 'III' | 'V';

export interface SimplesBand {
  /** Upper RBT12 limit of the band, inclusive. */
  upToCents: Cents;
  nominalRate: number;
  deductionCents: Cents;
  /** Share of the DAS that is CPP (employer social security), per the LC 123 split. */
  cppShare: number;
}

interface Validity {
  id: string;
  source: string;
  validFrom: YearMonth;
  /** Last month the table applies to, inclusive; null while open-ended. */
  validTo: YearMonth | null;
}

export interface SimplesTable extends Validity {
  /** Legal Fator R threshold for Annex III. Independent from the user's target. */
  factorRThreshold: number;
  annexes: Record<Annex, SimplesBand[]>;
}

export interface IrrfBracket {
  /** Upper limit of the monthly taxable base, inclusive; null for the last bracket. */
  upToCents: Cents | null;
  rate: number;
  deductionCents: Cents;
}

export interface PayrollTable extends Validity {
  minimumWageCents: Cents;
  inss: { rate: number; ceilingCents: Cents };
  irrf: {
    brackets: IrrfBracket[];
    dependentDeductionCents: Cents;
    simplifiedDiscountCents: Cents;
  };
  /** Monthly IRRF reducer (Lei 15.270/2025), based on the gross income. */
  irrfReducer: {
    fullReductionUpToCents: Cents;
    fullReductionMaxCents: Cents;
    partialReductionUpToCents: Cents;
    partialConstantCents: Cents;
    partialFactor: number;
  };
}

function assertSortedLimits(id: string, limits: (Cents | null)[]): void {
  let previous = 0;
  limits.forEach((limit, i) => {
    const isLast = i === limits.length - 1;
    if (limit === null ? !isLast : limit <= previous) {
      throw new TaxEngineError('invalid_settings', `Tax table ${id} has unsorted brackets`);
    }
    previous = limit ?? previous;
  });
}

/** Sanity checks run once at load time, so a typo in a JSON table fails fast. */
export function validateSimplesTable(table: SimplesTable): SimplesTable {
  for (const bands of Object.values(table.annexes)) {
    if (bands.length === 0) throw new TaxEngineError('invalid_settings', `${table.id} is empty`);
    assertSortedLimits(
      table.id,
      bands.map((band) => band.upToCents),
    );
  }
  return table;
}

export function validatePayrollTable(table: PayrollTable): PayrollTable {
  assertSortedLimits(
    table.id,
    table.irrf.brackets.map((bracket) => bracket.upToCents),
  );
  return table;
}

export const SIMPLES_TABLES: readonly SimplesTable[] = [validateSimplesTable(simplesNacional2018)];

export const PAYROLL_TABLES: readonly PayrollTable[] = [validatePayrollTable(payroll2026)];

function isValidIn(table: Validity, month: YearMonth): boolean {
  return (
    compareYearMonths(table.validFrom, month) <= 0 &&
    (table.validTo === null || compareYearMonths(month, table.validTo) <= 0)
  );
}

function select<T extends Validity>(tables: readonly T[], month: YearMonth, kind: string): T {
  const matches = tables.filter((table) => isValidIn(table, month));
  if (matches.length !== 1) {
    throw new TaxEngineError(
      'tax_table_not_found',
      matches.length === 0
        ? `No ${kind} table is valid in ${month}`
        : `More than one ${kind} table is valid in ${month}`,
    );
  }
  return matches[0] as T;
}

/** The Simples Nacional table valid in `month` (each month uses its own table, RNF-02). */
export function selectSimplesTable(
  month: YearMonth,
  tables: readonly SimplesTable[] = SIMPLES_TABLES,
): SimplesTable {
  return select(tables, month, 'Simples Nacional');
}

export function selectPayrollTable(
  month: YearMonth,
  tables: readonly PayrollTable[] = PAYROLL_TABLES,
): PayrollTable {
  return select(tables, month, 'payroll');
}
