import { SetMetadata, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { CompanyRef } from '../../application/company-ref';
import type { AuthenticatedRequest } from '../auth/authenticated-request';

export const REQUIRE_COMPANY = 'company:required';

export type CompanyContext = CompanyRef;

export interface CompanyRequest extends AuthenticatedRequest {
  company?: CompanyContext;
}

/**
 * Route that works on the user's company, resolved from the session and never
 * from an id sent by the client; answers 403 `company_required` before the onboarding.
 */
export const RequireCompany = () => SetMetadata(REQUIRE_COMPANY, true);

export const CurrentCompany = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): CompanyContext => {
    const company = ctx.switchToHttp().getRequest<CompanyRequest>().company;
    if (!company) throw new Error('CurrentCompany used on a route without @RequireCompany()');
    return company;
  },
);
