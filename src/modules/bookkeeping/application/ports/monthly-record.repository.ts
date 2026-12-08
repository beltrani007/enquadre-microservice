import type { YearMonth } from '../../../../tax-engine';
import type { MonthlyRecord } from '../../domain/monthly-record';

/** Fields of a month to change; the others stay as stored. */
export type MonthlyRecordChanges = Partial<Omit<MonthlyRecord, 'companyId' | 'month'>>;

export const MONTHLY_RECORD_REPOSITORY = Symbol('MONTHLY_RECORD_REPOSITORY');

export interface MonthlyRecordRepository {
  find(companyId: string, month: YearMonth): Promise<MonthlyRecord | null>;
  /** The records that exist among `months`, in no particular order. */
  findMany(companyId: string, months: readonly YearMonth[]): Promise<MonthlyRecord[]>;
  /**
   * Changes only the given fields, creating the month empty when it has no
   * record yet, so a concurrent change to another field is kept.
   */
  upsert(companyId: string, month: YearMonth, changes: MonthlyRecordChanges): Promise<void>;
  /** Creates new records; fails if one already exists. */
  addMany(records: readonly MonthlyRecord[]): Promise<void>;
}
