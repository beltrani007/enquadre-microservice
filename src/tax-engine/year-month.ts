import { TaxEngineError } from './errors';

/** A calendar month as `YYYY-MM`, the unit of every monthly tax computation. */
export type YearMonth = string;

const YEAR_MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function parseYearMonth(value: YearMonth): { year: number; month: number } {
  const match = YEAR_MONTH.exec(value);
  if (!match) {
    throw new TaxEngineError('invalid_year_month', `Expected YYYY-MM, got "${value}"`);
  }
  return { year: Number(match[1]), month: Number(match[2]) };
}

function toIndex(value: YearMonth): number {
  const { year, month } = parseYearMonth(value);
  return year * 12 + (month - 1);
}

function fromIndex(index: number): YearMonth {
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function addMonths(value: YearMonth, months: number): YearMonth {
  return fromIndex(toIndex(value) + months);
}

export function compareYearMonths(a: YearMonth, b: YearMonth): number {
  return toIndex(a) - toIndex(b);
}

/** The `count` months immediately before `value`, oldest first. */
export function monthsBefore(value: YearMonth, count: number): YearMonth[] {
  const end = toIndex(value);
  return Array.from({ length: count }, (_, i) => fromIndex(end - count + i));
}
