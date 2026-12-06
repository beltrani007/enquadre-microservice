export const SESSION_COOKIE = 'enquadre_session';
/** Name of the session security scheme in the OpenAPI contract. */
export const SESSION_SECURITY = 'session';

type Headers = { cookie?: string | undefined; authorization?: string | undefined };

/**
 * The session token comes from the HttpOnly cookie. Outside production a
 * `Authorization: Bearer` header is also accepted, for tests and API tools.
 */
export function readSessionToken(headers: Headers, allowBearer: boolean): string | undefined {
  if (allowBearer) {
    const match = /^Bearer\s+(\S+)$/i.exec(headers.authorization ?? '');
    if (match) return match[1];
  }
  for (const part of (headers.cookie ?? '').split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() !== SESSION_COOKIE) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function sessionCookie(token: string, expiresAt: Date, secure: boolean): string {
  const attributes = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    `Expires=${expiresAt.toUTCString()}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (secure) attributes.push('Secure');
  return attributes.join('; ');
}

export function clearSessionCookie(secure: boolean): string {
  return sessionCookie('', new Date(0), secure);
}
