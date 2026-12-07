import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiSession, CurrentAuth } from '../shared/presentation/auth/auth.decorators';
import type { AuthContext } from '../shared/application/auth-context';
import { ApiZodBody, ZodValidationPipe } from '../shared/presentation/zod';
import { CurrentCompany, RequireCompany, type CompanyContext } from './company.guard';
import {
  onboardingSchema,
  settingsSchema,
  type OnboardingInput,
  type SettingsInput,
} from './company.schemas';
import { CompanyService } from './company.service';

@ApiTags('company')
@ApiSession()
@Controller()
export class CompanyController {
  constructor(private readonly companies: CompanyService) {}

  /** First access: company, accepted terms and the previous months (PRD RF-01). */
  @Post('onboarding')
  @ApiZodBody(onboardingSchema)
  onboard(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(onboardingSchema)) body: OnboardingInput,
  ) {
    return this.companies.onboard(auth.userId, body);
  }

  @RequireCompany()
  @Get('company')
  get(@CurrentCompany() company: CompanyContext) {
    return this.companies.get(company.id);
  }

  @RequireCompany()
  @Patch('company')
  @ApiZodBody(settingsSchema)
  update(
    @CurrentCompany() company: CompanyContext,
    @Body(new ZodValidationPipe(settingsSchema)) body: SettingsInput,
  ) {
    return this.companies.update(company.id, body);
  }
}
