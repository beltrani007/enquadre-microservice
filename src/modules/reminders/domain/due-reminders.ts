import type { DeadlineStatus, DeadlineType, IsoDate } from '../../../tax-engine';

/** On the day before the due date, or on the day itself (PRD RF-14). */
export type ReminderMoment = 'day_before' | 'same_day';

export interface DueReminder {
  type: DeadlineType;
  reference: string;
  dueDate: IsoDate;
  moment: ReminderMoment;
}

/** The deadlines not yet done that are due today or tomorrow, as reminders. */
export function dueReminders(
  deadlines: readonly {
    type: DeadlineType;
    reference: string;
    dueDate: IsoDate;
    status: DeadlineStatus;
  }[],
  today: IsoDate,
  tomorrow: IsoDate,
): DueReminder[] {
  return deadlines.flatMap((d): DueReminder[] => {
    if (d.status === 'done') return [];
    if (d.dueDate === today) return [{ ...pick(d), moment: 'same_day' }];
    if (d.dueDate === tomorrow) return [{ ...pick(d), moment: 'day_before' }];
    return [];
  });
}

function pick(d: { type: DeadlineType; reference: string; dueDate: IsoDate }) {
  return { type: d.type, reference: d.reference, dueDate: d.dueDate };
}

/** The reminders of one e-mail: one per company and moment. */
export function byMoment(reminders: readonly DueReminder[]): [ReminderMoment, DueReminder[]][] {
  const moments: ReminderMoment[] = ['same_day', 'day_before'];
  return moments
    .map((moment): [ReminderMoment, DueReminder[]] => [
      moment,
      reminders.filter((r) => r.moment === moment),
    ])
    .filter(([, group]) => group.length > 0);
}
