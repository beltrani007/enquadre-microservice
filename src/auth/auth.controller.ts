import { Body, Controller, Get, Headers, HttpCode, Inject, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { ApiZodBody, ZodValidationPipe } from '../shared/presentation/zod';
import { ENV } from '../shared/infrastructure/config/config.module';
import type { Env } from '../shared/infrastructure/config/env';
import { AllowMfaPending, ApiSession, CurrentAuth, Public } from './auth.decorators';
import { AuthService } from './auth.service';
import type { AuthContext } from './auth.types';
import { clearSessionCookie, sessionCookie } from './session-cookie';
import { SessionsService } from './sessions.service';

const magicLinkSchema = z.object({ email: z.string().trim().max(254).pipe(z.email()) });
const verifySchema = z.object({ token: z.string().min(1).max(128) });

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @Post('magic-link')
  @HttpCode(202)
  @ApiZodBody(magicLinkSchema)
  async requestMagicLink(
    @Body(new ZodValidationPipe(magicLinkSchema)) body: z.infer<typeof magicLinkSchema>,
  ): Promise<{ status: 'sent' }> {
    await this.auth.requestMagicLink(body.email);
    return { status: 'sent' };
  }

  @Public()
  @Post('magic-link/verify')
  @HttpCode(200)
  @ApiZodBody(verifySchema)
  async verifyMagicLink(
    @Body(new ZodValidationPipe(verifySchema)) body: z.infer<typeof verifySchema>,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ mfaRequired: boolean }> {
    const session = await this.auth.verifyMagicLink(body.token, userAgent);
    res.setHeader('Set-Cookie', sessionCookie(session.token, session.expiresAt, this.secure));
    return { mfaRequired: session.mfaRequired };
  }

  @ApiSession()
  @Get('me')
  me(@CurrentAuth() auth: AuthContext) {
    return this.auth.me(auth.userId);
  }

  @ApiSession()
  @AllowMfaPending()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @CurrentAuth() auth: AuthContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.sessions.delete(auth.sessionId);
    res.setHeader('Set-Cookie', clearSessionCookie(this.secure));
  }

  private get secure(): boolean {
    return this.env.NODE_ENV === 'production';
  }
}
