import { Body, Controller, Delete, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiZodBody, ZodValidationPipe } from '../shared/presentation/zod';
import { AllowMfaPending, ApiSession, CurrentAuth } from './auth.decorators';
import type { AuthContext } from './auth.types';
import { TotpService } from './totp.service';

/** A 6-digit TOTP code or a recovery code (XXXXX-XXXXX). */
const codeSchema = z.object({ code: z.string().trim().min(6).max(16) });
type CodeBody = z.infer<typeof codeSchema>;

@ApiTags('auth')
@ApiSession()
@Controller('auth/totp')
export class TotpController {
  constructor(private readonly totp: TotpService) {}

  @Post('setup')
  @HttpCode(200)
  setup(@CurrentAuth() auth: AuthContext) {
    return this.totp.setup(auth);
  }

  @Post('enable')
  @HttpCode(200)
  @ApiZodBody(codeSchema)
  enable(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(codeSchema)) body: CodeBody,
  ) {
    return this.totp.enable(auth, body.code);
  }

  @AllowMfaPending()
  @Post('verify')
  @HttpCode(200)
  @ApiZodBody(codeSchema)
  async verify(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(codeSchema)) body: CodeBody,
  ): Promise<{ status: 'ok' }> {
    await this.totp.verifyLogin(auth, body.code);
    return { status: 'ok' };
  }

  @Delete()
  @HttpCode(204)
  @ApiZodBody(codeSchema)
  async disable(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(codeSchema)) body: CodeBody,
  ): Promise<void> {
    await this.totp.disable(auth, body.code);
  }
}
