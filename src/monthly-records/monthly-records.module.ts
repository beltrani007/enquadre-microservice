import { Module } from '@nestjs/common';
import { CompanyModule } from '../modules/company/company.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { MonthlyRecordsController } from './monthly-records.controller';
import { MonthlyRecordsService } from './monthly-records.service';

@Module({
  imports: [CompanyModule, InvoicesModule],
  controllers: [MonthlyRecordsController],
  providers: [MonthlyRecordsService],
  exports: [MonthlyRecordsService],
})
export class MonthlyRecordsModule {}
