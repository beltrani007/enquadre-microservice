import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import type { CompanyRef } from '../../../shared/application/company-ref';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../shared/application/unit-of-work';
import { assertMonthInRange } from '../../../shared/domain/months';
import { currentMonth } from '../../../shared/domain/time';
import type { YearMonth } from '../../../tax-engine';
import { AssertMonthOpen } from '../../bookkeeping/application/assert-month-open.use-case';
import { MarkProLaborePaid } from '../../bookkeeping/application/mark-pro-labore-paid.use-case';
import { GetDueDate } from '../../deadlines/application/get-due-date.use-case';
import { MarkObligationDone } from '../../deadlines/application/mark-obligation-done.use-case';
import { auditEntry } from '../domain/audit';
import type { ProLaboreView } from '../domain/views';
import { AssessMonth } from './assess-month.use-case';
import { GetProLabore } from './get-pro-labore.use-case';
import { AUDIT_LOG, type AuditLog } from './ports/audit-log';

/**
 * PRD RF-06: records the pró-labore as paid (the minimum one unless an amount
 * is given), marks its deadline as done and audits the calculation, all or nothing.
 */
@Injectable()
export class PayProLabore {
  constructor(
    private readonly assess: AssessMonth,
    private readonly monthOpen: AssertMonthOpen,
    private readonly markPaid: MarkProLaborePaid,
    private readonly markDone: MarkObligationDone,
    private readonly dueDate: GetDueDate,
    @Inject(AUDIT_LOG) private readonly audit: AuditLog,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    private readonly view: GetProLabore,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(
    company: CompanyRef,
    month: YearMonth,
    amountCents?: number,
  ): Promise<ProLaboreView> {
    const now = this.clock.now();
    // Only a month that has started can be paid.
    assertMonthInRange(month, company.activityStartMonth, currentMonth(now));
    await this.monthOpen.execute(company.id, month);
    const amount =
      amountCents ??
      (await this.assess.execute(company, month)).assessment.minimumProLabore.amountCents;
    const {
      company: settings,
      input,
      assessment,
    } = await this.assess.execute(company, month, amount);
    const dueDate = this.dueDate.execute(settings, 'pro_labore', month);

    await this.uow.run(async () => {
      await this.markPaid.execute(company.id, month, amount, now);
      await this.markDone.execute(
        company.id,
        { type: 'pro_labore', reference: month, dueDate },
        now,
      );
      await this.audit.record(auditEntry(company.id, input, assessment));
    });
    return this.view.execute(company, month);
  }
}
