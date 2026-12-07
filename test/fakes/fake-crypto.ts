import type { Cipher } from '../../src/shared/application/cipher';
import type { TokenGenerator } from '../../src/shared/application/token-generator';

/** Readable stand-in for AES-GCM that still refuses another field's context. */
export class FakeCipher implements Cipher {
  encrypt(plaintext: string, context: string): string {
    return `sealed(${context}):${Buffer.from(plaintext).toString('base64')}`;
  }

  decrypt(sealed: string, context: string): string {
    const prefix = `sealed(${context}):`;
    if (!sealed.startsWith(prefix)) throw new Error('Wrong context');
    return Buffer.from(sealed.slice(prefix.length), 'base64').toString();
  }
}

/** Predictable tokens: token-1, token-2... hashed as hash(token-1). */
export class SequentialTokenGenerator implements TokenGenerator {
  private count = 0;

  generate(): string {
    this.count += 1;
    return `token-${this.count}`;
  }

  hash(token: string): string {
    return `hash(${token})`;
  }
}
