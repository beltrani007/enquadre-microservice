import {
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { ALLOW_MFA_PENDING, IS_PUBLIC } from '../../../shared/presentation/auth/auth.decorators';
import type { AuthenticatedRequest } from '../../../shared/presentation/auth/authenticated-request';
import { AuthenticateSession } from '../application/authenticate-session.use-case';
import { HTTP_SESSION_OPTIONS, type HttpSessionOptions } from './http-session-options';
import { readSessionToken, sessionCookie } from './session-cookie';

/** Global guard: every route needs a live session unless it is marked @Public(). */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authenticate: AuthenticateSession,
    @Inject(HTTP_SESSION_OPTIONS) private readonly options: HttpSessionOptions,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest>();
    const token = readSessionToken(request.headers, this.options.allowBearer);
    const resolved = token ? await this.authenticate.execute(token) : null;
    if (!token || !resolved) {
      throw new UnauthorizedException({ statusCode: 401, code: 'unauthenticated' });
    }
    if (
      resolved.auth.mfaPending &&
      !this.reflector.getAllAndOverride<boolean>(ALLOW_MFA_PENDING, targets)
    ) {
      throw new UnauthorizedException({ statusCode: 401, code: 'mfa_required' });
    }
    if (resolved.renewedUntil) {
      http
        .getResponse<Response>()
        .setHeader(
          'Set-Cookie',
          sessionCookie(token, resolved.renewedUntil, this.options.secureCookie),
        );
    }
    request.auth = resolved.auth;
    return true;
  }
}
