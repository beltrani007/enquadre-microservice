import { isDeepStrictEqual } from 'node:util';
import type { PrismaClient } from '../../../generated/prisma/client';
import {
  PAYROLL_TABLES,
  SIMPLES_TABLES,
  type PayrollTable,
  type SimplesTable,
} from '../../../tax-engine';

export interface TaxTableSet {
  simples?: readonly SimplesTable[];
  payroll?: readonly PayrollTable[];
}

/**
 * Copies the versioned JSON tables into `tax_tables`, so audited calculations
 * can point to the exact table they used. Running it again changes nothing.
 * A stored table is never edited: different content under an existing id is
 * an error, because a new validity must be a new table (PRD RNF-02).
 */
export async function seedTaxTables(prisma: PrismaClient, tables: TaxTableSet = {}): Promise<void> {
  const rows = [
    ...(tables.simples ?? SIMPLES_TABLES).map((table) => ({ kind: 'simples' as const, table })),
    ...(tables.payroll ?? PAYROLL_TABLES).map((table) => ({ kind: 'payroll' as const, table })),
  ];

  for (const { kind, table } of rows) {
    const stored = await prisma.taxTable.findUnique({ where: { id: table.id } });
    if (stored) {
      if (!isDeepStrictEqual(stored.data, JSON.parse(JSON.stringify(table)))) {
        throw new Error(
          `Tax table ${table.id} is already stored with different content; publish a new table instead`,
        );
      }
      continue;
    }
    await prisma.taxTable.create({
      data: {
        id: table.id,
        kind,
        validFrom: table.validFrom,
        validTo: table.validTo,
        data: JSON.parse(JSON.stringify(table)) as object,
      },
    });
  }
}
