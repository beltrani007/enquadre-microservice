import type {
  CompanyReminderKey,
  SentReminderRepository,
} from '../../src/modules/reminders/application/ports/sent-reminder.repository';
import type { Mailer, MailMessage } from '../../src/shared/application/mailer';

const key = (r: CompanyReminderKey) => `${r.companyId}:${r.type}:${r.reference}:${r.moment}`;

export class InMemorySentReminderRepository implements SentReminderRepository {
  readonly sent = new Map<string, Date>();

  claim(reminders: readonly CompanyReminderKey[], at: Date): Promise<CompanyReminderKey[]> {
    const claimed = reminders.filter((r) => !this.sent.has(key(r)));
    for (const r of claimed) this.sent.set(key(r), at);
    return Promise.resolve(claimed.map((r) => ({ ...r })));
  }

  release(reminders: readonly CompanyReminderKey[]): Promise<void> {
    for (const r of reminders) this.sent.delete(key(r));
    return Promise.resolve();
  }
}

/** Mailer that refuses to send to the given addresses, like a provider outage. */
export class FailingMailer implements Mailer {
  readonly sent: MailMessage[] = [];

  constructor(private readonly failFor: readonly string[]) {}

  send(message: MailMessage): Promise<void> {
    if (this.failFor.includes(message.to)) return Promise.reject(new Error('Provider down'));
    this.sent.push(message);
    return Promise.resolve();
  }
}
