import { Global, Module } from '@nestjs/common';
import { UNIT_OF_WORK } from '../../application/unit-of-work';
import { PrismaService } from './prisma.service';
import { PrismaTransactionHost, PrismaUnitOfWork } from './transaction-host';

@Global()
@Module({
  providers: [
    PrismaService,
    PrismaTransactionHost,
    { provide: UNIT_OF_WORK, useClass: PrismaUnitOfWork },
  ],
  exports: [PrismaService, PrismaTransactionHost, UNIT_OF_WORK],
})
export class PrismaModule {}
