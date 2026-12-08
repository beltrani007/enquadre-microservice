import { Global, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { CIPHER } from './application/cipher';
import { CLOCK } from './application/clock';
import { TOKEN_GENERATOR } from './application/token-generator';
import { ENV } from './infrastructure/config/config.module';
import type { Env } from './infrastructure/config/env';
import { EncryptionService, parseEncryptionKeys } from './infrastructure/crypto/encryption.service';
import { RandomTokenGenerator } from './infrastructure/crypto/random-token-generator';
import { SystemClock } from './infrastructure/system-clock';
import { DomainErrorFilter } from './presentation/domain-error.filter';

/** Ports every module may use, bound to their adapters, and the DomainError → HTTP filter. */
@Global()
@Module({
  providers: [
    { provide: CLOCK, useClass: SystemClock },
    {
      provide: EncryptionService,
      inject: [ENV],
      useFactory: (env: Env) => new EncryptionService(parseEncryptionKeys(env.ENCRYPTION_KEYS)),
    },
    { provide: CIPHER, useExisting: EncryptionService },
    { provide: TOKEN_GENERATOR, useClass: RandomTokenGenerator },
    { provide: APP_FILTER, useClass: DomainErrorFilter },
  ],
  exports: [CLOCK, EncryptionService, CIPHER, TOKEN_GENERATOR],
})
export class SharedModule {}
