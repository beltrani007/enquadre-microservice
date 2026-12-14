import { SetMetadata } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { GENERAL_LIMIT } from './rate-limits';

export const MAGIC_LINK_ROUTE = 'rate-limit:magic-link';

/** The route that sends magic links: limited per hour by address too (PRD security). */
export const MagicLinkRateLimit = () => SetMetadata(MAGIC_LINK_ROUTE, true);

/** Routes outside the general limit, such as the health check the uptime monitor calls. */
export const NoRateLimit = () => SkipThrottle({ [GENERAL_LIMIT]: true });
