import { Injectable } from '@nestjs/common';
import type { User as UserRow } from '../../../generated/prisma/client';
import { PrismaTransactionHost } from '../../../shared/infrastructure/prisma/transaction-host';
import type { UserProfile, UserRepository } from '../application/ports/user.repository';
import type { User } from '../domain/user';

function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    totpSecretEncrypted: row.totpSecretEncrypted,
    totpEnabledAt: row.totpEnabledAt,
    totpLastUsedStep: row.totpLastUsedStep,
    recoveryCodeHashes: row.recoveryCodeHashes,
  };
}

@Injectable()
export class PrismaUserRepository implements UserRepository {
  constructor(private readonly host: PrismaTransactionHost) {}

  async findById(id: string): Promise<User | null> {
    const row = await this.host.client.user.findUnique({ where: { id } });
    return row ? toUser(row) : null;
  }

  async findEmails(ids: readonly string[]): Promise<{ id: string; email: string }[]> {
    if (ids.length === 0) return [];
    return this.host.client.user.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, email: true },
    });
  }

  async findOrCreate(email: string): Promise<User> {
    return toUser(
      await this.host.client.user.upsert({ where: { email }, create: { email }, update: {} }),
    );
  }

  async profile(id: string): Promise<UserProfile | null> {
    const row = await this.host.client.user.findUnique({
      where: { id },
      select: { email: true, totpEnabledAt: true, company: { select: { id: true } } },
    });
    if (!row) return null;
    return {
      email: row.email,
      totpEnabled: row.totpEnabledAt !== null,
      hasCompany: row.company !== null,
    };
  }

  async startTotpSetup(id: string, secretEncrypted: string): Promise<void> {
    await this.host.client.user.update({
      where: { id },
      data: { totpSecretEncrypted: secretEncrypted },
    });
  }

  async enableTotp(
    id: string,
    totp: { enabledAt: Date; lastUsedStep: number; recoveryCodeHashes: string[] },
  ): Promise<void> {
    await this.host.client.user.update({
      where: { id },
      data: {
        totpEnabledAt: totp.enabledAt,
        totpLastUsedStep: totp.lastUsedStep,
        recoveryCodeHashes: totp.recoveryCodeHashes,
      },
    });
  }

  async spendTotpStep(id: string, step: number): Promise<boolean> {
    // Conditional update: a step is accepted once, even by concurrent requests.
    const spent = await this.host.client.user.updateMany({
      where: { id, OR: [{ totpLastUsedStep: null }, { totpLastUsedStep: { lt: step } }] },
      data: { totpLastUsedStep: step },
    });
    return spent.count === 1;
  }

  async spendRecoveryCode(id: string, hash: string): Promise<boolean> {
    const row = await this.host.client.user.findUnique({
      where: { id },
      select: { recoveryCodeHashes: true },
    });
    if (!row?.recoveryCodeHashes.includes(hash)) return false;
    // Conditional update, so two concurrent requests cannot spend the same code.
    const spent = await this.host.client.user.updateMany({
      where: { id, recoveryCodeHashes: { has: hash } },
      data: { recoveryCodeHashes: row.recoveryCodeHashes.filter((h) => h !== hash) },
    });
    return spent.count === 1;
  }

  async acceptTerms(id: string, version: string, acceptedAt: Date): Promise<void> {
    await this.host.client.user.update({
      where: { id },
      data: { termsVersion: version, termsAcceptedAt: acceptedAt },
    });
  }

  async disableTotp(id: string): Promise<void> {
    await this.host.client.user.update({
      where: { id },
      data: {
        totpEnabledAt: null,
        totpSecretEncrypted: null,
        totpLastUsedStep: null,
        recoveryCodeHashes: [],
      },
    });
  }
}
