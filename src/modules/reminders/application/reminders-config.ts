export const REMINDERS_CONFIG = Symbol('REMINDERS_CONFIG');

export interface RemindersConfig {
  /** Public base URL of the API; calendar feed links point to it. */
  apiUrl: string;
  /** Front-end address the reminder e-mails point to. */
  appUrl: string;
}
