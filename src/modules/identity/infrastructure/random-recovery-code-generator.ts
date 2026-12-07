import { randomBytes } from 'node:crypto';
import type { RecoveryCodeGenerator } from '../application/ports/recovery-code-generator';
import { base32Encode } from './rfc6238-totp';

export class RandomRecoveryCodeGenerator implements RecoveryCodeGenerator {
  generate(): string {
    const code = base32Encode(randomBytes(7)).slice(0, 10);
    return `${code.slice(0, 5)}-${code.slice(5)}`;
  }
}
