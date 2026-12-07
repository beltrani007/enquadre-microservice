export const MAILER = Symbol('MAILER');

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/**
 * Outgoing e-mail. Messages never mention patients (PRD RNF-04). The real
 * provider (Resend or Brevo) arrives with the deploy phase.
 */
export interface Mailer {
  send(message: MailMessage): Promise<void>;
}
