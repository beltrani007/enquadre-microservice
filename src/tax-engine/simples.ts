import { Dec, roundToCents, type Cents } from './money';
import { TaxEngineError } from './errors';
import type { Annex, SimplesBand, SimplesTable } from './tables';

export interface EffectiveRate {
  annex: Annex;
  bandIndex: number;
  band: SimplesBand;
  /** RBT12 used to pick the band and in the formula (proportionalized when needed). */
  bandRevenueCents: Cents;
  /** Exact effective rate as a decimal string, e.g. "0.06". */
  effectiveRate: string;
}

export function findBand(
  table: SimplesTable,
  annex: Annex,
  rbt12Cents: Cents,
): { band: SimplesBand; index: number } {
  const bands = table.annexes[annex];
  const index = bands.findIndex((band) => rbt12Cents <= band.upToCents);
  if (index === -1) {
    throw new TaxEngineError(
      'revenue_above_simples_limit',
      `RBT12 of ${rbt12Cents} cents is above the Simples Nacional limit`,
    );
  }
  return { band: bands[index] as SimplesBand, index };
}

/**
 * RF-04: effective rate = (RBT12 × nominal − deduction) ÷ RBT12, with the band
 * picked by RBT12. When RBT12 is zero, the first band's nominal rate applies.
 */
export function computeEffectiveRate(
  table: SimplesTable,
  annex: Annex,
  bandRevenueCents: Cents,
): EffectiveRate {
  const { band, index } = findBand(table, annex, bandRevenueCents);
  const rate =
    bandRevenueCents === 0
      ? new Dec(band.nominalRate)
      : new Dec(bandRevenueCents)
          .mul(band.nominalRate)
          .minus(band.deductionCents)
          .div(bandRevenueCents);
  return {
    annex,
    bandIndex: index,
    band,
    bandRevenueCents,
    effectiveRate: rate.toString(),
  };
}

export function computeDas(revenueCents: Cents, rate: EffectiveRate): Cents {
  return roundToCents(new Dec(revenueCents).mul(rate.effectiveRate));
}
