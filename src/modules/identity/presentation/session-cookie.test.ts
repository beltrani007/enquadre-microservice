import { describe, expect, it } from 'vitest';
import {
  SESSION_COOKIE,
  clearSessionCookie,
  readSessionToken,
  sessionCookie,
} from './session-cookie';

describe('session cookie', () => {
  it('is named __session, the only cookie Firebase Hosting forwards to the API', () => {
    expect(SESSION_COOKIE).toBe('__session');
  });

  it('reads the session token from the Cookie header', () => {
    expect(readSessionToken({ cookie: `a=1; ${SESSION_COOKIE}=tok%2Den; b=2` }, false)).toBe(
      'tok-en',
    );
    expect(readSessionToken({ cookie: 'a=1' }, false)).toBeUndefined();
    expect(readSessionToken({}, false)).toBeUndefined();
  });

  it('accepts a Bearer token only when allowed (development and tests)', () => {
    expect(readSessionToken({ authorization: 'Bearer abc' }, true)).toBe('abc');
    expect(readSessionToken({ authorization: 'Bearer abc' }, false)).toBeUndefined();
  });

  it('serializes an HttpOnly, SameSite=Lax cookie, Secure in production', () => {
    const expires = new Date('2027-01-05T12:00:00Z');
    expect(sessionCookie('abc', expires, true)).toBe(
      `${SESSION_COOKIE}=abc; Path=/; Expires=Tue, 05 Jan 2027 12:00:00 GMT; HttpOnly; SameSite=Lax; Secure`,
    );
    expect(sessionCookie('abc', expires, false)).not.toContain('Secure');
    expect(clearSessionCookie(true)).toContain('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  });
});
