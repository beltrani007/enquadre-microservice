import type { MonthLock } from '../../src/modules/invoices/application/ports/month-lock';
import type {
  PatientMonthChanges,
  PatientMonthRepository,
} from '../../src/modules/invoices/application/ports/patient-month.repository';
import type { PatientMonth } from '../../src/modules/invoices/domain/patient-month';
import type { YearMonth } from '../../src/tax-engine';
import type { InMemoryPatientRepository } from './patients';

/** Patient months scoped by company through the patients they belong to, as in Postgres. */
export class InMemoryPatientMonthRepository implements PatientMonthRepository {
  readonly rows = new Map<string, PatientMonth>();
  /** Runs before each update, to play a concurrent request between a read and a write. */
  beforeWrite?: () => void;

  constructor(private readonly patients: InMemoryPatientRepository) {}

  listByMonths(companyId: string, months: readonly YearMonth[]): Promise<PatientMonth[]> {
    return Promise.resolve(
      [...this.rows.values()]
        .filter((r) => months.includes(r.month) && this.ownedBy(companyId, r.patientId))
        .map((r) => structuredClone(r)),
    );
  }

  find(companyId: string, patientId: string, month: YearMonth): Promise<PatientMonth | null> {
    const row = this.rows.get(key(patientId, month));
    return Promise.resolve(row && this.ownedBy(companyId, patientId) ? structuredClone(row) : null);
  }

  addMany(rows: readonly PatientMonth[]): Promise<void> {
    for (const row of rows) {
      const k = key(row.patientId, row.month);
      if (!this.rows.has(k)) this.rows.set(k, structuredClone(row));
    }
    return Promise.resolve();
  }

  update(patientId: string, month: YearMonth, changes: PatientMonthChanges): Promise<PatientMonth> {
    this.beforeWrite?.();
    const k = key(patientId, month);
    const row = this.rows.get(k);
    if (!row) throw new Error(`No patient month ${k}`);
    const updated = { ...row, ...structuredClone(changes) };
    this.rows.set(k, updated);
    return Promise.resolve(structuredClone(updated));
  }

  private ownedBy(companyId: string, patientId: string): boolean {
    return this.patients.patients.get(patientId)?.companyId === companyId;
  }
}

const key = (patientId: string, month: YearMonth) => `${patientId}:${month}`;

export class FakeMonthLock implements MonthLock {
  readonly closed = new Set<string>();

  close(companyId: string, month: YearMonth): void {
    this.closed.add(`${companyId}:${month}`);
  }

  isClosed(companyId: string, month: YearMonth): Promise<boolean> {
    return Promise.resolve(this.closed.has(`${companyId}:${month}`));
  }
}
