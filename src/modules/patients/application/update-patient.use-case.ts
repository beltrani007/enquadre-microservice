import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/domain/domain-error';
import type { IsoDate } from '../../../tax-engine';
import {
  assertNotErased,
  checkName,
  checkOptionalCpf,
  checkPayer,
  type DocumentType,
  type Frequency,
  type Patient,
  type PatientStatus,
} from '../domain/patient';
import {
  PATIENT_REPOSITORY,
  type PatientRepository,
  type PatientUpdate,
} from './ports/patient.repository';
import type { PayerInput } from './register-patient.use-case';

/** Fields a PATCH may send; `null` removes the CPF, the payer, the start date or the frequency. */
export interface UpdatePatientInput {
  name?: string | undefined;
  cpf?: string | null | undefined;
  payer?: PayerInput | null | undefined;
  startDate?: IsoDate | null | undefined;
  frequency?: Frequency | null | undefined;
  sessionFeeCents?: number | undefined;
  defaultSessionsPerMonth?: number | undefined;
  documentType?: DocumentType | undefined;
  status?: PatientStatus | undefined;
}

/** Edits, pauses or archives a patient; another company's patient is "not found". */
@Injectable()
export class UpdatePatient {
  constructor(@Inject(PATIENT_REPOSITORY) private readonly patients: PatientRepository) {}

  async execute(companyId: string, id: string, input: UpdatePatientInput): Promise<Patient> {
    const current = await this.patients.find(companyId, id);
    if (!current) throw new DomainError('not_found', 'patient_not_found');
    assertNotErased(current);

    const { name, cpf, payer, ...rest } = input;
    const patch: PatientUpdate = {
      ...rest,
      ...(name !== undefined ? { name: checkName(name) } : {}),
      ...(cpf !== undefined ? { cpf: checkOptionalCpf(cpf, 'cpf') } : {}),
      ...(payer !== undefined ? { payer: checkPayer(payer) } : {}),
    };
    const updated = await this.patients.update(companyId, id, patch);
    if (!updated) throw new DomainError('not_found', 'patient_not_found');
    return updated;
  }
}
