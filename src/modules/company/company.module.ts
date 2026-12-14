import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BookkeepingModule } from '../bookkeeping/bookkeeping.module';
import { ImportHistory } from '../bookkeeping/application/import-history.use-case';
import { IdentityModule } from '../identity/identity.module';
import { FindCompanyByCalendarToken } from './application/find-company-by-calendar-token.use-case';
import { FindCompanyOfUser } from './application/find-company-of-user.use-case';
import { GetCalendarToken } from './application/get-calendar-token.use-case';
import { GetCompany } from './application/get-company.use-case';
import { ListCompaniesWithEmailReminders } from './application/list-companies-with-email-reminders.use-case';
import { OnboardCompany } from './application/onboard-company.use-case';
import { COMPANY_REPOSITORY } from './application/ports/company.repository';
import { HISTORY_IMPORTER } from './application/ports/history-importer';
import { RenewCalendarToken } from './application/renew-calendar-token.use-case';
import { UpdateCompanySettings } from './application/update-company-settings.use-case';
import { PrismaCompanyRepository } from './infrastructure/prisma-company.repository';
import { CompanyAccessGuard } from './presentation/company-access.guard';
import { CompanyController } from './presentation/company.controller';

/** The user's company: onboarding, settings and the calendar feed token. */
@Module({
  imports: [IdentityModule, BookkeepingModule],
  controllers: [CompanyController],
  providers: [
    OnboardCompany,
    GetCompany,
    UpdateCompanySettings,
    FindCompanyOfUser,
    GetCalendarToken,
    RenewCalendarToken,
    FindCompanyByCalendarToken,
    ListCompaniesWithEmailReminders,
    { provide: COMPANY_REPOSITORY, useClass: PrismaCompanyRepository },
    // The onboarding history goes to the bookkeeping, which owns the monthly records.
    { provide: HISTORY_IMPORTER, useExisting: ImportHistory },
    // Registered after the identity module's SessionGuard, so it runs after it.
    { provide: APP_GUARD, useClass: CompanyAccessGuard },
  ],
  exports: [
    GetCompany,
    GetCalendarToken,
    RenewCalendarToken,
    FindCompanyByCalendarToken,
    ListCompaniesWithEmailReminders,
  ],
})
export class CompanyModule {}
