import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CIPHER, type Cipher } from '../src/shared/application/cipher';
import { TOKEN_GENERATOR, type TokenGenerator } from '../src/shared/application/token-generator';
import { createTestApp, type TestApp } from './helpers/app';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

describe('shared ports', () => {
  it('ciphers a value bound to its context', () => {
    const cipher = t.app.get<Cipher>(CIPHER);
    const sealed = cipher.encrypt('Ana', 'patient.nickname');

    expect(sealed).not.toContain('Ana');
    expect(cipher.decrypt(sealed, 'patient.nickname')).toBe('Ana');
    expect(() => cipher.decrypt(sealed, 'user.totp_secret')).toThrow();
  });

  it('generates url-safe 32-byte tokens and hashes them with SHA-256', () => {
    const tokens = t.app.get<TokenGenerator>(TOKEN_GENERATOR);
    const token = tokens.generate();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokens.generate()).not.toBe(token);
    expect(tokens.hash(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(tokens.hash(token)).toBe(tokens.hash(token));
  });
});
