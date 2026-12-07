import { Global, Module } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { CLOCK, SystemClock } from './clock';
import { EncryptionService, parseEncryptionKeys } from './crypto/encryption.service';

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
export class CommonModule {}
