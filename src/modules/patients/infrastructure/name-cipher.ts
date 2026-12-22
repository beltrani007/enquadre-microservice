import type { Cipher } from '../../../shared/application/cipher';

/** Cipher context of the patient name column. */
export const NAME_CONTEXT = 'patient.nickname';

export function encryptName(cipher: Cipher, name: string): string {
  return cipher.encrypt(name, NAME_CONTEXT);
}

export function decryptName(cipher: Cipher, encrypted: string): string {
  return cipher.decrypt(encrypted, NAME_CONTEXT);
}
