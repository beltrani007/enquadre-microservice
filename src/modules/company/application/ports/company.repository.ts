import type { Company, CompanySettings } from '../../domain/company';

export const COMPANY_REPOSITORY = Symbol('COMPANY_REPOSITORY');

export type NewCompany = Omit<Company, 'id'>;
export type CompanyUpdate = Partial<CompanySettings & Pick<Company, 'tradeName'>>;

/** The calendar feed token as stored: its hash to find the company, and an encrypted copy to show it. */
export interface StoredCalendarToken {
  hash: string;
  encrypted: string;
}

export interface CompanyRepository {
  findById(id: string): Promise<Company | null>;
  findByUserId(userId: string): Promise<Company | null>;
  create(company: NewCompany): Promise<Company>;
  update(id: string, patch: CompanyUpdate): Promise<Company>;
  /** Companies that want the daily reminder e-mail. */
  findWithEmailReminders(): Promise<Company[]>;
  findByCalendarTokenHash(hash: string): Promise<Company | null>;
  /** The encrypted calendar token, or null before the user creates a link. */
  findCalendarToken(id: string): Promise<string | null>;
  /** Replaces the calendar token, so the previous link stops working. */
  setCalendarToken(id: string, token: StoredCalendarToken): Promise<void>;
}
