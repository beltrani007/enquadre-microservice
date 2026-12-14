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
  readonly calendarTokens = new Map<string, { hash: string; encrypted: string }>();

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

  findWithEmailReminders(): Promise<Company[]> {
    return Promise.resolve(
      [...this.companies.values()].filter((c) => c.emailReminders).map((c) => structuredClone(c)),
    );
  }

  findByCalendarTokenHash(hash: string): Promise<Company | null> {
    const entry = [...this.calendarTokens.entries()].find(([, token]) => token.hash === hash);
    return entry ? this.findById(entry[0]) : Promise.resolve(null);
  }

  findCalendarToken(id: string): Promise<string | null> {
    return Promise.resolve(this.calendarTokens.get(id)?.encrypted ?? null);
  }

  setCalendarToken(id: string, token: { hash: string; encrypted: string }): Promise<void> {
    this.calendarTokens.set(id, { ...token });
    return Promise.resolve();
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
