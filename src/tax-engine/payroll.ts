import { Dec, assertCents, roundToCents, type Cents } from './money';
import { TaxEngineError } from './errors';
import type { IrrfBracket, PayrollTable } from './tables';
import type { TrailStep } from './trail';

export interface ProLaboreCost {
  grossCents: Cents;
  inssCents: Cents;
  inssCapped: boolean;
  deductionKind: 'simplified' | 'legal';
  deductionCents: Cents;
  irrfBaseCents: Cents;
  irrfBracketRate: number;
  taxBeforeReducerCents: Cents;
  reducerCents: Cents;
  irrfCents: Cents;
  netCents: Cents;
  /** DARF due on day 20: INSS withheld + IRRF. */
  darfCents: Cents;
  trail: TrailStep[];
}

function findBracket(brackets: readonly IrrfBracket[], baseCents: Cents): IrrfBracket {
  const bracket = brackets.find((b) => b.upToCents === null || baseCents <= b.upToCents);
  if (!bracket) throw new TaxEngineError('invalid_settings', 'IRRF table has no open bracket');
  return bracket;
}

/** Lei 15.270/2025 reducer, computed on the gross income; never makes the tax negative. */
function computeReducer(table: PayrollTable, grossCents: Cents, taxCents: Cents): Cents {
  const r = table.irrfReducer;
  let reduction: Cents;
  if (grossCents <= r.fullReductionUpToCents) {
    reduction = r.fullReductionMaxCents;
  } else if (grossCents <= r.partialReductionUpToCents) {
    reduction = Math.max(
      0,
      roundToCents(new Dec(r.partialConstantCents).minus(new Dec(grossCents).mul(r.partialFactor))),
    );
  } else {
    reduction = 0;
  }
  return Math.min(reduction, taxCents);
}

/** RF-06: INSS, IRRF with the 2026 reducer, net pay and DARF for a gross pró-labore. */
export function computeProLaboreCost(
  table: PayrollTable,
  grossCents: Cents,
  dependents = 0,
): ProLaboreCost {
  assertCents(grossCents, 'grossCents');
  if (grossCents < 0) throw new TaxEngineError('invalid_amount', 'grossCents is negative');
  if (!Number.isInteger(dependents) || dependents < 0) {
    throw new TaxEngineError('invalid_settings', 'dependents must be a non-negative integer');
  }

  const inssCapped = grossCents > table.inss.ceilingCents;
  const inssCents = roundToCents(
    new Dec(Math.min(grossCents, table.inss.ceilingCents)).mul(table.inss.rate),
  );

  const legalDeduction = inssCents + dependents * table.irrf.dependentDeductionCents;
  const simplified = table.irrf.simplifiedDiscountCents;
  const deductionKind = simplified > legalDeduction ? 'simplified' : 'legal';
  const deductionCents = Math.max(simplified, legalDeduction);
  const irrfBaseCents = Math.max(0, grossCents - deductionCents);

  const bracket = findBracket(table.irrf.brackets, irrfBaseCents);
  const taxBeforeReducerCents = Math.max(
    0,
    roundToCents(new Dec(irrfBaseCents).mul(bracket.rate).minus(bracket.deductionCents)),
  );
  const reducerCents = computeReducer(table, grossCents, taxBeforeReducerCents);
  const irrfCents = taxBeforeReducerCents - reducerCents;
  const netCents = grossCents - inssCents - irrfCents;

  return {
    grossCents,
    inssCents,
    inssCapped,
    deductionKind,
    deductionCents,
    irrfBaseCents,
    irrfBracketRate: bracket.rate,
    taxBeforeReducerCents,
    reducerCents,
    irrfCents,
    netCents,
    darfCents: inssCents + irrfCents,
    trail: [
      {
        key: 'inss',
        values: {
          grossCents,
          rate: table.inss.rate,
          ceilingCents: table.inss.ceilingCents,
          capped: inssCapped,
        },
        result: inssCents,
      },
      {
        key: 'irrf_base',
        values: {
          grossCents,
          legalDeductionCents: legalDeduction,
          dependents,
          simplifiedDiscountCents: simplified,
          deductionKind,
        },
        result: irrfBaseCents,
      },
      {
        key: 'irrf_tax',
        values: {
          irrfBaseCents,
          rate: bracket.rate,
          bracketDeductionCents: bracket.deductionCents,
        },
        result: taxBeforeReducerCents,
      },
      {
        key: 'irrf_reducer',
        values: { grossCents, taxBeforeReducerCents },
        result: reducerCents,
      },
      { key: 'irrf', values: { taxBeforeReducerCents, reducerCents }, result: irrfCents },
      { key: 'net', values: { grossCents, inssCents, irrfCents }, result: netCents },
      { key: 'darf', values: { inssCents, irrfCents }, result: inssCents + irrfCents },
    ],
  };
}
