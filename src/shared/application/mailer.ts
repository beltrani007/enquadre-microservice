export const MAILER = Symbol('MAILER');

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/**
 * Outgoing e-mail. Messages never mention patients (PRD RNF-04). Resend in
 * production, the console in development, memory in tests.
 */
export interface Mailer {
  send(message: MailMessage): Promise<void>;
}
