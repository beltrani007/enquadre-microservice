import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import type { Request } from 'express';
import { ENV } from './infrastructure/config/config.module';
import type { Env } from './infrastructure/config/env';
import { AppThrottlerGuard } from './presentation/rate-limit/app-throttler.guard';
import { MAGIC_LINK_ROUTE } from './presentation/rate-limit/rate-limit.decorators';
import {
  GENERAL_LIMIT,
  MAGIC_LINK_LIMIT,
  RATE_LIMITS,
  type RateLimits,
} from './presentation/rate-limit/rate-limits';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Provides the limits from the environment; tests replace them. */
@Module({
  providers: [
    {
      provide: RATE_LIMITS,
      inject: [ENV],
      useFactory: (env: Env): RateLimits => ({
        perMinute: env.RATE_LIMIT_PER_MINUTE,
        magicLinksPerHour: env.MAGIC_LINKS_PER_HOUR,
      }),
    },
  ],
  exports: [RATE_LIMITS],
})
class RateLimitConfigModule {}

/**
 * Request limits (@nestjs/throttler, in memory: the pilot runs a single
 * instance). Import it after the identity module, so its guard runs after the
 * session guard.
 */
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      imports: [RateLimitConfigModule],
      inject: [RATE_LIMITS],
      useFactory: (limits: RateLimits) => ({
        // Only Retry-After, set by AppThrottlerGuard when a request is refused.
        setHeaders: false,
        throttlers: [
          { name: GENERAL_LIMIT, ttl: MINUTE, limit: limits.perMinute },
          {
            name: MAGIC_LINK_LIMIT,
            ttl: HOUR,
            limit: limits.magicLinksPerHour,
            // Counted by address: these requests have no session.
            getTracker: (req) => `ip:${(req as Request).ip ?? 'unknown'}`,
            skipIf: (context) =>
              Reflect.getMetadata(MAGIC_LINK_ROUTE, context.getHandler()) !== true,
          },
        ],
      }),
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: AppThrottlerGuard }],
})
export class RateLimitModule {}
