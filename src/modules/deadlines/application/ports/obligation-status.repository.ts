import type { DeadlineType, IsoDate } from '../../../../tax-engine';
import type { ObligationDone } from '../../domain/deadline';

export type { ObligationDone };

export const OBLIGATION_STATUS_REPOSITORY = Symbol('OBLIGATION_STATUS_REPOSITORY');

export interface ObligationRef {
  type: DeadlineType;
  reference: string;
}

/** Obligations the user marked as done. */
export interface ObligationStatusRepository {
  /** The ones among `refs` that are done. */
  findDone(companyId: string, refs: readonly ObligationRef[]): Promise<ObligationDone[]>;
  /** The ones among `refs` that are done, for each of the companies. */
  findDoneOfCompanies(
    companyIds: readonly string[],
    refs: readonly ObligationRef[],
  ): Promise<(ObligationDone & { companyId: string })[]>;
  /** Marks it done at `doneAt`, replacing an earlier mark. */
  markDone(
    companyId: string,
    obligation: ObligationRef & { dueDate: IsoDate },
    doneAt: Date,
  ): Promise<void>;
  /** Removes the mark, if there is one. */
  unmarkDone(companyId: string, obligation: ObligationRef): Promise<void>;
}
