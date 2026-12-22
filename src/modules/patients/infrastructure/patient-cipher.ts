import type { Cipher } from '../../../shared/application/cipher';
import type { Payer } from '../domain/patient';

/**
 * Cipher contexts of the patient's personal data. The name keeps the context
 * from when it was a nickname, so stored values stay readable.
 */
export const NAME_CONTEXT = 'patient.nickname';
export const CPF_CONTEXT = 'patient.cpf';
export const PAYER_CONTEXT = 'patient.payer';

/** Seals the patient's personal data field by field. */
export class PatientCipher {
  constructor(private readonly cipher: Cipher) {}

  encryptName(name: string): string {
    return this.cipher.encrypt(name, NAME_CONTEXT);
  }

  decryptName(sealed: string): string {
    return this.cipher.decrypt(sealed, NAME_CONTEXT);
  }

  encryptCpf(cpf: string | null): string | null {
    return cpf === null ? null : this.cipher.encrypt(cpf, CPF_CONTEXT);
  }

  decryptCpf(sealed: string | null): string | null {
    return sealed === null ? null : this.cipher.decrypt(sealed, CPF_CONTEXT);
  }

  encryptPayer(payer: Payer | null): string | null {
    return payer === null ? null : this.cipher.encrypt(JSON.stringify(payer), PAYER_CONTEXT);
  }

  decryptPayer(sealed: string | null): Payer | null {
    if (sealed === null) return null;
    const { name, cpf } = JSON.parse(this.cipher.decrypt(sealed, PAYER_CONTEXT)) as Payer;
    return { name, cpf };
  }
}
