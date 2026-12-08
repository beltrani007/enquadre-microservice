export const CIPHER = Symbol('CIPHER');

/**
 * Authenticated encryption of one field. `context` names the field (e.g.
 * `patient.nickname`), so a value cannot be decrypted as another field.
 */
export interface Cipher {
  encrypt(plaintext: string, context: string): string;
  decrypt(sealed: string, context: string): string;
}
