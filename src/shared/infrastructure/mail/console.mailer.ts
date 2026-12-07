import type { Mailer, MailMessage } from '../../application/mailer';

/** Development mailer: prints the message, magic links included, to stdout. */
export class ConsoleMailer implements Mailer {
  send(message: MailMessage): Promise<void> {
    process.stdout.write(
      `\n[mail] to: ${message.to}\n[mail] subject: ${message.subject}\n${message.text}\n\n`,
    );
    return Promise.resolve();
  }
}
