import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/domain/domain-error';
import { assertNotErased, invoiceRecipient, type InvoiceRecipient } from '../domain/patient';
import { PATIENT_REPOSITORY, type PatientRepository } from './ports/patient.repository';

/**
 * The full name and CPF of who receives a patient's invoice, for the user to
 * copy into the Emissor Nacional. The only place the CPF leaves unmasked.
 */
@Injectable()
export class GetInvoiceRecipient {
  constructor(@Inject(PATIENT_REPOSITORY) private readonly patients: PatientRepository) {}

  async execute(companyId: string, id: string): Promise<InvoiceRecipient> {
    const patient = await this.patients.find(companyId, id);
    if (!patient) throw new DomainError('not_found', 'patient_not_found');
    assertNotErased(patient);
    return invoiceRecipient(patient);
  }
}
