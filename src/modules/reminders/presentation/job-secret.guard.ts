import { createHash, timingSafeEqual } from 'node:crypto';
import {
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';

export const JOBS_SECRET = Symbol('JOBS_SECRET');

export const JOB_SECRET_HEADER = 'x-job-secret';

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Lets in only the scheduler, which sends the shared secret in `X-Job-Secret`.
 * Without a configured secret, every call is refused.
 */
@Injectable()
export class JobSecretGuard implements CanActivate {
  constructor(@Inject(JOBS_SECRET) private readonly secret: string | undefined) {}

  canActivate(context: ExecutionContext): boolean {
    const sent = context.switchToHttp().getRequest<Request>().header(JOB_SECRET_HEADER);
    // Comparing digests keeps the time constant whatever the length sent.
    if (!this.secret || !sent || !timingSafeEqual(digest(sent), digest(this.secret))) {
      throw new UnauthorizedException({ statusCode: 401, code: 'invalid_job_secret' });
    }
    return true;
  }
}
