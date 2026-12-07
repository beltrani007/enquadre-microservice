import { Inject, Injectable } from '@nestjs/common';
import type { IsoDate } from '../../../tax-engine';
import {
  OBLIGATION_STATUS_REPOSITORY,
  type ObligationRef,
  type ObligationStatusRepository,
} from './ports/obligation-status.repository';

/** Marks an obligation as done (PRD RF-13); joins the caller's unit of work. */
@Injectable()
export class MarkObligationDone {
  constructor(
    @Inject(OBLIGATION_STATUS_REPOSITORY) private readonly statuses: ObligationStatusRepository,
  ) {}

  execute(
    companyId: string,
    obligation: ObligationRef & { dueDate: IsoDate },
    doneAt: Date,
  ): Promise<void> {
    return this.statuses.markDone(companyId, obligation, doneAt);
  }
}
