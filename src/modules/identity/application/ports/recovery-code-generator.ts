export const RECOVERY_CODE_GENERATOR = Symbol('RECOVERY_CODE_GENERATOR');

/** Random recovery codes in the form XXXXX-XXXXX (base32). */
export interface RecoveryCodeGenerator {
  generate(): string;
}
