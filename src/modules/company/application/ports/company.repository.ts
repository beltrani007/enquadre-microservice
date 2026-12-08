import type { Company, CompanySettings } from '../../domain/company';

export const COMPANY_REPOSITORY = Symbol('COMPANY_REPOSITORY');

export type NewCompany = Omit<Company, 'id'>;
export type CompanyUpdate = Partial<CompanySettings & Pick<Company, 'tradeName'>>;

export interface CompanyRepository {
  findById(id: string): Promise<Company | null>;
  findIdByUserId(userId: string): Promise<string | null>;
  create(company: NewCompany): Promise<Company>;
  update(id: string, patch: CompanyUpdate): Promise<Company>;
}
