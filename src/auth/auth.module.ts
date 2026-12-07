import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionGuard } from './session.guard';
import { SessionsService } from './sessions.service';
import { TotpController } from './totp.controller';
import { TotpService } from './totp.service';

@Module({
  controllers: [AuthController, TotpController],
  providers: [
    AuthService,
    SessionsService,
    TotpService,
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
  exports: [SessionsService],
})
export class AuthModule {}
