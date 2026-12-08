import { Module } from '@nestjs/common';
import { InvoicesModule } from '../invoices/invoices.module';
import { AssertMonthOpen } from './application/assert-month-open.use-case';
import { CloseMonthlyRecord } from './application/close-monthly-record.use-case';
import { ImportHistory } from './application/import-history.use-case';
import { ListMonthlyRecords } from './application/list-monthly-records.use-case';
import { MarkProLaborePaid } from './application/mark-pro-labore-paid.use-case';
import { MONTHLY_RECORD_REPOSITORY } from './application/ports/monthly-record.repository';
import { ResolveMonthlyRecords } from './application/resolve-monthly-records.use-case';
import { UpdateMonthlyRecord } from './application/update-monthly-record.use-case';
import { PrismaMonthlyRecordRepository } from './infrastructure/prisma-monthly-record.repository';
import { MonthlyRecordsController } from './presentation/monthly-records.controller';

/** Month-by-month bookkeeping: revenue, pró-labore, payroll, DAS and closing (PRD RF-01, RF-02). */
@Module({
  imports: [InvoicesModule],
  controllers: [MonthlyRecordsController],
  providers: [
    ResolveMonthlyRecords,
    ListMonthlyRecords,
    UpdateMonthlyRecord,
    AssertMonthOpen,
    ImportHistory,
    MarkProLaborePaid,
    CloseMonthlyRecord,
    { provide: MONTHLY_RECORD_REPOSITORY, useClass: PrismaMonthlyRecordRepository },
  ],
  exports: [
    ResolveMonthlyRecords,
    AssertMonthOpen,
    ImportHistory,
    MarkProLaborePaid,
    CloseMonthlyRecord,
  ],
})
export class BookkeepingModule {}
