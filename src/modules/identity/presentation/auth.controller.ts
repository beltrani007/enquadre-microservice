import { Body, Controller, Get, Headers, HttpCode, Inject, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthContext } from '../../../shared/application/auth-context';
import {
  AllowMfaPending,
  ApiSession,
  CurrentAuth,
  Public,
} from '../../../shared/presentation/auth/auth.decorators';
import { MagicLinkRateLimit } from '../../../shared/presentation/rate-limit/rate-limit.decorators';
import { ApiZodBody, ZodValidationPipe } from '../../../shared/presentation/zod';
import { GetProfile } from '../application/get-profile.use-case';
import { Logout } from '../application/logout.use-case';
import { RequestMagicLink } from '../application/request-magic-link.use-case';
import { VerifyMagicLink } from '../application/verify-magic-link.use-case';
import { HTTP_SESSION_OPTIONS, type HttpSessionOptions } from './http-session-options';
import { clearSessionCookie, sessionCookie } from './session-cookie';

const magicLinkSchema = z.object({ email: z.string().trim().max(254).pipe(z.email()) });
const verifySchema = z.object({ token: z.string().min(1).max(128) });

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly requestLink: RequestMagicLink,
    private readonly verifyLink: VerifyMagicLink,
    private readonly getProfile: GetProfile,
    private readonly logoutSession: Logout,
    @Inject(HTTP_SESSION_OPTIONS) private readonly options: HttpSessionOptions,
  ) {}

  @Public()
  @MagicLinkRateLimit()
  @Post('magic-link')
  @HttpCode(202)
  @ApiZodBody(magicLinkSchema)
  async requestMagicLink(
    @Body(new ZodValidationPipe(magicLinkSchema)) body: z.infer<typeof magicLinkSchema>,
  ): Promise<{ status: 'sent' }> {
    await this.requestLink.execute(body.email);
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
    const session = await this.verifyLink.execute(body.token, userAgent);
    res.setHeader(
      'Set-Cookie',
      sessionCookie(session.token, session.expiresAt, this.options.secureCookie),
    );
    return { mfaRequired: session.mfaRequired };
  }

  @ApiSession()
  @Get('me')
  me(@CurrentAuth() auth: AuthContext) {
    return this.getProfile.execute(auth.userId);
  }

  @ApiSession()
  @AllowMfaPending()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @CurrentAuth() auth: AuthContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.logoutSession.execute(auth.sessionId);
    res.setHeader('Set-Cookie', clearSessionCookie(this.options.secureCookie));
  }
}
