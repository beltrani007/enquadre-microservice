import { Module } from '@nestjs/common';
import { CompanyModule } from '../modules/company/company.module';
import { PatientsModule } from '../modules/patients/patients.module';
import { InvoicesController } from './invoices.controller';
import { InvoicesService } from './invoices.service';
import { PatientMonthsService } from './patient-months.service';

@Module({
  imports: [CompanyModule, PatientsModule],
  controllers: [InvoicesController],
  providers: [InvoicesService, PatientMonthsService],
  exports: [InvoicesService, PatientMonthsService],
})
export class InvoicesModule {}
