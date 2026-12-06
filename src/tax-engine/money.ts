import Decimal from 'decimal.js';
import { TaxEngineError } from './errors';

/** Monetary amount in integer cents (BRL). Never a float of reais. */
export type Cents = number;

/** Decimal configured for money: plenty of precision and half-up rounding. */
export const Dec = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type Dec = InstanceType<typeof Dec>;

export function assertCents(value: number, name: string): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new TaxEngineError('invalid_amount', `${name} must be an integer amount of cents`);
  }
  return value;
}

/** Rounds to the nearest cent, half up (the usual rule on Brazilian tax forms). */
export function roundToCents(value: Decimal.Value): Cents {
  return new Dec(value).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

/** Rounds up to the next multiple of `step` cents (e.g. 1000 for multiples of R$ 10). */
export function ceilToMultiple(value: Decimal.Value, step: Cents): Cents {
  return new Dec(value).div(step).toDecimalPlaces(0, Decimal.ROUND_CEIL).mul(step).toNumber();
}

export function sumCents(values: readonly Cents[]): Cents {
  return values.reduce((total, value) => total + value, 0);
}
