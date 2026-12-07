import { SetMetadata, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { ApiCookieAuth } from '@nestjs/swagger';
import type { AuthContext } from '../../application/auth-context';
import type { AuthenticatedRequest } from './authenticated-request';

export const IS_PUBLIC = 'auth:isPublic';
export const ALLOW_MFA_PENDING = 'auth:allowMfaPending';
/** Name of the session security scheme in the OpenAPI contract. */
export const SESSION_SECURITY = 'session';

/** Route open to anyone; every other route needs a session. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Route a session waiting for its TOTP code may call (verify the code, log out). */
export const AllowMfaPending = () => SetMetadata(ALLOW_MFA_PENDING, true);

/** Marks a route as needing the session cookie in the OpenAPI contract. */
export const ApiSession = () => ApiCookieAuth(SESSION_SECURITY);

/** The authenticated session and user of the request. */
export const CurrentAuth = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthContext => {
    const auth = ctx.switchToHttp().getRequest<AuthenticatedRequest>().auth;
    if (!auth) throw new Error('CurrentAuth used on a route without a session');
    return auth;
  },
);
