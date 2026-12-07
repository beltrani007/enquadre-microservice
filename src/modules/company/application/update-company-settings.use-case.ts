import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/domain/domain-error';
import { resolveInvoiceDay, type Company } from '../domain/company';
import {
  COMPANY_REPOSITORY,
  type CompanyRepository,
  type CompanyUpdate,
} from './ports/company.repository';

/** Settings screen; the invoice day stays consistent with the invoice mode. */
@Injectable()
export class UpdateCompanySettings {
  constructor(@Inject(COMPANY_REPOSITORY) private readonly companies: CompanyRepository) {}

  async execute(companyId: string, patch: CompanyUpdate): Promise<Company> {
    const current = await this.companies.findById(companyId);
    if (!current) throw new DomainError('not_found', 'company_not_found');
    const invoiceMode = patch.invoiceMode ?? current.invoiceMode;
    const invoiceDay = resolveInvoiceDay(
      invoiceMode,
      patch.invoiceDay !== undefined ? patch.invoiceDay : current.invoiceDay,
    );
    return this.companies.update(companyId, { ...patch, invoiceMode, invoiceDay });
  }
}
