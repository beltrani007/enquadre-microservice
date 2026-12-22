import { randomUUID } from 'node:crypto';
import type {
  NewPatient,
  PatientRepository,
  PatientUpdate,
} from '../../src/modules/patients/application/ports/patient.repository';
import type { Patient, PatientStatus } from '../../src/modules/patients/domain/patient';

export class InMemoryPatientRepository implements PatientRepository {
  readonly patients = new Map<string, Patient>();

  list(companyId: string, statuses?: readonly PatientStatus[]): Promise<Patient[]> {
    return Promise.resolve(
      [...this.patients.values()]
        .filter((p) => p.companyId === companyId && (!statuses || statuses.includes(p.status)))
        .map((p) => structuredClone(p)),
    );
  }

  find(companyId: string, id: string): Promise<Patient | null> {
    const patient = this.patients.get(id);
    return Promise.resolve(patient?.companyId === companyId ? structuredClone(patient) : null);
  }

  create(patient: NewPatient): Promise<Patient> {
    const created: Patient = { ...patient, id: randomUUID(), status: 'active', erasedAt: null };
    this.patients.set(created.id, created);
    return Promise.resolve(structuredClone(created));
  }

  update(companyId: string, id: string, patch: PatientUpdate): Promise<Patient | null> {
    const patient = this.patients.get(id);
    if (!patient || patient.companyId !== companyId) return Promise.resolve(null);
    Object.assign(patient, patch);
    return Promise.resolve(structuredClone(patient));
  }
}
