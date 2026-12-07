import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthContext } from '../../../shared/application/auth-context';
import { ApiSession, CurrentAuth } from '../../../shared/presentation/auth/auth.decorators';
import {
  CurrentCompany,
  RequireCompany,
  type CompanyContext,
} from '../../../shared/presentation/company/company-context';
import { ApiZodBody, ZodValidationPipe } from '../../../shared/presentation/zod';
import { GetCompany } from '../application/get-company.use-case';
import { OnboardCompany } from '../application/onboard-company.use-case';
import { UpdateCompanySettings } from '../application/update-company-settings.use-case';
import { presentCompany, type CompanyResponse } from './company.presenter';
import {
  onboardingSchema,
  settingsSchema,
  type OnboardingInput,
  type SettingsInput,
} from './company.schemas';

@ApiTags('company')
@ApiSession()
@Controller()
export class CompanyController {
  constructor(
    private readonly onboardCompany: OnboardCompany,
    private readonly getCompany: GetCompany,
    private readonly updateSettings: UpdateCompanySettings,
  ) {}

  /** First access: company, accepted terms and the previous months (PRD RF-01). */
  @Post('onboarding')
  @ApiZodBody(onboardingSchema)
  async onboard(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(onboardingSchema)) body: OnboardingInput,
  ): Promise<CompanyResponse> {
    const history = body.history.map((m) => ({ ...m, actualDasCents: m.actualDasCents ?? null }));
    return presentCompany(await this.onboardCompany.execute(auth.userId, { ...body, history }));
  }

  @RequireCompany()
  @Get('company')
  async get(@CurrentCompany() company: CompanyContext): Promise<CompanyResponse> {
    return presentCompany(await this.getCompany.execute(company.id));
  }

  @RequireCompany()
  @Patch('company')
  @ApiZodBody(settingsSchema)
  async update(
    @CurrentCompany() company: CompanyContext,
    @Body(new ZodValidationPipe(settingsSchema)) body: SettingsInput,
  ): Promise<CompanyResponse> {
    return presentCompany(await this.updateSettings.execute(company.id, body));
  }
}
