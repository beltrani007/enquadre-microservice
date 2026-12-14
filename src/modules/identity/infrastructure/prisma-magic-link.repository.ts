import { Injectable } from '@nestjs/common';
import { PrismaTransactionHost } from '../../../shared/infrastructure/prisma/transaction-host';
import type { MagicLinkRepository, NewMagicLink } from '../application/ports/magic-link.repository';

@Injectable()
export class PrismaMagicLinkRepository implements MagicLinkRepository {
  constructor(private readonly host: PrismaTransactionHost) {}

  async save(link: NewMagicLink): Promise<void> {
    await this.host.client.magicLinkToken.create({ data: link });
  }

  async countCreatedSince(email: string, since: Date): Promise<number> {
    return this.host.client.magicLinkToken.count({ where: { email, createdAt: { gt: since } } });
  }

  async consume(tokenHash: string, now: Date): Promise<string | null> {
    // Conditional update: the link is used once, even by concurrent requests.
    const consumed = await this.host.client.magicLinkToken.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (consumed.count !== 1) return null;
    const link = await this.host.client.magicLinkToken.findUniqueOrThrow({ where: { tokenHash } });
    return link.email;
  }
}
