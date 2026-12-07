import { Module } from '@nestjs/common';
import { CompanyModule } from '../modules/company/company.module';
import { DeadlinesModule } from '../deadlines/deadlines.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { MonthlyRecordsModule } from '../monthly-records/monthly-records.module';
import { AssessmentService } from './assessment.service';
import { ClosingController } from './closing.controller';
import { DashboardController } from './dashboard.controller';
import { ProLaboreController } from './pro-labore.controller';
import { ClosingService } from './closing.service';
import { DashboardService } from './dashboard.service';
import { ProLaboreService } from './pro-labore.service';

/** Screens computed by the tax engine: dashboard, pró-labore and closing the month. */
@Module({
  imports: [CompanyModule, DeadlinesModule, InvoicesModule, MonthlyRecordsModule],
  controllers: [DashboardController, ProLaboreController, ClosingController],
  providers: [AssessmentService, DashboardService, ProLaboreService, ClosingService],
})
export class CalculationsModule {}
