import type {
  ObligationDone,
  ObligationRef,
  ObligationStatusRepository,
} from '../../src/modules/deadlines/application/ports/obligation-status.repository';
import type { IsoDate } from '../../src/tax-engine';

export class InMemoryObligationStatusRepository implements ObligationStatusRepository {
  readonly statuses = new Map<string, ObligationDone & { companyId: string; dueDate: IsoDate }>();

  findDone(companyId: string, refs: readonly ObligationRef[]): Promise<ObligationDone[]> {
    const wanted = new Set(refs.map((r) => key(companyId, r)));
    return Promise.resolve(
      [...this.statuses.entries()]
        .filter(([k]) => wanted.has(k))
        .map(([, s]) => ({ type: s.type, reference: s.reference, doneAt: new Date(s.doneAt) })),
    );
  }

  findDoneOfCompanies(
    companyIds: readonly string[],
    refs: readonly ObligationRef[],
  ): Promise<(ObligationDone & { companyId: string })[]> {
    const wanted = new Set(companyIds.flatMap((id) => refs.map((r) => key(id, r))));
    return Promise.resolve(
      [...this.statuses.entries()]
        .filter(([k]) => wanted.has(k))
        .map(([, s]) => ({
          companyId: s.companyId,
          type: s.type,
          reference: s.reference,
          doneAt: new Date(s.doneAt),
        })),
    );
  }

  markDone(
    companyId: string,
    obligation: ObligationRef & { dueDate: IsoDate },
    doneAt: Date,
  ): Promise<void> {
    this.statuses.set(key(companyId, obligation), { companyId, ...obligation, doneAt });
    return Promise.resolve();
  }

  unmarkDone(companyId: string, obligation: ObligationRef): Promise<void> {
    this.statuses.delete(key(companyId, obligation));
    return Promise.resolve();
  }
}

const key = (companyId: string, ref: ObligationRef) => `${companyId}:${ref.type}:${ref.reference}`;
