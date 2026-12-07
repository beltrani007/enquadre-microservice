import { Inject, Injectable } from '@nestjs/common';
import { byNickname, statusesFor, type Patient, type PatientFilter } from '../domain/patient';
import { PATIENT_REPOSITORY, type PatientRepository } from './ports/patient.repository';

@Injectable()
export class ListPatients {
  constructor(@Inject(PATIENT_REPOSITORY) private readonly patients: PatientRepository) {}

  async execute(companyId: string, filter: PatientFilter = 'current'): Promise<Patient[]> {
    const patients = await this.patients.list(companyId, statusesFor(filter));
    return patients.sort(byNickname);
  }
}
