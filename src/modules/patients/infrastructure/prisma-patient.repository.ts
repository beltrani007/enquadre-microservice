import { Inject, Injectable } from '@nestjs/common';
import type { Patient as PatientRow } from '../../../generated/prisma/client';
import { CIPHER, type Cipher } from '../../../shared/application/cipher';
import { PrismaTransactionHost } from '../../../shared/infrastructure/prisma/transaction-host';
import type {
  NewPatient,
  PatientRepository,
  PatientUpdate,
} from '../application/ports/patient.repository';
import type { Patient, PatientStatus } from '../domain/patient';
import { decryptNickname, encryptNickname } from './nickname-cipher';

@Injectable()
export class PrismaPatientRepository implements PatientRepository {
  constructor(
    private readonly host: PrismaTransactionHost,
    @Inject(CIPHER) private readonly cipher: Cipher,
  ) {}

  async list(companyId: string, statuses?: readonly PatientStatus[]): Promise<Patient[]> {
    const rows = await this.host.client.patient.findMany({
      where: { companyId, ...(statuses ? { status: { in: [...statuses] } } : {}) },
    });
    return rows.map((row) => this.toPatient(row));
  }

  async create(patient: NewPatient): Promise<Patient> {
    const { nickname, ...rest } = patient;
    const row = await this.host.client.patient.create({
      data: { ...rest, nicknameEncrypted: encryptNickname(this.cipher, nickname) },
    });
    return this.toPatient(row);
  }

  async update(companyId: string, id: string, patch: PatientUpdate): Promise<Patient | null> {
    const { nickname, ...rest } = patch;
    const data = {
      ...rest,
      ...(nickname !== undefined
        ? { nicknameEncrypted: encryptNickname(this.cipher, nickname) }
        : {}),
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
      nickname: decryptNickname(this.cipher, row.nicknameEncrypted),
      sessionFeeCents: row.sessionFeeCents,
      defaultSessionsPerMonth: row.defaultSessionsPerMonth,
      documentType: row.documentType,
      status: row.status,
    };
  }
}
