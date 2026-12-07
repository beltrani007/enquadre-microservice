/** Seeds the tax tables: `pnpm db:seed` after `pnpm build`, and on every deploy. */
import { loadEnv } from '../shared/infrastructure/config/env';
import { PrismaService } from '../shared/infrastructure/prisma/prisma.service';
import { seedTaxTables } from './seed-tax-tables';

async function main(): Promise<void> {
  const prisma = new PrismaService(loadEnv());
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
