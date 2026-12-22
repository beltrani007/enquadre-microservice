import { Module } from '@nestjs/common';
import { ErasePatientData } from './application/erase-patient-data.use-case';
import { GetInvoiceRecipient } from './application/get-invoice-recipient.use-case';
import { ListPatients } from './application/list-patients.use-case';
import { PATIENT_REPOSITORY } from './application/ports/patient.repository';
import { RegisterPatient } from './application/register-patient.use-case';
import { UpdatePatient } from './application/update-patient.use-case';
import { PrismaPatientRepository } from './infrastructure/prisma-patient.repository';
import { PatientsController } from './presentation/patients.controller';

/** Patients and the data their invoices need, encrypted at rest. */
@Module({
  controllers: [PatientsController],
  providers: [
    ListPatients,
    RegisterPatient,
    UpdatePatient,
    GetInvoiceRecipient,
    ErasePatientData,
    { provide: PATIENT_REPOSITORY, useClass: PrismaPatientRepository },
  ],
  exports: [ListPatients],
})
export class PatientsModule {}
