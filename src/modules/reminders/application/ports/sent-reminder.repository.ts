import type { DeadlineType } from '../../../../tax-engine';
import type { ReminderMoment } from '../../domain/due-reminders';

export const SENT_REMINDER_REPOSITORY = Symbol('SENT_REMINDER_REPOSITORY');

export interface CompanyReminderKey {
  companyId: string;
  type: DeadlineType;
  reference: string;
  moment: ReminderMoment;
}

/** The e-mail reminders already sent ("LembreteEnviado"), so none goes out twice. */
export interface SentReminderRepository {
  /**
   * Records the reminders as sent at `at` and returns only the ones no earlier or
   * concurrent run recorded, in one atomic step.
   */
  claim(reminders: readonly CompanyReminderKey[], at: Date): Promise<CompanyReminderKey[]>;
  /** Forgets reminders whose e-mail failed, so the next run tries again. */
  release(reminders: readonly CompanyReminderKey[]): Promise<void>;
}
