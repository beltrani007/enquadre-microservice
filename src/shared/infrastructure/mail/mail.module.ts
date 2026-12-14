import { Global, Module } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { ConsoleMailer } from './console.mailer';
import { InMemoryMailer } from './in-memory.mailer';
import { ResendMailer } from './resend.mailer';
import { MAILER, type Mailer } from '../../application/mailer';

@Global()
@Module({
  providers: [
    {
      provide: MAILER,
      inject: [ENV],
      useFactory: (env: Env): Mailer => createMailer(env),
    },
  ],
  exports: [MAILER],
})
export class MailModule {}

function createMailer(env: Env): Mailer {
  switch (env.MAIL_DRIVER) {
    case 'resend':
      // loadEnv guarantees the key with this driver.
      return new ResendMailer({ apiKey: env.RESEND_API_KEY ?? '', from: env.MAIL_FROM });
    case 'memory':
      return new InMemoryMailer();
    case 'console':
      return new ConsoleMailer();
  }
}
