import {
  ForbiddenException,
  Injectable,
  UseGuards,
  applyDecorators,
  createParamDecorator,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../shared/presentation/auth/authenticated-request';
import { PrismaService } from '../shared/infrastructure/prisma/prisma.service';

export interface CompanyContext {
  id: string;
}

interface CompanyRequest extends AuthenticatedRequest {
  company?: CompanyContext;
}

/**
 * Resolves the company of the logged-in user. Company data is always read
 * through this id, never through an id sent by the client, so one user can
 * never reach another user's data.
 */
@Injectable()
export class CompanyGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<CompanyRequest>();
    if (!request.auth) throw new Error('CompanyGuard needs the SessionGuard to run first');
    const company = await this.prisma.company.findUnique({
      where: { userId: request.auth.userId },
      select: { id: true },
    });
    if (!company) {
      throw new ForbiddenException({ statusCode: 403, code: 'company_required' });
    }
    request.company = company;
    return true;
  }
}

/** Route that works on the user's company; answers 403 `company_required` before onboarding. */
export const RequireCompany = () => applyDecorators(UseGuards(CompanyGuard));

export const CurrentCompany = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): CompanyContext => {
    const company = ctx.switchToHttp().getRequest<CompanyRequest>().company;
    if (!company) throw new Error('CurrentCompany used on a route without @RequireCompany()');
    return company;
  },
);
