import type { Mailer, MailMessage } from '../../application/mailer';
import { maskEmail } from '../../domain/mask-email';

/**
 * Development mailer: prints the message, magic links included, to stdout.
 * The address is masked, like everywhere else in the logs.
 */
export class ConsoleMailer implements Mailer {
  send(message: MailMessage): Promise<void> {
    process.stdout.write(
      `\n[mail] to: ${maskEmail(message.to)}\n[mail] subject: ${message.subject}\n${message.text}\n\n`,
    );
    return Promise.resolve();
  }
}
