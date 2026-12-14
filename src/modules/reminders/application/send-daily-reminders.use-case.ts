import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { MAILER, type Mailer } from '../../../shared/application/mailer';
import { today as todayIn } from '../../../shared/domain/time';
import { addDays, type IsoDate } from '../../../tax-engine';
import { ListCompaniesWithEmailReminders } from '../../company/application/list-companies-with-email-reminders.use-case';
import type { Company } from '../../company/application/get-company.use-case';
import { ListDeadlinesOfCompanies } from '../../deadlines/application/list-deadlines-of-companies.use-case';
import { GetUserEmails } from '../../identity/application/get-user-emails.use-case';
import { byMoment, dueReminders, type DueReminder } from '../domain/due-reminders';
import {
  SENT_REMINDER_REPOSITORY,
  type CompanyReminderKey,
  type SentReminderRepository,
} from './ports/sent-reminder.repository';
import { reminderMessage } from './reminder-message';
import { REMINDERS_CONFIG, type RemindersConfig } from './reminders-config';

export interface DailyRemindersResult {
  /** E-mails sent. */
  sent: number;
  /** E-mails the provider refused; their reminders are retried on the next run. */
  failed: number;
}

/** Companies per page: each page costs one query per step, whatever its size. */
const PAGE = 500;

const keyOf = (companyId: string, r: DueReminder): CompanyReminderKey => ({
  companyId,
  type: r.type,
  reference: r.reference,
  moment: r.moment,
});

const sameKey = (a: CompanyReminderKey, b: CompanyReminderKey) =>
  a.companyId === b.companyId &&
  a.type === b.type &&
  a.reference === b.reference &&
  a.moment === b.moment;

/**
 * The daily job (PRD RF-14): for each company with e-mail on, one e-mail per
 * moment with the deadlines not done that are due tomorrow or today. Reminders
 * are recorded before the e-mail goes out, so a second run sends nothing; a
 * failed e-mail gives its reminders back for the next run.
 */
@Injectable()
export class SendDailyReminders {
  constructor(
    private readonly companies: ListCompaniesWithEmailReminders,
    private readonly emails: GetUserEmails,
    private readonly deadlines: ListDeadlinesOfCompanies,
    @Inject(SENT_REMINDER_REPOSITORY) private readonly sentReminders: SentReminderRepository,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(REMINDERS_CONFIG) private readonly config: Pick<RemindersConfig, 'appUrl'>,
  ) {}

  async execute(): Promise<DailyRemindersResult> {
    const now = this.clock.now();
    const companies = await this.companies.execute();
    const result: DailyRemindersResult = { sent: 0, failed: 0 };
    for (let i = 0; i < companies.length; i += PAGE) {
      const page = await this.remind(companies.slice(i, i + PAGE), now);
      result.sent += page.sent;
      result.failed += page.failed;
    }
    return result;
  }

  private async remind(companies: Company[], now: Date): Promise<DailyRemindersResult> {
    const result: DailyRemindersResult = { sent: 0, failed: 0 };
    const today: IsoDate = todayIn(now);
    const tomorrow = addDays(today, 1);
    const months = [...new Set([today.slice(0, 7), tomorrow.slice(0, 7)])];

    const lists = await this.deadlines.execute(companies, months, today);
    const due = companies
      .map((company) => ({
        company,
        reminders: dueReminders(lists.get(company.id) ?? [], today, tomorrow),
      }))
      .filter((d) => d.reminders.length > 0);
    if (due.length === 0) return result;

    const claimed = await this.sentReminders.claim(
      due.flatMap((d) => d.reminders.map((r) => keyOf(d.company.id, r))),
      now,
    );
    const emails = await this.emails.execute(due.map((d) => d.company.userId));

    for (const { company, reminders } of due) {
      const to = emails.get(company.userId);
      const mine = reminders.filter((r) => claimed.some((c) => sameKey(c, keyOf(company.id, r))));
      for (const [moment, group] of byMoment(mine)) {
        const keys = group.map((r) => keyOf(company.id, r));
        try {
          if (!to) throw new Error('The user has no e-mail address');
          await this.mailer.send(reminderMessage(to, moment, group, this.config.appUrl));
          result.sent += 1;
        } catch {
          await this.sentReminders.release(keys);
          result.failed += 1;
        }
      }
    }
    return result;
  }
}
