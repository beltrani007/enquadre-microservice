import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { EncryptionService, parseEncryptionKeys } from './encryption.service';

const key = () => randomBytes(32).toString('base64');

describe('parseEncryptionKeys', () => {
  it('parses versioned base64 keys and picks the highest version as current', () => {
    const keys = parseEncryptionKeys(`1:${key()},3:${key()}`);
    expect([...keys.keys()]).toEqual([1, 3]);
    expect(keys.get(3)).toHaveLength(32);
  });

  it.each([
    ['', /at least one/],
    ['abc', /version:base64/],
    [`0:${key()}`, /version/],
    [`1:${randomBytes(16).toString('base64')}`, /32 bytes/],
    [`1:${key()},1:${key()}`, /duplicate/],
  ])('rejects %j', (value, message) => {
    expect(() => parseEncryptionKeys(value)).toThrow(message);
  });
});

describe('EncryptionService', () => {
  const service = new EncryptionService(parseEncryptionKeys(`1:${key()},2:${key()}`));

  it('round-trips a value and tags it with the current key version', () => {
    const encrypted = service.encrypt('Ana P.', 'patient.nickname');
    expect(encrypted.startsWith('v2.')).toBe(true);
    expect(encrypted).not.toContain('Ana');
    expect(service.decrypt(encrypted, 'patient.nickname')).toBe('Ana P.');
  });

  it('uses a random nonce, so the same value encrypts differently each time', () => {
    expect(service.encrypt('x', 'ctx')).not.toBe(service.encrypt('x', 'ctx'));
  });

  it('decrypts values written with an older key', () => {
    const keys = parseEncryptionKeys(`1:${key()}`);
    const old = new EncryptionService(keys).encrypt('secret', 'ctx');
    const rotated = new EncryptionService(new Map([...keys, [2, randomBytes(32)]]));
    expect(rotated.decrypt(old, 'ctx')).toBe('secret');
  });

  it('refuses a value moved to another field (context is authenticated)', () => {
    const encrypted = service.encrypt('secret', 'user.totp');
    expect(() => service.decrypt(encrypted, 'patient.nickname')).toThrow();
  });

  it('refuses tampered ciphertext', () => {
    const [version, nonce, data] = service.encrypt('secret', 'ctx').split('.');
    const bytes = Buffer.from(data!, 'base64url');
    bytes[0] = bytes[0]! ^ 1;
    expect(() =>
      service.decrypt(`${version}.${nonce}.${bytes.toString('base64url')}`, 'ctx'),
    ).toThrow();
  });

  it('refuses unknown key versions and malformed values', () => {
    expect(() => service.decrypt('v9.aaa.bbb', 'ctx')).toThrow(/key version/);
    expect(() => service.decrypt('garbage', 'ctx')).toThrow(/format/);
  });
});
