import { Dec, roundToCents, sumCents, type Cents } from './money';
import { computeDas, computeEffectiveRate, type EffectiveRate } from './simples';
import { selectSimplesTable, type Annex, type SimplesTable } from './tables';
import { addMonths, compareYearMonths, monthsBefore, type YearMonth } from './year-month';
import { assertCents } from './money';
import { TaxEngineError } from './errors';

/** What the user reported for one month (RF-01). */
export interface MonthlyRecord {
  month: YearMonth;
  revenueCents: Cents;
  proLaboreCents: Cents;
  otherPayrollCents: Cents;
  /** Actual DAS of this competence, from the PGDAS-D statement; replaces the estimate. */
  actualDasCents?: Cents | null;
  /** Annex the PGDAS-D statement used for this competence; replaces the computed one. */
  reportedAnnex?: Annex | null;
}

export interface FactorR {
  month: YearMonth;
  /** Exact ratio as a decimal string. */
  ratio: string;
  annex: Annex;
  rbt12Cents: Cents;
  fs12Cents: Cents;
  /** Of which, CPP paid in the window (zero when the CPP option is off). */
  cppCents: Cents;
  /** True when there was no revenue in the window and the month itself was used (RF-03). */
  usedOwnMonth: boolean;
  /** Window months on or after the activity start. */
  activeMonths: number;
  /** Active window months with no record; they count as zero (RF-01). */
  missingMonths: YearMonth[];
}

export interface LedgerOptions {
  includeCppInPayroll: boolean;
  /** First month of activity; defaults to the earliest record. */
  activityStart?: YearMonth;
  simplesTables?: readonly SimplesTable[];
}

/**
 * Monthly history with the derived values each month needs: Fator R, annex,
 * DAS and the CPP paid in it. CPP paid in month k is the CPP share of the DAS
 * of competence k−1, so the values are computed recursively and memoized.
 */
export class Ledger {
  private readonly records = new Map<YearMonth, MonthlyRecord>();
  private readonly activityStart: YearMonth;
  private readonly factorRMemo = new Map<YearMonth, FactorR>();
  private readonly dasMemo = new Map<YearMonth, { dasCents: Cents; rate: EffectiveRate }>();

  constructor(
    records: readonly MonthlyRecord[],
    private readonly options: LedgerOptions,
  ) {
    for (const record of records) {
      for (const key of ['revenueCents', 'proLaboreCents', 'otherPayrollCents'] as const) {
        assertCents(record[key], `${record.month}.${key}`);
        if (record[key] < 0) {
          throw new TaxEngineError('invalid_amount', `${record.month}.${key} is negative`);
        }
      }
      if (record.actualDasCents != null) assertCents(record.actualDasCents, 'actualDasCents');
      if (this.records.has(record.month)) {
        throw new TaxEngineError('invalid_year_month', `Duplicate record for ${record.month}`);
      }
      this.records.set(record.month, record);
    }
    const earliest = [...this.records.keys()].sort(compareYearMonths)[0];
    const start = options.activityStart ?? earliest;
    if (start === undefined) {
      throw new TaxEngineError('invalid_year_month', 'The ledger needs at least one month');
    }
    this.activityStart = start;
  }

  record(month: YearMonth): MonthlyRecord | undefined {
    return this.records.get(month);
  }

  isActive(month: YearMonth): boolean {
    return compareYearMonths(month, this.activityStart) >= 0;
  }

  revenue(month: YearMonth): Cents {
    return this.records.get(month)?.revenueCents ?? 0;
  }

  /** Pró-labore + other payroll + CPP paid in the month. */
  payroll(month: YearMonth): Cents {
    const record = this.records.get(month);
    if (!record) return 0;
    return record.proLaboreCents + record.otherPayrollCents + this.cppPaidIn(month);
  }

  /** CPP paid in `month`: CPP share of the DAS of the previous competence (RF-03). */
  cppPaidIn(month: YearMonth): Cents {
    if (!this.options.includeCppInPayroll) return 0;
    const previous = addMonths(month, -1);
    if (!this.records.has(previous)) return 0;
    const { dasCents, rate } = this.das(previous);
    return roundToCents(new Dec(dasCents).mul(rate.band.cppShare));
  }

  /** Annex of a competence: the reported one, else the one its Fator R gives. */
  annex(month: YearMonth): Annex {
    return this.records.get(month)?.reportedAnnex ?? this.factorR(month).annex;
  }

  /** RBT12 for band selection: proportionalized with fewer than 12 active months (RF-04). */
  bandRevenue(month: YearMonth): Cents {
    const window = monthsBefore(month, 12).filter((m) => this.isActive(m));
    if (window.length === 0) return 0;
    const total = sumCents(window.map((m) => this.revenue(m)));
    if (window.length === 12) return total;
    return roundToCents(new Dec(total).div(window.length).mul(12));
  }

  effectiveRate(month: YearMonth, annex: Annex = this.annex(month)): EffectiveRate {
    const table = selectSimplesTable(month, this.options.simplesTables);
    return computeEffectiveRate(table, annex, this.bandRevenue(month));
  }

  /** DAS of a competence: actual when reported, else estimated (RF-04). */
  das(month: YearMonth): { dasCents: Cents; rate: EffectiveRate } {
    const cached = this.dasMemo.get(month);
    if (cached) return cached;
    const rate = this.effectiveRate(month);
    const actual = this.records.get(month)?.actualDasCents;
    const result = { dasCents: actual ?? computeDas(this.revenue(month), rate), rate };
    this.dasMemo.set(month, result);
    return result;
  }

  /**
   * RF-03: Fator R of `month` = FS12 ÷ RBT12 over the 12 previous months.
   * With no revenue in the window, the month's own payroll and revenue are
   * used; with payroll but no revenue at all, the ratio is the legal threshold.
   */
  factorR(month: YearMonth): FactorR {
    const cached = this.factorRMemo.get(month);
    if (cached) return cached;

    const threshold = selectSimplesTable(month, this.options.simplesTables).factorRThreshold;
    const window = monthsBefore(month, 12);
    const active = window.filter((m) => this.isActive(m));
    let rbt12Cents = sumCents(window.map((m) => this.revenue(m)));
    let fs12Cents = sumCents(window.map((m) => this.payroll(m)));
    let cppCents = sumCents(window.map((m) => (this.records.has(m) ? this.cppPaidIn(m) : 0)));
    const usedOwnMonth = rbt12Cents === 0;
    if (usedOwnMonth) {
      rbt12Cents = this.revenue(month);
      fs12Cents = this.payroll(month);
      cppCents = this.records.has(month) ? this.cppPaidIn(month) : 0;
    }

    let ratio: InstanceType<typeof Dec>;
    if (rbt12Cents > 0) ratio = new Dec(fs12Cents).div(rbt12Cents);
    else ratio = new Dec(fs12Cents > 0 ? threshold : 0);

    const result: FactorR = {
      month,
      ratio: ratio.toString(),
      annex: ratio.gte(threshold) ? 'III' : 'V',
      rbt12Cents,
      fs12Cents,
      cppCents,
      usedOwnMonth,
      activeMonths: active.length,
      missingMonths: active.filter((m) => !this.records.has(m)),
    };
    this.factorRMemo.set(month, result);
    return result;
  }
}
