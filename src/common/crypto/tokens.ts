import { createHash, randomBytes } from 'node:crypto';

/** 32 random bytes as base64url: magic links, sessions and calendar tokens. */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * SHA-256 as hex. Tokens are stored only as hashes; a plain hash is enough
 * because the tokens are random with 256 bits of entropy.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
