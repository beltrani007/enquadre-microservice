import type { YearMonth } from '../../../../tax-engine';
import type { MonthlyRecord } from '../../domain/monthly-record';

export const MONTHLY_RECORD_REPOSITORY = Symbol('MONTHLY_RECORD_REPOSITORY');

export interface MonthlyRecordRepository {
  find(companyId: string, month: YearMonth): Promise<MonthlyRecord | null>;
  /** The records that exist among `months`, in no particular order. */
  findMany(companyId: string, months: readonly YearMonth[]): Promise<MonthlyRecord[]>;
  /** Creates or replaces the record of the month. */
  save(record: MonthlyRecord): Promise<void>;
  /** Creates new records; fails if one already exists. */
  addMany(records: readonly MonthlyRecord[]): Promise<void>;
}
