import type { TokenGenerator } from '../../application/token-generator';
import { generateToken, hashToken } from './tokens';

export class RandomTokenGenerator implements TokenGenerator {
  generate(): string {
    return generateToken();
  }

  hash(token: string): string {
    return hashToken(token);
  }
}
