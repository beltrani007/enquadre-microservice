import type { Cipher } from '../../application/cipher';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { required } from '../../domain/required';

const ALGORITHM = 'aes-256-gcm';
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

/**
 * Parses `ENCRYPTION_KEYS`: comma-separated `version:base64` pairs of 32-byte
 * keys, e.g. `1:<key>,2:<key>`. The highest version encrypts new values; the
 * others stay only to decrypt what they wrote, which is how keys are rotated.
 */
export function parseEncryptionKeys(value: string): Map<number, Buffer> {
  const keys = new Map<number, Buffer>();
  const entries = value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (entries.length === 0) throw new Error('ENCRYPTION_KEYS needs at least one key');
  for (const entry of entries) {
    const match = /^(\d+):([A-Za-z0-9+/=_-]+)$/.exec(entry);
    if (!match) throw new Error('Each encryption key must be version:base64');
    const version = Number(match[1]);
    if (!Number.isSafeInteger(version) || version < 1) {
      throw new Error('Encryption key version must be a positive integer');
    }
    const key = Buffer.from(required(match[2], 'key'), 'base64');
    if (key.length !== KEY_BYTES) throw new Error('Each encryption key must have 32 bytes');
    if (keys.has(version)) throw new Error(`Encryption key version ${version} is duplicate`);
    keys.set(version, key);
  }
  return new Map([...keys].sort(([a], [b]) => a - b));
}

/**
 * AES-256-GCM for values that must not be readable from a database dump:
 * patient nicknames, TOTP secrets and calendar tokens. Output format:
 * `v<key version>.<nonce>.<ciphertext + tag>`, base64url. The context (e.g.
 * `patient.nickname`) is authenticated, so a value cannot be moved between fields.
 */
export class EncryptionService implements Cipher {
  private readonly currentVersion: number;

  constructor(private readonly keys: ReadonlyMap<number, Buffer>) {
    const versions = [...keys.keys()];
    if (versions.length === 0) throw new Error('EncryptionService needs at least one key');
    this.currentVersion = Math.max(...versions);
  }

  encrypt(plaintext: string, context: string): string {
    const nonce = randomBytes(NONCE_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.key(this.currentVersion), nonce);
    cipher.setAAD(Buffer.from(context));
    const data = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
      cipher.getAuthTag(),
    ]);
    return `v${this.currentVersion}.${nonce.toString('base64url')}.${data.toString('base64url')}`;
  }

  decrypt(encrypted: string, context: string): string {
    const match = /^v(\d+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(encrypted);
    if (!match) throw new Error('Encrypted value has an invalid format');
    const key = this.key(Number(match[1]));
    const nonce = Buffer.from(required(match[2], 'nonce'), 'base64url');
    const data = Buffer.from(required(match[3], 'ciphertext'), 'base64url');
    if (nonce.length !== NONCE_BYTES || data.length < TAG_BYTES) {
      throw new Error('Encrypted value has an invalid format');
    }
    const decipher = createDecipheriv(ALGORITHM, key, nonce);
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(data.subarray(data.length - TAG_BYTES));
    return Buffer.concat([
      decipher.update(data.subarray(0, data.length - TAG_BYTES)),
      decipher.final(),
    ]).toString('utf8');
  }

  private key(version: number): Buffer {
    const key = this.keys.get(version);
    if (!key) throw new Error(`Unknown encryption key version ${version}`);
    return key;
  }
}
