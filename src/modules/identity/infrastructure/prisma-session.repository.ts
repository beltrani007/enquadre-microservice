import { Injectable } from '@nestjs/common';
import { PrismaTransactionHost } from '../../../shared/infrastructure/prisma/transaction-host';
import type {
  NewSession,
  SessionRepository,
  StoredSession,
} from '../application/ports/session.repository';

@Injectable()
export class PrismaSessionRepository implements SessionRepository {
  constructor(private readonly host: PrismaTransactionHost) {}

  async create(session: NewSession): Promise<void> {
    await this.host.client.session.create({ data: session });
  }

  async findByTokenHash(tokenHash: string): Promise<StoredSession | null> {
    const row = await this.host.client.session.findUnique({
      where: { tokenHash },
      include: { user: { select: { email: true } } },
    });
    if (!row) return null;
    return {
      id: row.id,
      userId: row.userId,
      email: row.user.email,
      mfaPending: row.mfaPending,
      expiresAt: row.expiresAt,
      lastUsedAt: row.lastUsedAt,
      createdAt: row.createdAt,
    };
  }

  async renew(id: string, lastUsedAt: Date, expiresAt: Date): Promise<void> {
    await this.host.client.session.updateMany({ where: { id }, data: { lastUsedAt, expiresAt } });
  }

  async completeMfa(id: string): Promise<void> {
    await this.host.client.session.updateMany({ where: { id }, data: { mfaPending: false } });
  }

  async recordMfaFailure(id: string): Promise<number> {
    const session = await this.host.client.session.update({
      where: { id },
      data: { mfaFailures: { increment: 1 } },
      select: { mfaFailures: true },
    });
    return session.mfaFailures;
  }

  async delete(id: string): Promise<void> {
    await this.host.client.session.deleteMany({ where: { id } });
  }
}
