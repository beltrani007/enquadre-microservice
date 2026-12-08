import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../shared/application/clock';
import { currentMonth } from '../shared/domain/time';
import type { Company } from '../generated/prisma/client';
import { PrismaService } from '../shared/infrastructure/prisma/prisma.service';
import type { OnboardingInput, SettingsInput } from './company.schemas';

export interface CompanyResponse {
  id: string;
  tradeName: string;
  activityStart: string;
  factorRTarget: number;
  includeCppInPayroll: boolean;
  proLaboreDay: number;
  invoiceMode: Company['invoiceMode'];
  invoiceDay: number | null;
  irrfDependents: number;
  emailReminders: boolean;
}

export function toCompanyResponse(company: Company): CompanyResponse {
  return {
    id: company.id,
    tradeName: company.tradeName,
    activityStart: company.activityStart.toISOString().slice(0, 10),
    factorRTarget: company.factorRTarget.toNumber(),
    includeCppInPayroll: company.includeCppInPayroll,
    proLaboreDay: company.proLaboreDay,
    invoiceMode: company.invoiceMode,
    invoiceDay: company.invoiceDay,
    irrfDependents: company.irrfDependents,
    emailReminders: company.emailReminders,
  };
}

/** The invoice day exists only in the fixed-day mode (PRD RF-11). */
function resolveInvoiceDay(
  mode: Company['invoiceMode'],
  day: number | null | undefined,
): number | null {
  if (mode !== 'fixed_day') return null;
  if (day == null) {
    throw new BadRequestException({ statusCode: 400, code: 'invoice_day_required' });
  }
  return day;
}

@Injectable()
export class CompanyService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** First access: the company, the accepted terms and the previous months, in one transaction. */
  async onboard(userId: string, input: OnboardingInput): Promise<CompanyResponse> {
    const now = this.clock.now();
    const thisMonth = currentMonth(now);
    const startMonth = input.activityStart.slice(0, 7);
    const invalid = input.history.filter((m) => m.month >= thisMonth || m.month < startMonth);
    if (invalid.length > 0) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'invalid_history_months',
        months: invalid.map((m) => m.month),
      });
    }
    const settings = input.settings ?? {};
    const invoiceMode = settings.invoiceMode ?? 'last_business_day';

    const existing = await this.prisma.company.count({ where: { userId } });
    if (existing > 0) throw new ConflictException({ statusCode: 409, code: 'already_onboarded' });

    const company = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { termsVersion: input.termsVersion, termsAcceptedAt: now },
      });
      return tx.company.create({
        data: {
          userId,
          tradeName: input.tradeName,
          // The app tracks deadlines from the month of the onboarding on.
          createdAt: now,
          activityStart: new Date(`${input.activityStart}T00:00:00Z`),
          ...settings,
          invoiceMode,
          invoiceDay: resolveInvoiceDay(invoiceMode, settings.invoiceDay),
          monthlyRecords: {
            create: input.history.map((m) => ({
              month: m.month,
              revenueCents: m.revenueCents,
              revenueSource: 'reported' as const,
              proLaboreCents: m.proLaboreCents,
              otherPayrollCents: m.otherPayrollCents,
              actualDasCents: m.actualDasCents ?? null,
            })),
          },
        },
      });
    });
    return toCompanyResponse(company);
  }

  async get(companyId: string): Promise<CompanyResponse> {
    return toCompanyResponse(
      await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } }),
    );
  }

  async update(companyId: string, patch: SettingsInput): Promise<CompanyResponse> {
    const current = await this.prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    const invoiceMode = patch.invoiceMode ?? current.invoiceMode;
    const invoiceDay = resolveInvoiceDay(
      invoiceMode,
      patch.invoiceDay !== undefined ? patch.invoiceDay : current.invoiceDay,
    );
    const company = await this.prisma.company.update({
      where: { id: companyId },
      data: { ...patch, invoiceMode, invoiceDay },
    });
    return toCompanyResponse(company);
  }
}
