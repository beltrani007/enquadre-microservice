import { Global, Module } from '@nestjs/common';
import { ENV } from './infrastructure/config/config.module';
import type { Env } from './infrastructure/config/env';
import { CLOCK } from './application/clock';
import { SystemClock } from './infrastructure/system-clock';
import { EncryptionService, parseEncryptionKeys } from './infrastructure/crypto/encryption.service';

@Global()
@Module({
  providers: [
    { provide: CLOCK, useClass: SystemClock },
    {
      provide: EncryptionService,
      inject: [ENV],
      useFactory: (env: Env) => new EncryptionService(parseEncryptionKeys(env.ENCRYPTION_KEYS)),
    },
  ],
  exports: [CLOCK, EncryptionService],
})
export class SharedModule {}
