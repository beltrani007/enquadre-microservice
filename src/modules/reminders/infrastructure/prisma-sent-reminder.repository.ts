import { Injectable } from '@nestjs/common';
import { PrismaTransactionHost } from '../../../shared/infrastructure/prisma/transaction-host';
import type {
  CompanyReminderKey,
  SentReminderRepository,
} from '../application/ports/sent-reminder.repository';

const CHANNEL = 'email';

/** Rows per statement, well below Postgres's limit of 65,535 bound parameters. */
const CHUNK = 1_000;

function chunks<T>(items: readonly T[]): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) result.push(items.slice(i, i + CHUNK));
  return result;
}

@Injectable()
export class PrismaSentReminderRepository implements SentReminderRepository {
  constructor(private readonly host: PrismaTransactionHost) {}

  async claim(reminders: readonly CompanyReminderKey[], at: Date): Promise<CompanyReminderKey[]> {
    const claimed: CompanyReminderKey[] = [];
    for (const chunk of chunks(reminders)) {
      // INSERT ... ON CONFLICT DO NOTHING RETURNING: the primary key decides who sends.
      const rows = await this.host.client.sentReminder.createManyAndReturn({
        data: chunk.map((r) => ({ ...r, channel: CHANNEL, sentAt: at })),
        skipDuplicates: true,
        select: { companyId: true, type: true, reference: true, moment: true },
      });
      claimed.push(...rows);
    }
    return claimed;
  }

  async release(reminders: readonly CompanyReminderKey[]): Promise<void> {
    for (const chunk of chunks(reminders)) {
      await this.host.client.sentReminder.deleteMany({
        where: {
          channel: CHANNEL,
          OR: chunk.map((r) => ({
            companyId: r.companyId,
            type: r.type,
            reference: r.reference,
            moment: r.moment,
          })),
        },
      });
    }
  }
}
