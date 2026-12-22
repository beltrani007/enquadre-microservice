/**
 * Seeds the tax tables: `pnpm db:seed` after `pnpm build`, and on every deploy.
 * Needs only DATABASE_URL, since the deploy pipeline holds no application secret.
 */
import { loadDatabaseEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { seedTaxTables } from './seed-tax-tables';

async function main(): Promise<void> {
  const prisma = new PrismaService(loadDatabaseEnv());
  try {
    await seedTaxTables(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
