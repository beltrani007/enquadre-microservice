import { Global, Module } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { ConsoleMailer } from './console.mailer';
import { InMemoryMailer } from './in-memory.mailer';
import { MAILER, type Mailer } from '../../application/mailer';

@Global()
@Module({
  providers: [
    {
      provide: MAILER,
      inject: [ENV],
      useFactory: (env: Env): Mailer =>
        env.MAIL_DRIVER === 'memory' ? new InMemoryMailer() : new ConsoleMailer(),
    },
  ],
  exports: [MAILER],
})
export class MailModule {}
