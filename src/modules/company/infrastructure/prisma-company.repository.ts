import { Injectable } from '@nestjs/common';
import type { Company as CompanyRow } from '../../../generated/prisma/client';
import { PrismaTransactionHost } from '../../../shared/infrastructure/prisma/transaction-host';
import type {
  CompanyRepository,
  CompanyUpdate,
  NewCompany,
  StoredCalendarToken,
} from '../application/ports/company.repository';
import type { Company } from '../domain/company';

function toCompany(row: CompanyRow): Company {
  return {
    id: row.id,
    userId: row.userId,
    tradeName: row.tradeName,
    activityStart: row.activityStart.toISOString().slice(0, 10),
    createdAt: row.createdAt,
    factorRTarget: row.factorRTarget.toNumber(),
    includeCppInPayroll: row.includeCppInPayroll,
    proLaboreDay: row.proLaboreDay,
    invoiceMode: row.invoiceMode,
    invoiceDay: row.invoiceDay,
    irrfDependents: row.irrfDependents,
    emailReminders: row.emailReminders,
  };
}

@Injectable()
export class PrismaCompanyRepository implements CompanyRepository {
  constructor(private readonly host: PrismaTransactionHost) {}

  async findById(id: string): Promise<Company | null> {
    const row = await this.host.client.company.findUnique({ where: { id } });
    return row ? toCompany(row) : null;
  }

  async findByUserId(userId: string): Promise<Company | null> {
    const row = await this.host.client.company.findUnique({ where: { userId } });
    return row ? toCompany(row) : null;
  }

  async create(company: NewCompany): Promise<Company> {
    const { activityStart, ...rest } = company;
    return toCompany(
      await this.host.client.company.create({
        data: { ...rest, activityStart: new Date(`${activityStart}T00:00:00Z`) },
      }),
    );
  }

  async update(id: string, patch: CompanyUpdate): Promise<Company> {
    return toCompany(await this.host.client.company.update({ where: { id }, data: patch }));
  }

  async findWithEmailReminders(): Promise<Company[]> {
    const rows = await this.host.client.company.findMany({
      where: { emailReminders: true },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toCompany);
  }

  async findByCalendarTokenHash(hash: string): Promise<Company | null> {
    const row = await this.host.client.company.findUnique({ where: { calendarTokenHash: hash } });
    return row ? toCompany(row) : null;
  }

  async findCalendarToken(id: string): Promise<string | null> {
    const row = await this.host.client.company.findUnique({
      where: { id },
      select: { calendarTokenEncrypted: true },
    });
    return row?.calendarTokenEncrypted ?? null;
  }

  async setCalendarToken(id: string, token: StoredCalendarToken): Promise<void> {
    await this.host.client.company.update({
      where: { id },
      data: { calendarTokenHash: token.hash, calendarTokenEncrypted: token.encrypted },
    });
  }
}
