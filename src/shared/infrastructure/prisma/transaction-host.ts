import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Prisma } from '../../../generated/prisma/client';
import type { UnitOfWork } from '../../application/unit-of-work';
import { PrismaService } from './prisma.service';

export type PrismaDb = PrismaService | Prisma.TransactionClient;

/**
 * Gives repositories the client of the current unit of work, or the plain
 * client outside one, so use cases never pass a transaction around.
 */
@Injectable()
export class PrismaTransactionHost {
  private readonly storage = new AsyncLocalStorage<Prisma.TransactionClient>();

  constructor(private readonly prisma: PrismaService) {}

  get client(): PrismaDb {
    return this.storage.getStore() ?? this.prisma;
  }

  /** Runs `work` in a transaction, or in the current one when there is one. */
  run<T>(work: () => Promise<T>): Promise<T> {
    if (this.storage.getStore()) return work();
    return this.prisma.$transaction((tx) => this.storage.run(tx, work));
  }
}

@Injectable()
export class PrismaUnitOfWork implements UnitOfWork {
  constructor(private readonly host: PrismaTransactionHost) {}

  run<T>(work: () => Promise<T>): Promise<T> {
    return this.host.run(work);
  }
}
