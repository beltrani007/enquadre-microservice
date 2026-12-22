import { Inject, Injectable } from '@nestjs/common';
import type { IsoDate } from '../../../tax-engine';
import {
  checkName,
  checkOptionalCpf,
  checkPayer,
  type DocumentType,
  type Frequency,
  type Patient,
} from '../domain/patient';
import { PATIENT_REPOSITORY, type PatientRepository } from './ports/patient.repository';

export interface PayerInput {
  name: string;
  cpf?: string | null | undefined;
}

export interface RegisterPatientInput {
  name: string;
  cpf?: string | null | undefined;
  payer?: PayerInput | null | undefined;
  startDate?: IsoDate | null | undefined;
  frequency?: Frequency | null | undefined;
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
      cpf: checkOptionalCpf(input.cpf, 'cpf'),
      payer: checkPayer(input.payer),
      startDate: input.startDate ?? null,
      frequency: input.frequency ?? null,
      sessionFeeCents: input.sessionFeeCents,
      defaultSessionsPerMonth: input.defaultSessionsPerMonth,
      documentType: input.documentType ?? 'nfse',
    });
  }
}
