import type { Mailer, MailMessage } from '../../application/mailer';

/** Test mailer: keeps the messages so tests can read them. */
export class InMemoryMailer implements Mailer {
  readonly sent: MailMessage[] = [];

  send(message: MailMessage): Promise<void> {
    this.sent.push(message);
    return Promise.resolve();
  }

  lastTo(email: string): MailMessage | undefined {
    return this.sent.findLast((message) => message.to === email);
  }
}
