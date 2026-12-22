import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../shared/application/clock';
import { DomainError } from '../../../shared/domain/domain-error';
import { ERASED_NAME, type Patient } from '../domain/patient';
import { PATIENT_REPOSITORY, type PatientRepository } from './ports/patient.repository';

/**
 * Erases a patient's personal data (LGPD, art. 18, VI): name, CPF and payer go,
 * and the patient is archived. The sessions and amounts of past months stay,
 * as the fiscal history needs them (art. 16, I). Erasing twice is harmless.
 */
@Injectable()
export class ErasePatientData {
  constructor(
    @Inject(PATIENT_REPOSITORY) private readonly patients: PatientRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(companyId: string, id: string): Promise<Patient> {
    const current = await this.patients.find(companyId, id);
    if (!current) throw new DomainError('not_found', 'patient_not_found');
    if (current.erasedAt) return current;
    const erased = await this.patients.update(companyId, id, {
      name: ERASED_NAME,
      cpf: null,
      payer: null,
      status: 'archived',
      erasedAt: this.clock.now(),
    });
    if (!erased) throw new DomainError('not_found', 'patient_not_found');
    return erased;
  }
}
