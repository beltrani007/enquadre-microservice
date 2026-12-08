import { describe, expect, it } from 'vitest';
import { AssertMonthOpen } from '../../../src/modules/bookkeeping/application/assert-month-open.use-case';
import { CloseMonthlyRecord } from '../../../src/modules/bookkeeping/application/close-monthly-record.use-case';
import { ImportHistory } from '../../../src/modules/bookkeeping/application/import-history.use-case';
import { ListMonthlyRecords } from '../../../src/modules/bookkeeping/application/list-monthly-records.use-case';
import { MarkProLaborePaid } from '../../../src/modules/bookkeeping/application/mark-pro-labore-paid.use-case';
import { ResolveMonthlyRecords } from '../../../src/modules/bookkeeping/application/resolve-monthly-records.use-case';
import { UpdateMonthlyRecord } from '../../../src/modules/bookkeeping/application/update-monthly-record.use-case';
import type { MonthlyRecord } from '../../../src/modules/bookkeeping/domain/monthly-record';
import { ForecastRevenue } from '../../../src/modules/invoices/application/forecast-revenue.use-case';
import { ListPatients } from '../../../src/modules/patients/application/list-patients.use-case';
import { RegisterPatient } from '../../../src/modules/patients/application/register-patient.use-case';
import type { CompanyRef } from '../../../src/shared/application/company-ref';
import { DomainError } from '../../../src/shared/domain/domain-error';
import { InMemoryMonthlyRecordRepository } from '../../fakes/bookkeeping';
import { FakeClock } from '../../fakes/fake-clock';
import { InMemoryPatientMonthRepository } from '../../fakes/invoices';
import { InMemoryPatientRepository } from '../../fakes/patients';

const company: CompanyRef = { id: 'company-1', activityStartMonth: '2025-03' };

function bookkeeping() {
  const patients = new InMemoryPatientRepository();
  const patientMonths = new InMemoryPatientMonthRepository(patients);
  const records = new InMemoryMonthlyRecordRepository();
  const clock = new FakeClock();
  const resolve = new ResolveMonthlyRecords(
    records,
    new ForecastRevenue(patientMonths, new ListPatients(patients)),
    clock,
  );
  const assertOpen = new AssertMonthOpen(records);
  return {
    records,
    patientMonths,
    register: new RegisterPatient(patients),
    resolve,
    assertOpen,
    list: new ListMonthlyRecords(resolve, clock),
    update: new UpdateMonthlyRecord(records, assertOpen, resolve, clock),
    importHistory: new ImportHistory(records),
    markPaid: new MarkProLaborePaid(records),
    close: new CloseMonthlyRecord(records, resolve),
  };
}

async function withPatients() {
  const b = bookkeeping();
  await b.register.execute(company.id, {
    nickname: 'Ana',
    sessionFeeCents: 20_000,
    defaultSessionsPerMonth: 4,
  });
  await b.register.execute(company.id, {
    nickname: 'Bia',
    sessionFeeCents: 25_000,
    defaultSessionsPerMonth: 2,
  });
  return b;
}

const record = (month: string, data: Partial<MonthlyRecord> = {}): MonthlyRecord => ({
  companyId: company.id,
  month,
  revenueCents: null,
  revenueSource: 'reported',
  proLaboreCents: null,
  otherPayrollCents: 0,
  actualDasCents: null,
  proLaborePaidAt: null,
  closedAt: null,
  ...data,
});

describe('ListMonthlyRecords', () => {
  it('lists the 12 months ending in the current one by default', async () => {
    const months = (await bookkeeping().list.execute(company)).map((r) => r.month);
    expect(months).toHaveLength(12);
    expect([months[0], months.at(-1)]).toEqual(['2026-01', '2026-12']);
  });

  it('shows months without data as empty', async () => {
    const [month] = await bookkeeping().list.execute(company, '2025-06', '2025-06');
    expect(month).toEqual({
      month: '2025-06',
      revenueCents: null,
      revenueSource: null,
      reportedRevenueCents: null,
      patientsRevenueCents: null,
      proLaboreCents: null,
      otherPayrollCents: 0,
      actualDasCents: null,
      proLaborePaidAt: null,
      closedAt: null,
    });
  });

  it.each([
    ['inverted', '2026-12', '2026-01'],
    ['longer than 36 months', '2023-01', '2026-12'],
  ])('rejects a range %s', async (_, from, to) => {
    await expect(bookkeeping().list.execute(company, from, to)).rejects.toEqual(
      new DomainError('invalid', 'invalid_range', { maxMonths: 36 }),
    );
  });
});

describe('ResolveMonthlyRecords', () => {
  it('forecasts the current month from the patients without opening it', async () => {
    const b = await withPatients();

    const [december] = await b.resolve.execute(company, ['2026-12']);

    expect(december).toMatchObject({
      revenueCents: 130_000,
      revenueSource: 'patients',
      reportedRevenueCents: null,
      patientsRevenueCents: 130_000,
    });
    expect(b.patientMonths.rows.size).toBe(0);
  });

  it('does not forecast past months that were never opened', async () => {
    const b = await withPatients();
    const [november] = await b.resolve.execute(company, ['2026-11']);
    expect(november).toMatchObject({ revenueCents: null, patientsRevenueCents: null });
  });

  it('keeps the revenue frozen in a closed month', async () => {
    const b = await withPatients();
    const closedAt = new Date('2026-12-05T10:00:00Z');
    b.records.put(record('2026-12', { revenueCents: 99_000, revenueSource: 'patients', closedAt }));

    const [december] = await b.resolve.execute(company, ['2026-12']);

    expect(december).toMatchObject({
      revenueCents: 99_000,
      revenueSource: 'patients',
      reportedRevenueCents: null,
      patientsRevenueCents: 130_000,
      closedAt,
    });
  });
});

describe('UpdateMonthlyRecord', () => {
  it('overrides the forecast and goes back to it', async () => {
    const b = await withPatients();

    const put = await b.update.execute(company, '2026-12', {
      revenueCents: 1_120_000,
      proLaboreCents: 314_000,
      otherPayrollCents: 5_000,
    });
    expect(put).toMatchObject({
      revenueCents: 1_120_000,
      revenueSource: 'reported',
      reportedRevenueCents: 1_120_000,
      patientsRevenueCents: 130_000,
      proLaboreCents: 314_000,
      otherPayrollCents: 5_000,
    });

    const back = await b.update.execute(company, '2026-12', { revenueCents: null });
    expect(back).toMatchObject({
      revenueCents: 130_000,
      revenueSource: 'patients',
      proLaboreCents: 314_000,
    });
  });

  it('corrects a past month and keeps what was not sent', async () => {
    const b = bookkeeping();
    b.records.put(record('2026-03', { revenueCents: 1_000_000, proLaboreCents: 280_000 }));

    const march = await b.update.execute(company, '2026-03', { actualDasCents: 63_000 });

    expect(march).toMatchObject({
      revenueCents: 1_000_000,
      proLaboreCents: 280_000,
      actualDasCents: 63_000,
    });
  });

  it('keeps what another request wrote in the meantime', async () => {
    const b = bookkeeping();
    const paidAt = new Date('2026-12-06T12:00:00Z');
    b.records.put(record('2026-11', { revenueCents: 1_000_000, proLaboreCents: 280_000 }));
    // The pró-labore is paid between the read and the write of the correction.
    b.records.beforeWrite = () => {
      b.records.beforeWrite = undefined;
      b.records.put(
        record('2026-11', {
          revenueCents: 1_000_000,
          proLaboreCents: 280_000,
          proLaborePaidAt: paidAt,
        }),
      );
    };

    await b.update.execute(company, '2026-11', { actualDasCents: 63_000 });

    expect(await b.records.find(company.id, '2026-11')).toEqual(
      record('2026-11', {
        revenueCents: 1_000_000,
        proLaboreCents: 280_000,
        actualDasCents: 63_000,
        proLaborePaidAt: paidAt,
      }),
    );
  });

  it.each(['2027-01', '2025-02'])('rejects %s, outside the activity', async (month) => {
    await expect(bookkeeping().update.execute(company, month, { revenueCents: 1 })).rejects.toEqual(
      new DomainError('invalid', 'month_out_of_range', {
        allowed: { from: '2025-03', to: '2026-12' },
      }),
    );
  });

  it('refuses to change a closed month', async () => {
    const b = bookkeeping();
    b.records.put(record('2026-11', { closedAt: new Date('2026-12-01T00:00:00Z') }));
    await expect(b.update.execute(company, '2026-11', { revenueCents: 1 })).rejects.toEqual(
      new DomainError('conflict', 'month_closed'),
    );
  });
});

describe('AssertMonthOpen', () => {
  it('passes for months without a record or not closed, and fails for closed ones', async () => {
    const b = bookkeeping();
    b.records.put(record('2026-10'));
    b.records.put(record('2026-11', { closedAt: new Date('2026-12-01T00:00:00Z') }));

    await expect(b.assertOpen.execute(company.id, '2026-09')).resolves.toBeUndefined();
    await expect(b.assertOpen.execute(company.id, '2026-10')).resolves.toBeUndefined();
    await expect(b.assertOpen.execute(company.id, '2026-11')).rejects.toEqual(
      new DomainError('conflict', 'month_closed'),
    );
    await expect(b.assertOpen.execute('company-2', '2026-11')).resolves.toBeUndefined();
  });
});

describe('ImportHistory', () => {
  it('stores the onboarding months as reported records', async () => {
    const b = bookkeeping();

    await b.importHistory.import(company.id, [
      {
        month: '2026-11',
        revenueCents: 1_000_000,
        proLaboreCents: 280_000,
        otherPayrollCents: 0,
        actualDasCents: null,
      },
    ]);

    expect(await b.records.find(company.id, '2026-11')).toEqual(
      record('2026-11', { revenueCents: 1_000_000, proLaboreCents: 280_000 }),
    );
  });
});

describe('MarkProLaborePaid', () => {
  it('records the amount and when it was paid, keeping the rest of the month', async () => {
    const b = bookkeeping();
    const paidAt = new Date('2026-12-06T12:00:00Z');
    b.records.put(record('2026-11', { revenueCents: 1_000_000, proLaboreCents: 280_000 }));

    await b.markPaid.execute(company.id, '2026-11', 290_000, paidAt);
    await b.markPaid.execute(company.id, '2026-12', 314_000, paidAt);

    expect(await b.records.find(company.id, '2026-11')).toEqual(
      record('2026-11', {
        revenueCents: 1_000_000,
        proLaboreCents: 290_000,
        proLaborePaidAt: paidAt,
      }),
    );
    expect(await b.records.find(company.id, '2026-12')).toEqual(
      record('2026-12', { proLaboreCents: 314_000, proLaborePaidAt: paidAt }),
    );
  });

  it('keeps a correction made between the read and the write', async () => {
    const b = bookkeeping();
    b.records.beforeWrite = () => {
      b.records.beforeWrite = undefined;
      b.records.put(record('2026-12', { actualDasCents: 63_000 }));
    };

    await b.markPaid.execute(company.id, '2026-12', 314_000, new Date('2026-12-06T12:00:00Z'));

    expect(await b.records.find(company.id, '2026-12')).toMatchObject({
      proLaboreCents: 314_000,
      actualDasCents: 63_000,
    });
  });
});

describe('CloseMonthlyRecord', () => {
  const closedAt = new Date('2026-12-06T12:00:00Z');

  it('freezes a revenue still forecast from the patients', async () => {
    const b = await withPatients();

    await b.close.execute(company, '2026-12', closedAt);

    expect(await b.records.find(company.id, '2026-12')).toEqual(
      record('2026-12', { revenueCents: 130_000, revenueSource: 'patients', closedAt }),
    );
  });

  it('keeps a reported revenue, and an empty month empty', async () => {
    const b = await withPatients();
    b.records.put(record('2026-11', { revenueCents: 1_000_000 }));

    await b.close.execute(company, '2026-11', closedAt);
    await b.close.execute(company, '2026-10', closedAt);

    expect(await b.records.find(company.id, '2026-11')).toEqual(
      record('2026-11', { revenueCents: 1_000_000, closedAt }),
    );
    expect(await b.records.find(company.id, '2026-10')).toEqual(record('2026-10', { closedAt }));
  });

  it('keeps a pró-labore paid between the read and the write', async () => {
    const b = await withPatients();
    const paidAt = new Date('2026-12-06T11:00:00Z');
    b.records.beforeWrite = () => {
      b.records.beforeWrite = undefined;
      b.records.put(record('2026-12', { proLaboreCents: 314_000, proLaborePaidAt: paidAt }));
    };

    await b.close.execute(company, '2026-12', closedAt);

    expect(await b.records.find(company.id, '2026-12')).toEqual(
      record('2026-12', {
        revenueCents: 130_000,
        revenueSource: 'patients',
        proLaboreCents: 314_000,
        proLaborePaidAt: paidAt,
        closedAt,
      }),
    );
  });

  it('refuses a month already closed', async () => {
    const b = await withPatients();
    await b.close.execute(company, '2026-12', closedAt);
    await expect(b.close.execute(company, '2026-12', closedAt)).rejects.toEqual(
      new DomainError('conflict', 'month_closed'),
    );
  });
});
