import type {
  MonthlyRecordChanges,
  MonthlyRecordRepository,
} from '../../src/modules/bookkeeping/application/ports/monthly-record.repository';
import {
  emptyRecord,
  type MonthlyRecord,
} from '../../src/modules/bookkeeping/domain/monthly-record';
import type { YearMonth } from '../../src/tax-engine';

export class InMemoryMonthlyRecordRepository implements MonthlyRecordRepository {
  readonly records = new Map<string, MonthlyRecord>();
  /** Runs before each write, to play a concurrent request between a read and a write. */
  beforeWrite?: () => void;

  /** Test setup: stores the record as it is. */
  put(record: MonthlyRecord): void {
    this.records.set(key(record.companyId, record.month), structuredClone(record));
  }

  find(companyId: string, month: YearMonth): Promise<MonthlyRecord | null> {
    const record = this.records.get(key(companyId, month));
    return Promise.resolve(record ? structuredClone(record) : null);
  }

  findMany(companyId: string, months: readonly YearMonth[]): Promise<MonthlyRecord[]> {
    return Promise.resolve(
      [...this.records.values()]
        .filter((r) => r.companyId === companyId && months.includes(r.month))
        .map((r) => structuredClone(r)),
    );
  }

  upsert(companyId: string, month: YearMonth, changes: MonthlyRecordChanges): Promise<void> {
    this.beforeWrite?.();
    const current = this.records.get(key(companyId, month)) ?? emptyRecord(companyId, month);
    this.put({ ...current, ...structuredClone(changes) });
    return Promise.resolve();
  }

  addMany(records: readonly MonthlyRecord[]): Promise<void> {
    for (const record of records) {
      const k = key(record.companyId, record.month);
      if (this.records.has(k)) throw new Error(`Duplicate monthly record ${k}`);
      this.records.set(k, structuredClone(record));
    }
    return Promise.resolve();
  }
}

const key = (companyId: string, month: YearMonth) => `${companyId}:${month}`;
