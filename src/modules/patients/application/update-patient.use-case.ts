import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/domain/domain-error';
import { checkNickname, type Patient } from '../domain/patient';
import {
  PATIENT_REPOSITORY,
  type PatientRepository,
  type PatientUpdate,
} from './ports/patient.repository';

/** Edits, pauses or archives a patient; another company's patient is "not found". */
@Injectable()
export class UpdatePatient {
  constructor(@Inject(PATIENT_REPOSITORY) private readonly patients: PatientRepository) {}

  async execute(companyId: string, id: string, patch: PatientUpdate): Promise<Patient> {
    const update =
      patch.nickname === undefined ? patch : { ...patch, nickname: checkNickname(patch.nickname) };
    const updated = await this.patients.update(companyId, id, update);
    if (!updated) throw new DomainError('not_found', 'patient_not_found');
    return updated;
  }
}
