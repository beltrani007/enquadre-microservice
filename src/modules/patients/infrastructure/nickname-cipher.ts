import type { Cipher } from '../../../shared/application/cipher';

/** Cipher context of the patient nickname column. */
export const NICKNAME_CONTEXT = 'patient.nickname';

export function encryptNickname(cipher: Cipher, nickname: string): string {
  return cipher.encrypt(nickname, NICKNAME_CONTEXT);
}

export function decryptNickname(cipher: Cipher, encrypted: string): string {
  return cipher.decrypt(encrypted, NICKNAME_CONTEXT);
}
