import { Body, Controller, Delete, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthContext } from '../../../shared/application/auth-context';
import {
  AllowMfaPending,
  ApiSession,
  CurrentAuth,
} from '../../../shared/presentation/auth/auth.decorators';
import { ApiZodBody, ZodValidationPipe } from '../../../shared/presentation/zod';
import { DisableTotp } from '../application/disable-totp.use-case';
import { EnableTotp } from '../application/enable-totp.use-case';
import { SetupTotp } from '../application/setup-totp.use-case';
import { VerifyTotpLogin } from '../application/verify-totp-login.use-case';

/** A 6-digit TOTP code or a recovery code (XXXXX-XXXXX). */
const codeSchema = z.object({ code: z.string().trim().min(6).max(16) });
type CodeBody = z.infer<typeof codeSchema>;

@ApiTags('auth')
@ApiSession()
@Controller('auth/totp')
export class TotpController {
  constructor(
    private readonly setupTotp: SetupTotp,
    private readonly enableTotp: EnableTotp,
    private readonly verifyLogin: VerifyTotpLogin,
    private readonly disableTotp: DisableTotp,
  ) {}

  @Post('setup')
  @HttpCode(200)
  setup(@CurrentAuth() auth: AuthContext) {
    return this.setupTotp.execute(auth.userId);
  }

  @Post('enable')
  @HttpCode(200)
  @ApiZodBody(codeSchema)
  enable(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(codeSchema)) body: CodeBody,
  ) {
    return this.enableTotp.execute(auth.userId, body.code);
  }

  @AllowMfaPending()
  @Post('verify')
  @HttpCode(200)
  @ApiZodBody(codeSchema)
  async verify(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(codeSchema)) body: CodeBody,
  ): Promise<{ status: 'ok' }> {
    await this.verifyLogin.execute(auth, body.code);
    return { status: 'ok' };
  }

  @Delete()
  @HttpCode(204)
  @ApiZodBody(codeSchema)
  async disable(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(codeSchema)) body: CodeBody,
  ): Promise<void> {
    await this.disableTotp.execute(auth.userId, body.code);
  }
}
