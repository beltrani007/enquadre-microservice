import { Inject, Injectable } from '@nestjs/common';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { DomainError } from '../../../shared/domain/domain-error';
import { assertMonthInRange } from '../../../shared/domain/months';
import { today } from '../../../shared/domain/time';
import { GetCompany } from '../../company/application/get-company.use-case';
import {
  appliesTo,
  findDeadline,
  lastPlannedMonth,
  withDetails,
  type DeadlineDetail,
} from '../domain/deadline';
import {
  OBLIGATION_STATUS_REPOSITORY,
  type ObligationStatusRepository,
} from './ports/obligation-status.repository';
import { required } from '../../../shared/domain/required';

/** Marks an obligation as done, or undoes the mark (PRD RF-13). */
@Injectable()
export class SetObligationStatus {
  constructor(
    private readonly companies: GetCompany,
    @Inject(OBLIGATION_STATUS_REPOSITORY) private readonly statuses: ObligationStatusRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(
    ref: CompanyRef,
    type: string,
    reference: string,
    done: boolean,
  ): Promise<DeadlineDetail> {
    const now = this.clock.now();
    const day = today(now);
    const company = await this.companies.execute(ref.id);
    const deadline = findDeadline(company, type, reference);
    assertMonthInRange(deadline.dueDate.slice(0, 7), ref.activityStartMonth, lastPlannedMonth(day));
    if (!appliesTo(company, deadline)) throw new DomainError('not_found', 'deadline_not_found');

    if (done) {
      await this.statuses.markDone(company.id, deadline, now);
    } else {
      await this.statuses.unmarkDone(company.id, deadline);
    }
    const marks = done ? [{ type: deadline.type, reference, doneAt: now }] : [];
    return required(withDetails([deadline], marks, day)[0], 'deadline details');
  }
}
