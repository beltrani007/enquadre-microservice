import { randomUUID } from 'node:crypto';
import { loadEnv } from '../../src/shared/infrastructure/config/env';
import { PrismaService } from '../../src/shared/infrastructure/prisma/prisma.service';

/** Prisma client for tests that talk to the database without the Nest app. */
export function createTestPrisma(): PrismaService {
  return new PrismaService(loadEnv());
}

/** Unique e-mail per test, so test files can share the database without cleanup. */
export function uniqueEmail(prefix = 'user'): string {
  return `${prefix}-${randomUUID()}@example.test`;
}
