import { Inject, Injectable } from '@nestjs/common';
import { checkName, type DocumentType, type Patient } from '../domain/patient';
import { PATIENT_REPOSITORY, type PatientRepository } from './ports/patient.repository';

export interface RegisterPatientInput {
  name: string;
  sessionFeeCents: number;
  defaultSessionsPerMonth: number;
  documentType?: DocumentType | undefined;
}

@Injectable()
export class RegisterPatient {
  constructor(@Inject(PATIENT_REPOSITORY) private readonly patients: PatientRepository) {}

  async execute(companyId: string, input: RegisterPatientInput): Promise<Patient> {
    return this.patients.create({
      companyId,
      name: checkName(input.name),
      sessionFeeCents: input.sessionFeeCents,
      defaultSessionsPerMonth: input.defaultSessionsPerMonth,
      documentType: input.documentType ?? 'nfse',
    });
  }
}
