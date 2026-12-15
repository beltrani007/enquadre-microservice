import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Totp } from '../application/ports/totp';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_SECONDS = 30;
const DIGITS = 6;
const SECRET_BYTES = 20;

export function base32Encode(data: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of data) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET.charAt((value >>> (bits - 5)) & 31);
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET.charAt((value << (5 - bits)) & 31);
  return output;
}

/** Decodes RFC 4648 base32, ignoring case, spaces and padding. */
export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) throw new Error('Invalid base32 character');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(SECRET_BYTES));
}

function hotp(secret: Buffer, counter: number): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', secret).update(message).digest();
  const offset = digest.readUInt8(digest.length - 1) & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** DIGITS).padStart(DIGITS, '0');
}

/** RFC 6238 TOTP: HMAC-SHA1, 6 digits, 30-second steps. */
export function generateTotp(secret: string, at: Date): string {
  return hotp(base32Decode(secret), Math.floor(at.getTime() / 1000 / STEP_SECONDS));
}

/**
 * The 30-second step `code` belongs to, accepting the current step and one
 * before or after for clock drift; null when the code is not valid.
 */
export function matchTotpStep(secret: string, code: string, at: Date, window = 1): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const key = base32Decode(secret);
  const counter = Math.floor(at.getTime() / 1000 / STEP_SECONDS);
  let matched: number | null = null;
  for (let offset = -window; offset <= window; offset++) {
    const expected = hotp(key, counter + offset);
    // Compare every candidate in constant time and do not stop early.
    if (timingSafeEqual(Buffer.from(expected), Buffer.from(code))) matched = counter + offset;
  }
  return matched;
}

export function verifyTotp(secret: string, code: string, at: Date, window = 1): boolean {
  return matchTotpStep(secret, code, at, window) !== null;
}

export function buildOtpauthUrl(secret: string, account: string, issuer: string): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(DIGITS),
    period: String(STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

export class Rfc6238Totp implements Totp {
  generateSecret(): string {
    return generateTotpSecret();
  }

  otpauthUrl(secret: string, account: string, issuer: string): string {
    return buildOtpauthUrl(secret, account, issuer);
  }

  matchStep(secret: string, code: string, at: Date): number | null {
    return matchTotpStep(secret, code, at);
  }
}
