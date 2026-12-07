import { describe, expect, it } from 'vitest';
import {
  base32Decode,
  base32Encode,
  buildOtpauthUrl,
  generateTotp,
  generateTotpSecret,
  matchTotpStep,
  verifyTotp,
} from './rfc6238-totp';

// RFC 6238 appendix B, SHA-1 seed, truncated to 6 digits.
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('base32', () => {
  it('encodes and decodes RFC 4648 base32 without padding', () => {
    expect(RFC_SECRET).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(base32Decode(RFC_SECRET).toString()).toBe('12345678901234567890');
    expect(base32Decode('gezd gnbv').toString()).toBe('12345');
  });

  it('rejects invalid characters', () => {
    expect(() => base32Decode('GEZD1')).toThrow(/base32/);
  });
});

describe('TOTP', () => {
  it.each([
    [59, '287082'],
    [1_111_111_109, '081804'],
    [1_111_111_111, '050471'],
    [1_234_567_890, '005924'],
    [2_000_000_000, '279037'],
  ])('matches the RFC 6238 vector at %i s', (seconds, code) => {
    expect(generateTotp(RFC_SECRET, new Date(seconds * 1000))).toBe(code);
  });

  it('accepts the previous and next 30-second steps and nothing beyond', () => {
    const now = new Date(1_234_567_890 * 1000);
    const at = (offset: number) =>
      generateTotp(RFC_SECRET, new Date(now.getTime() + offset * 1000));
    expect(verifyTotp(RFC_SECRET, at(0), now)).toBe(true);
    expect(verifyTotp(RFC_SECRET, at(-30), now)).toBe(true);
    expect(verifyTotp(RFC_SECRET, at(30), now)).toBe(true);
    expect(verifyTotp(RFC_SECRET, at(-60), now)).toBe(false);
    expect(verifyTotp(RFC_SECRET, at(60), now)).toBe(false);
  });

  it('returns the 30-second step a code belongs to, for replay protection', () => {
    const now = new Date(1_234_567_890 * 1000);
    const step = Math.floor(1_234_567_890 / 30);
    const previous = generateTotp(RFC_SECRET, new Date(now.getTime() - 30_000));
    expect(matchTotpStep(RFC_SECRET, generateTotp(RFC_SECRET, now), now)).toBe(step);
    expect(matchTotpStep(RFC_SECRET, previous, now)).toBe(step - 1);
    expect(matchTotpStep(RFC_SECRET, '000000', now)).toBeNull();
  });

  it('rejects malformed codes', () => {
    const now = new Date();
    expect(verifyTotp(RFC_SECRET, '12345', now)).toBe(false);
    expect(verifyTotp(RFC_SECRET, 'abcdef', now)).toBe(false);
  });

  it('generates 160-bit secrets', () => {
    const secret = generateTotpSecret();
    expect(base32Decode(secret)).toHaveLength(20);
  });

  it('builds the otpauth URL for authenticator apps', () => {
    expect(buildOtpauthUrl('ABC', 'ana@example.com', 'PSIEnquadre')).toBe(
      'otpauth://totp/PSIEnquadre:ana%40example.com?secret=ABC&issuer=PSIEnquadre&algorithm=SHA1&digits=6&period=30',
    );
  });
});
