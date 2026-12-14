import { Body, Controller, Delete, HttpCode, Inject, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import type { AuthContext } from '../../../shared/application/auth-context';
import { ApiSession, CurrentAuth } from '../../../shared/presentation/auth/auth.decorators';
import { ApiZodBody, ZodValidationPipe } from '../../../shared/presentation/zod';
import { DeleteAccount } from '../application/delete-account.use-case';
import { HTTP_SESSION_OPTIONS, type HttpSessionOptions } from './http-session-options';
import { clearSessionCookie } from './session-cookie';

/** A TOTP or recovery code; without it, the magic link login must be recent. */
const deleteSchema = z.object({ code: z.string().trim().min(1).max(32).optional() }).default({});

@ApiTags('account')
@ApiSession()
@Controller('account')
export class AccountController {
  constructor(
    private readonly deleteAccount: DeleteAccount,
    @Inject(HTTP_SESSION_OPTIONS) private readonly options: HttpSessionOptions,
  ) {}

  @Delete()
  @HttpCode(204)
  @ApiZodBody(deleteSchema)
  async delete(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(deleteSchema)) body: z.infer<typeof deleteSchema>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.deleteAccount.execute(auth, body.code);
    res.setHeader('Set-Cookie', clearSessionCookie(this.options.secureCookie));
  }
}
