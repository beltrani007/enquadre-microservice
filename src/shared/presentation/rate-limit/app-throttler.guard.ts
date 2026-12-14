import { HttpException, HttpStatus, Injectable, type ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';
import type { Response } from 'express';
import type { AuthenticatedRequest } from '../auth/authenticated-request';

/**
 * Global rate limit. It runs after the session guard, so an authenticated
 * request counts against its session (one user behind a shared address is not
 * throttled by the others) and a made-up cookie cannot dodge the address limit.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: Record<string, unknown>): Promise<string> {
    const request = req as unknown as AuthenticatedRequest;
    return Promise.resolve(
      request.auth ? `session:${request.auth.sessionId}` : `ip:${request.ip ?? 'unknown'}`,
    );
  }

  protected override throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    // The standard header, in seconds (the library names its own after each throttler).
    context
      .switchToHttp()
      .getResponse<Response>()
      .setHeader('Retry-After', Math.max(1, Math.ceil(detail.timeToBlockExpire)));
    throw new HttpException(
      { statusCode: HttpStatus.TOO_MANY_REQUESTS, code: 'too_many_requests' },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
