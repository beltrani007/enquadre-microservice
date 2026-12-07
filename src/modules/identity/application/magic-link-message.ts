import type { MailMessage } from '../../../shared/application/mailer';

/** The magic link e-mail. The token goes in the URL fragment, which browsers never send to servers. */
export function magicLinkMessage(email: string, appUrl: string, token: string): MailMessage {
  const link = `${appUrl.replace(/\/$/, '')}/auth/callback#token=${token}`;
  return {
    to: email,
    subject: 'Seu link de acesso ao PSIEnquadre',
    text: [
      'Olá!',
      '',
      'Use o link abaixo para entrar no PSIEnquadre. Ele vale por 15 minutos e só funciona uma vez.',
      '',
      link,
      '',
      'Se você não pediu este link, ignore este e-mail.',
    ].join('\n'),
  };
}
