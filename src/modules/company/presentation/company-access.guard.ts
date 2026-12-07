import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  REQUIRE_COMPANY,
  type CompanyRequest,
} from '../../../shared/presentation/company/company-context';
import { FindCompanyOfUser } from '../application/find-company-of-user.use-case';

/**
 * Global guard, after the session guard: routes marked @RequireCompany() get
 * the company of the logged-in user, so one user can never reach another's data.
 */
@Injectable()
export class CompanyAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly findCompany: FindCompanyOfUser,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (!this.reflector.getAllAndOverride<boolean>(REQUIRE_COMPANY, targets)) return true;

    const request = context.switchToHttp().getRequest<CompanyRequest>();
    if (!request.auth) throw new Error('CompanyAccessGuard needs the SessionGuard to run first');
    const company = await this.findCompany.execute(request.auth.userId);
    if (!company) throw new ForbiddenException({ statusCode: 403, code: 'company_required' });
    request.company = company;
    return true;
  }
}
