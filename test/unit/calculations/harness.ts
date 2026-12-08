import { AssertMonthOpen } from '../../../src/modules/bookkeeping/application/assert-month-open.use-case';
import { CloseMonthlyRecord } from '../../../src/modules/bookkeeping/application/close-monthly-record.use-case';
import { MarkProLaborePaid } from '../../../src/modules/bookkeeping/application/mark-pro-labore-paid.use-case';
import { ResolveMonthlyRecords } from '../../../src/modules/bookkeeping/application/resolve-monthly-records.use-case';
import { emptyRecord } from '../../../src/modules/bookkeeping/domain/monthly-record';
import { AssessMonth } from '../../../src/modules/calculations/application/assess-month.use-case';
import { CloseMonth } from '../../../src/modules/calculations/application/close-month.use-case';
import { GetClosing } from '../../../src/modules/calculations/application/get-closing.use-case';
import { GetDashboard } from '../../../src/modules/calculations/application/get-dashboard.use-case';
import { GetProLabore } from '../../../src/modules/calculations/application/get-pro-labore.use-case';
import { PayProLabore } from '../../../src/modules/calculations/application/pay-pro-labore.use-case';
import { GetCompany } from '../../../src/modules/company/application/get-company.use-case';
import {
  DEFAULT_SETTINGS,
  type CompanySettings,
} from '../../../src/modules/company/domain/company';
import { GetDueDate } from '../../../src/modules/deadlines/application/get-due-date.use-case';
import { ListDeadlines } from '../../../src/modules/deadlines/application/list-deadlines.use-case';
import { ListTrackedDeadlines } from '../../../src/modules/deadlines/application/list-tracked-deadlines.use-case';
import { MarkObligationDone } from '../../../src/modules/deadlines/application/mark-obligation-done.use-case';
import { ForecastRevenue } from '../../../src/modules/invoices/application/forecast-revenue.use-case';
import { GetInvoiceChecklist } from '../../../src/modules/invoices/application/get-invoice-checklist.use-case';
import { OpenPatientMonth } from '../../../src/modules/invoices/application/open-patient-month.use-case';
import { ListPatients } from '../../../src/modules/patients/application/list-patients.use-case';
import { RegisterPatient } from '../../../src/modules/patients/application/register-patient.use-case';
import type { CompanyRef } from '../../../src/shared/application/company-ref';
import { InMemoryMonthlyRecordRepository } from '../../fakes/bookkeeping';
import { RecordingAuditLog } from '../../fakes/calculations';
import { InMemoryCompanyRepository } from '../../fakes/company';
import { InMemoryObligationStatusRepository } from '../../fakes/deadlines';
import { FakeClock } from '../../fakes/fake-clock';
import { InMemoryPatientMonthRepository } from '../../fakes/invoices';
import { InMemoryPatientRepository } from '../../fakes/patients';
import { InlineUnitOfWork } from '../../fakes/unit-of-work';

/** Months before December 2026 behind the screens of the canvas, in R$: [revenue, pró-labore]. */
const HISTORY: readonly (readonly [string, number, number])[] = [
  ['2025-12', 10_000, 2_800],
  ['2026-01', 9_200, 2_700],
  ['2026-02', 9_800, 2_600],
  ['2026-03', 10_400, 2_800],
  ['2026-04', 10_000, 2_800],
  ['2026-05', 9_600, 2_700],
  ['2026-06', 10_200, 2_800],
  ['2026-07', 10_000, 2_800],
  ['2026-08', 9_400, 2_700],
  ['2026-09', 10_600, 3_000],
  ['2026-10', 10_200, 2_900],
  ['2026-11', 10_600, 3_000],
];

/**
 * Every calculation use case over in-memory fakes, for the user of the
 * December 2026 screens: the history above and two patients whose sessions
 * forecast R$ 11,200 (16 × R$ 400 + 12 × R$ 400).
 */
export async function decemberScreen(settings: Partial<CompanySettings> = {}) {
  const clock = new FakeClock();
  const companies = new InMemoryCompanyRepository();
  const patients = new InMemoryPatientRepository();
  const patientMonths = new InMemoryPatientMonthRepository(patients);
  const records = new InMemoryMonthlyRecordRepository();
  const obligations = new InMemoryObligationStatusRepository();
  const audit = new RecordingAuditLog();
  const uow = new InlineUnitOfWork();

  const created = await companies.create({
    userId: 'user-1',
    tradeName: 'Consultório Ana',
    activityStart: '2024-03-01',
    createdAt: clock.now(),
    ...DEFAULT_SETTINGS,
    ...settings,
  });
  const company: CompanyRef = { id: created.id, activityStartMonth: '2024-03' };
  await records.addMany(
    HISTORY.map(([month, revenue, proLabore]) => ({
      ...emptyRecord(company.id, month),
      revenueCents: revenue * 100,
      proLaboreCents: proLabore * 100,
    })),
  );
  const register = new RegisterPatient(patients);
  for (const nickname of ['Ana', 'Bia']) {
    await register.execute(company.id, {
      nickname,
      sessionFeeCents: 40_000,
      defaultSessionsPerMonth: nickname === 'Ana' ? 16 : 12,
    });
  }

  const listPatients = new ListPatients(patients);
  const resolve = new ResolveMonthlyRecords(
    records,
    new ForecastRevenue(patientMonths, listPatients),
    clock,
  );
  const assess = new AssessMonth(new GetCompany(companies), resolve);
  const monthOpen = new AssertMonthOpen(records);
  const dueDate = new GetDueDate();
  const listDeadlines = new ListDeadlines(obligations);
  const checklist = new GetInvoiceChecklist(patientMonths, listPatients);
  const getProLabore = new GetProLabore(assess, dueDate, clock);
  const getClosing = new GetClosing(assess, checklist, clock);

  return {
    company,
    clock,
    companies,
    patientMonths,
    records,
    obligations,
    audit,
    uow,
    checklist,
    assess,
    getProLabore,
    getClosing,
    payProLabore: new PayProLabore(
      assess,
      monthOpen,
      new MarkProLaborePaid(records),
      new MarkObligationDone(obligations),
      dueDate,
      audit,
      uow,
      getProLabore,
      clock,
    ),
    closeMonth: new CloseMonth(
      monthOpen,
      new OpenPatientMonth(patientMonths, listPatients),
      new CloseMonthlyRecord(records, resolve),
      getClosing,
      uow,
      clock,
    ),
    getDashboard: new GetDashboard(
      assess,
      resolve,
      listDeadlines,
      new ListTrackedDeadlines(listDeadlines),
      clock,
    ),
  };
}
