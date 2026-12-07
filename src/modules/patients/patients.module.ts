import { Module } from '@nestjs/common';
import { ListPatients } from './application/list-patients.use-case';
import { PATIENT_REPOSITORY } from './application/ports/patient.repository';
import { RegisterPatient } from './application/register-patient.use-case';
import { UpdatePatient } from './application/update-patient.use-case';
import { PrismaPatientRepository } from './infrastructure/prisma-patient.repository';
import { PatientsController } from './presentation/patients.controller';

/** Patients, kept only by an encrypted nickname (PRD RF-09). */
@Module({
  controllers: [PatientsController],
  providers: [
    ListPatients,
    RegisterPatient,
    UpdatePatient,
    { provide: PATIENT_REPOSITORY, useClass: PrismaPatientRepository },
  ],
  exports: [ListPatients],
})
export class PatientsModule {}
