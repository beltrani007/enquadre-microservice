import { Module } from '@nestjs/common';
import { PatientsModule } from '../patients/patients.module';
import { ForecastRevenue } from './application/forecast-revenue.use-case';
import { GetInvoiceChecklist } from './application/get-invoice-checklist.use-case';
import { OpenPatientMonth } from './application/open-patient-month.use-case';
import { MONTH_LOCK } from './application/ports/month-lock';
import { PATIENT_MONTH_REPOSITORY } from './application/ports/patient-month.repository';
import { UpdateChecklistItem } from './application/update-checklist-item.use-case';
import { ViewInvoiceChecklist } from './application/view-invoice-checklist.use-case';
import { PrismaMonthLock } from './infrastructure/prisma-month-lock';
import { PrismaPatientMonthRepository } from './infrastructure/prisma-patient-month.repository';
import { InvoicesController } from './presentation/invoices.controller';

/** Monthly invoice checklist: sessions per patient and what is left to issue (PRD RF-10). */
@Module({
  imports: [PatientsModule],
  controllers: [InvoicesController],
  providers: [
    OpenPatientMonth,
    GetInvoiceChecklist,
    ViewInvoiceChecklist,
    UpdateChecklistItem,
    ForecastRevenue,
    { provide: PATIENT_MONTH_REPOSITORY, useClass: PrismaPatientMonthRepository },
    { provide: MONTH_LOCK, useClass: PrismaMonthLock },
  ],
  exports: [OpenPatientMonth, GetInvoiceChecklist, ForecastRevenue],
})
export class InvoicesModule {}
