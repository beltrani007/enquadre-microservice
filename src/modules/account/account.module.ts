import { Module } from '@nestjs/common';
import { ExportAccountCsv } from './application/export-account-csv.use-case';
import { ExportAccountData } from './application/export-account-data.use-case';
import { ACCOUNT_DATA_READER } from './application/ports/account-data.reader';
import { ARCHIVE_WRITER } from './application/ports/archive-writer';
import { FflateArchiveWriter } from './infrastructure/fflate-archive-writer';
import { PrismaAccountDataReader } from './infrastructure/prisma-account-data.reader';
import { ExportController } from './presentation/export.controller';

/** The user's whole account, for the export (PRD RNF-07). */
@Module({
  controllers: [ExportController],
  providers: [
    ExportAccountData,
    ExportAccountCsv,
    { provide: ACCOUNT_DATA_READER, useClass: PrismaAccountDataReader },
    { provide: ARCHIVE_WRITER, useClass: FflateArchiveWriter },
  ],
})
export class AccountModule {}
