import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { IdentityModule } from '../identity/identity.module';
import { CompanyMonths } from './application/company-months';
import { FindCompanyOfUser } from './application/find-company-of-user.use-case';
import { GetCompany } from './application/get-company.use-case';
import { OnboardCompany } from './application/onboard-company.use-case';
import { COMPANY_REPOSITORY } from './application/ports/company.repository';
import { HISTORY_IMPORTER } from './application/ports/history-importer';
import { UpdateCompanySettings } from './application/update-company-settings.use-case';
import { PrismaCompanyRepository } from './infrastructure/prisma-company.repository';
import { PrismaHistoryImporter } from './infrastructure/prisma-history-importer';
import { CompanyAccessGuard } from './presentation/company-access.guard';
import { CompanyController } from './presentation/company.controller';

/** The user's company: onboarding, settings and which months a screen may touch. */
@Module({
  imports: [IdentityModule],
  controllers: [CompanyController],
  providers: [
    OnboardCompany,
    GetCompany,
    UpdateCompanySettings,
    FindCompanyOfUser,
    CompanyMonths,
    { provide: COMPANY_REPOSITORY, useClass: PrismaCompanyRepository },
    { provide: HISTORY_IMPORTER, useClass: PrismaHistoryImporter },
    // Registered after the identity module's SessionGuard, so it runs after it.
    { provide: APP_GUARD, useClass: CompanyAccessGuard },
  ],
  exports: [GetCompany, CompanyMonths],
})
export class CompanyModule {}
