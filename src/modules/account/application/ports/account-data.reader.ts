import type { AccountData } from '../../domain/account-data';

export const ACCOUNT_DATA_READER = Symbol('ACCOUNT_DATA_READER');

/** Reads the whole account of a user, or null if the user no longer exists. */
export interface AccountDataReader {
  read(userId: string): Promise<AccountData | null>;
}
