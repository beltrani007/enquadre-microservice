import type { Company } from '../domain/company';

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

export function presentCompany(company: Company): CompanyResponse {
  return {
    id: company.id,
    tradeName: company.tradeName,
    activityStart: company.activityStart,
    factorRTarget: company.factorRTarget,
    includeCppInPayroll: company.includeCppInPayroll,
    proLaboreDay: company.proLaboreDay,
    invoiceMode: company.invoiceMode,
    invoiceDay: company.invoiceDay,
    irrfDependents: company.irrfDependents,
    emailReminders: company.emailReminders,
  };
}
