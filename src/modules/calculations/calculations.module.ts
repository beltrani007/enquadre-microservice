import { Module } from '@nestjs/common';
import { BookkeepingModule } from '../bookkeeping/bookkeeping.module';
import { CompanyModule } from '../company/company.module';
import { DeadlinesModule } from '../deadlines/deadlines.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { AssessMonth } from './application/assess-month.use-case';
import { CloseMonth } from './application/close-month.use-case';
import { GetClosing } from './application/get-closing.use-case';
import { GetDashboard } from './application/get-dashboard.use-case';
import { GetProLabore } from './application/get-pro-labore.use-case';
import { PayProLabore } from './application/pay-pro-labore.use-case';
import { AUDIT_LOG } from './application/ports/audit-log';
import { PrismaAuditLog } from './infrastructure/prisma-audit-log';
import { ClosingController } from './presentation/closing.controller';
import { DashboardController } from './presentation/dashboard.controller';
import { ProLaboreController } from './presentation/pro-labore.controller';

/** Screens computed by the tax engine: dashboard, pró-labore and closing the month. */
@Module({
  imports: [CompanyModule, BookkeepingModule, InvoicesModule, DeadlinesModule],
  controllers: [DashboardController, ProLaboreController, ClosingController],
  providers: [
    AssessMonth,
    GetDashboard,
    GetProLabore,
    PayProLabore,
    GetClosing,
    CloseMonth,
    { provide: AUDIT_LOG, useClass: PrismaAuditLog },
  ],
})
export class CalculationsModule {}
