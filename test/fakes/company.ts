import { randomUUID } from 'node:crypto';
import type {
  CompanyRepository,
  CompanyUpdate,
  NewCompany,
} from '../../src/modules/company/application/ports/company.repository';
import type {
  HistoryImporter,
  HistoryMonth,
} from '../../src/modules/company/application/ports/history-importer';
import type { Company } from '../../src/modules/company/domain/company';

export class InMemoryCompanyRepository implements CompanyRepository {
  readonly companies = new Map<string, Company>();

  findById(id: string): Promise<Company | null> {
    const company = this.companies.get(id);
    return Promise.resolve(company ? structuredClone(company) : null);
  }

  findByUserId(userId: string): Promise<Company | null> {
    const company = [...this.companies.values()].find((c) => c.userId === userId);
    return Promise.resolve(company ? structuredClone(company) : null);
  }

  create(company: NewCompany): Promise<Company> {
    const created: Company = { ...company, id: randomUUID() };
    this.companies.set(created.id, created);
    return Promise.resolve(structuredClone(created));
  }

  update(id: string, patch: CompanyUpdate): Promise<Company> {
    const company = this.companies.get(id);
    if (!company) throw new Error(`No company ${id}`);
    Object.assign(company, patch);
    return Promise.resolve(structuredClone(company));
  }
}

export class RecordingHistoryImporter implements HistoryImporter {
  readonly imported: { companyId: string; months: HistoryMonth[] }[] = [];

  import(companyId: string, months: HistoryMonth[]): Promise<void> {
    this.imported.push({ companyId, months });
    return Promise.resolve();
  }
}
