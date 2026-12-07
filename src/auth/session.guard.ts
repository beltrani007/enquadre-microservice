import {
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { ENV } from '../shared/infrastructure/config/config.module';
import type { Env } from '../shared/infrastructure/config/env';
import { ALLOW_MFA_PENDING, IS_PUBLIC } from './auth.decorators';
import type { AuthenticatedRequest } from './auth.types';
import { readSessionToken, sessionCookie } from './session-cookie';
import { SessionsService } from './sessions.service';

/** Global guard: every route needs a live session unless it is marked @Public(). */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest>();
    const token = readSessionToken(request.headers, this.env.NODE_ENV !== 'production');
    const resolved = token ? await this.sessions.resolve(token) : null;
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
          sessionCookie(token, resolved.renewedUntil, this.env.NODE_ENV === 'production'),
        );
    }
    request.auth = resolved.auth;
    return true;
  }
}
