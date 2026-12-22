import type { MailMessage } from '../../../shared/application/mailer';
import type { IsoDate } from '../../../tax-engine';
import { deadlineTitle } from '../domain/calendar-feed';
import type { DueReminder, ReminderMoment } from '../domain/due-reminders';
import { required } from '../../../shared/domain/required';

const displayDate = (date: IsoDate) => `${date.slice(8)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;

/**
 * The reminder e-mail (PRD RF-14). Only generic titles: never a patient, an
 * amount or the trade name, since e-mail previews show on locked screens (RNF-04).
 */
export function reminderMessage(
  to: string,
  moment: ReminderMoment,
  reminders: readonly DueReminder[],
  appUrl: string,
): MailMessage {
  const count = reminders.length;
  const when = moment === 'same_day' ? 'hoje' : 'amanhã';
  const verb = count === 1 ? 'prazo vence' : 'prazos vencem';
  const dueDate = required(reminders[0], 'reminder').dueDate;
  return {
    to,
    subject: `PSIEnquadre: ${count} ${verb} ${when}`,
    text: [
      'Olá!',
      '',
      `${count === 1 ? 'Este prazo vence' : 'Estes prazos vencem'} ${when}, ${displayDate(dueDate)}:`,
      '',
      ...reminders.map((r) => `- ${deadlineTitle(r.type, r.reference)}`),
      '',
      'Abra o PSIEnquadre para ver os detalhes e marcar como feito:',
      appUrl,
      '',
      'Você recebe este e-mail porque os lembretes por e-mail estão ligados nos ajustes.',
    ].join('\n'),
  };
}
