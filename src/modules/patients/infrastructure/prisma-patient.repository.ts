import { Inject, Injectable } from '@nestjs/common';
import type { Patient as PatientRow, Prisma } from '../../../generated/prisma/client';
import { CIPHER, type Cipher } from '../../../shared/application/cipher';
import { PrismaTransactionHost } from '../../../shared/infrastructure/prisma/transaction-host';
import type { IsoDate } from '../../../tax-engine';
import type {
  NewPatient,
  PatientRepository,
  PatientUpdate,
} from '../application/ports/patient.repository';
import type { Patient, PatientStatus } from '../domain/patient';
import { PatientCipher } from './patient-cipher';

const toDate = (date: IsoDate | null) => (date === null ? null : new Date(`${date}T00:00:00Z`));
const fromDate = (date: Date | null): IsoDate | null =>
  date === null ? null : date.toISOString().slice(0, 10);

@Injectable()
export class PrismaPatientRepository implements PatientRepository {
  private readonly sealer: PatientCipher;

  constructor(
    private readonly host: PrismaTransactionHost,
    @Inject(CIPHER) cipher: Cipher,
  ) {
    this.sealer = new PatientCipher(cipher);
  }

  async list(companyId: string, statuses?: readonly PatientStatus[]): Promise<Patient[]> {
    const rows = await this.host.client.patient.findMany({
      where: { companyId, ...(statuses ? { status: { in: [...statuses] } } : {}) },
    });
    return rows.map((row) => this.toPatient(row));
  }

  async find(companyId: string, id: string): Promise<Patient | null> {
    const row = await this.host.client.patient.findFirst({ where: { id, companyId } });
    return row ? this.toPatient(row) : null;
  }

  async create(patient: NewPatient): Promise<Patient> {
    const row = await this.host.client.patient.create({
      data: {
        companyId: patient.companyId,
        sessionFeeCents: patient.sessionFeeCents,
        defaultSessionsPerMonth: patient.defaultSessionsPerMonth,
        documentType: patient.documentType,
        frequency: patient.frequency,
        startDate: toDate(patient.startDate),
        nameEncrypted: this.sealer.encryptName(patient.name),
        cpfEncrypted: this.sealer.encryptCpf(patient.cpf),
        payerEncrypted: this.sealer.encryptPayer(patient.payer),
      },
    });
    return this.toPatient(row);
  }

  async update(companyId: string, id: string, patch: PatientUpdate): Promise<Patient | null> {
    const { name, cpf, payer, startDate, ...rest } = patch;
    const data: Prisma.PatientUpdateManyMutationInput = {
      ...rest,
      ...(name !== undefined ? { nameEncrypted: this.sealer.encryptName(name) } : {}),
      ...(cpf !== undefined ? { cpfEncrypted: this.sealer.encryptCpf(cpf) } : {}),
      ...(payer !== undefined ? { payerEncrypted: this.sealer.encryptPayer(payer) } : {}),
      ...(startDate !== undefined ? { startDate: toDate(startDate) } : {}),
    };
    // Filtering by company turns another user's patient into "not found".
    const updated = await this.host.client.patient.updateMany({ where: { id, companyId }, data });
    if (updated.count === 0) return null;
    return this.toPatient(await this.host.client.patient.findUniqueOrThrow({ where: { id } }));
  }

  private toPatient(row: PatientRow): Patient {
    return {
      id: row.id,
      companyId: row.companyId,
      name: this.sealer.decryptName(row.nameEncrypted),
      cpf: this.sealer.decryptCpf(row.cpfEncrypted),
      payer: this.sealer.decryptPayer(row.payerEncrypted),
      startDate: fromDate(row.startDate),
      frequency: row.frequency,
      sessionFeeCents: row.sessionFeeCents,
      defaultSessionsPerMonth: row.defaultSessionsPerMonth,
      documentType: row.documentType,
      status: row.status,
      erasedAt: row.erasedAt,
    };
  }
}
