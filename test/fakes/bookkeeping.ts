import type { MonthlyRecordRepository } from '../../src/modules/bookkeeping/application/ports/monthly-record.repository';
import type { MonthlyRecord } from '../../src/modules/bookkeeping/domain/monthly-record';
import type { YearMonth } from '../../src/tax-engine';

export class InMemoryMonthlyRecordRepository implements MonthlyRecordRepository {
  readonly records = new Map<string, MonthlyRecord>();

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

  save(record: MonthlyRecord): Promise<void> {
    this.records.set(key(record.companyId, record.month), structuredClone(record));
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
