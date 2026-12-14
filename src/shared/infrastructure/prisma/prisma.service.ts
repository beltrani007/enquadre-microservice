import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { ENV } from '../config/config.module';
import type { DatabaseEnv } from '../config/env';
import { PrismaClient } from '../../../generated/prisma/client';

/**
 * One Prisma client per process. The connection opens on the first query, so
 * the API starts even when the database is down: /health keeps answering and
 * /health/db reports the problem.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(ENV) env: DatabaseEnv) {
    super({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
