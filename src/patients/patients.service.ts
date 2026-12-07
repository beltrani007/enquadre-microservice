import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EncryptionService } from '../shared/infrastructure/crypto/encryption.service';
import type { Patient, PatientStatus } from '../generated/prisma/client';
import { PrismaService } from '../shared/infrastructure/prisma/prisma.service';
import { nicknameProblem } from './nickname';
import type { CreatePatientInput, UpdatePatientInput } from './patients.schemas';

export const NICKNAME_CONTEXT = 'patient.nickname';

export interface PatientResponse {
  id: string;
  nickname: string;
  sessionFeeCents: number;
  defaultSessionsPerMonth: number;
  documentType: Patient['documentType'];
  status: PatientStatus;
}

const STATUS_FILTER: Record<string, PatientStatus[] | undefined> = {
  current: ['active', 'paused'],
  active: ['active'],
  paused: ['paused'],
  archived: ['archived'],
  all: undefined,
};

@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
  ) {}

  /** Nicknames are decrypted only to build a response, never stored or logged in clear. */
  decryptNickname(patient: Pick<Patient, 'nicknameEncrypted'>): string {
    return this.encryption.decrypt(patient.nicknameEncrypted, NICKNAME_CONTEXT);
  }

  toResponse(patient: Patient): PatientResponse {
    return {
      id: patient.id,
      nickname: this.decryptNickname(patient),
      sessionFeeCents: patient.sessionFeeCents,
      defaultSessionsPerMonth: patient.defaultSessionsPerMonth,
      documentType: patient.documentType,
      status: patient.status,
    };
  }

  async list(companyId: string, status: string): Promise<PatientResponse[]> {
    const statuses = STATUS_FILTER[status];
    const patients = await this.prisma.patient.findMany({
      where: { companyId, ...(statuses ? { status: { in: statuses } } : {}) },
    });
    return patients
      .map((p) => this.toResponse(p))
      .sort((a, b) => a.nickname.localeCompare(b.nickname, 'pt-BR'));
  }

  async create(companyId: string, input: CreatePatientInput): Promise<PatientResponse> {
    const patient = await this.prisma.patient.create({
      data: {
        companyId,
        nicknameEncrypted: this.encryptNickname(input.nickname),
        sessionFeeCents: input.sessionFeeCents,
        defaultSessionsPerMonth: input.defaultSessionsPerMonth,
        documentType: input.documentType,
      },
    });
    return this.toResponse(patient);
  }

  async update(companyId: string, id: string, input: UpdatePatientInput): Promise<PatientResponse> {
    const { nickname, ...rest } = input;
    const data = {
      ...rest,
      ...(nickname !== undefined ? { nicknameEncrypted: this.encryptNickname(nickname) } : {}),
    };
    // Filtering by company turns another user's patient into "not found".
    const updated = await this.prisma.patient.updateMany({ where: { id, companyId }, data });
    if (updated.count === 0)
      throw new NotFoundException({ statusCode: 404, code: 'patient_not_found' });
    return this.toResponse(await this.prisma.patient.findUniqueOrThrow({ where: { id } }));
  }

  private encryptNickname(raw: string): string {
    const problem = nicknameProblem(raw);
    if (problem)
      throw new BadRequestException({ statusCode: 400, code: 'invalid_nickname', problem });
    return this.encryption.encrypt(raw.trim(), NICKNAME_CONTEXT);
  }
}
