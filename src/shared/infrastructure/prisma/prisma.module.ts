import { Global, Module } from '@nestjs/common';
import { DATABASE_PROBE } from '../../application/database-probe';
import { UNIT_OF_WORK } from '../../application/unit-of-work';
import { PrismaDatabaseProbe } from './prisma-database-probe';
import { PrismaService } from './prisma.service';
import { PrismaTransactionHost, PrismaUnitOfWork } from './transaction-host';

@Global()
@Module({
  providers: [
    PrismaService,
    PrismaTransactionHost,
    { provide: UNIT_OF_WORK, useClass: PrismaUnitOfWork },
    { provide: DATABASE_PROBE, useClass: PrismaDatabaseProbe },
  ],
  exports: [PrismaService, PrismaTransactionHost, UNIT_OF_WORK, DATABASE_PROBE],
})
export class PrismaModule {}
