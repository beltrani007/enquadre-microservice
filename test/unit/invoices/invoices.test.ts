import { describe, expect, it } from 'vitest';
import { ForecastRevenue } from '../../../src/modules/invoices/application/forecast-revenue.use-case';
import { GetInvoiceChecklist } from '../../../src/modules/invoices/application/get-invoice-checklist.use-case';
import { OpenPatientMonth } from '../../../src/modules/invoices/application/open-patient-month.use-case';
import { UpdateChecklistItem } from '../../../src/modules/invoices/application/update-checklist-item.use-case';
import { ViewInvoiceChecklist } from '../../../src/modules/invoices/application/view-invoice-checklist.use-case';
import { ListPatients } from '../../../src/modules/patients/application/list-patients.use-case';
import { RegisterPatient } from '../../../src/modules/patients/application/register-patient.use-case';
import { UpdatePatient } from '../../../src/modules/patients/application/update-patient.use-case';
import type { CompanyRef } from '../../../src/shared/application/company-ref';
import { DomainError } from '../../../src/shared/domain/domain-error';
import { FakeClock } from '../../fakes/fake-clock';
import { FakeMonthLock, InMemoryPatientMonthRepository } from '../../fakes/invoices';
import { InMemoryPatientRepository } from '../../fakes/patients';

const company: CompanyRef = { id: 'company-1', activityStartMonth: '2025-03' };

async function invoices() {
  const patients = new InMemoryPatientRepository();
  const rows = new InMemoryPatientMonthRepository(patients);
  const lock = new FakeMonthLock();
  const clock = new FakeClock();
  const list = new ListPatients(patients);
  const register = new RegisterPatient(patients);
  const updatePatient = new UpdatePatient(patients);
  const open = new OpenPatientMonth(rows, list);
  const get = new GetInvoiceChecklist(rows, list);

  const ana = await register.execute(company.id, {
    nickname: 'Ana',
    sessionFeeCents: 20_000,
    defaultSessionsPerMonth: 4,
    documentType: 'nfse_receipt',
  });
  const bia = await register.execute(company.id, {
    nickname: 'Bia',
    sessionFeeCents: 25_000,
    defaultSessionsPerMonth: 2,
  });
  const caio = await register.execute(company.id, {
    nickname: 'Caio',
    sessionFeeCents: 30_000,
    defaultSessionsPerMonth: 4,
  });
  await updatePatient.execute(company.id, caio.id, { status: 'paused' });
  const other = await register.execute('company-2', {
    nickname: 'Outra',
    sessionFeeCents: 10_000,
    defaultSessionsPerMonth: 1,
  });

  return {
    rows,
    lock,
    clock,
    register,
    updatePatient,
    ana,
    bia,
    caio,
    other,
    open,
    get,
    view: new ViewInvoiceChecklist(open, get, clock),
    update: new UpdateChecklistItem(rows, lock, open, list, clock),
    forecast: new ForecastRevenue(rows, list),
  };
}

describe('ViewInvoiceChecklist', () => {
  it('opens the month with the active patients and their defaults', async () => {
    const i = await invoices();

    const list = await i.view.execute(company, '2026-12');

    expect(list).toMatchObject({
      month: '2026-12',
      totalCents: 130_000,
      pendingInvoices: 2,
      pendingReceipts: 1,
    });
    expect(
      list.items.map((x) => [x.nickname, x.sessions, x.sessionFeeCents, x.totalCents]),
    ).toEqual([
      ['Ana', 4, 20_000, 80_000],
      ['Bia', 2, 25_000, 50_000],
    ]);
    expect(i.rows.rows.size).toBe(2);
  });

  it('keeps the fee of an opened month and adds new patients', async () => {
    const i = await invoices();
    await i.view.execute(company, '2026-12');

    await i.updatePatient.execute(company.id, i.ana.id, { sessionFeeCents: 30_000 });
    await i.register.execute(company.id, {
      nickname: 'Davi',
      sessionFeeCents: 10_000,
      defaultSessionsPerMonth: 1,
    });
    const list = await i.view.execute(company, '2026-12');

    expect(list.items.map((x) => [x.nickname, x.sessionFeeCents])).toEqual([
      ['Ana', 20_000],
      ['Bia', 25_000],
      ['Davi', 10_000],
    ]);
  });

  it('accepts months from the activity start to next month', async () => {
    const i = await invoices();
    await expect(i.view.execute(company, '2027-01')).resolves.toBeDefined();
    await expect(i.view.execute(company, '2025-03')).resolves.toBeDefined();
    for (const month of ['2027-02', '2025-02']) {
      await expect(i.view.execute(company, month)).rejects.toEqual(
        new DomainError('invalid', 'month_out_of_range', {
          allowed: { from: '2025-03', to: '2027-01' },
        }),
      );
    }
  });
});

describe('GetInvoiceChecklist', () => {
  it('shows the month as it would open, without writing it', async () => {
    const i = await invoices();

    const list = await i.get.execute(company.id, '2026-12');

    expect(list.items.map((x) => x.nickname)).toEqual(['Ana', 'Bia']);
    expect(list.pendingInvoices).toBe(2);
    expect(i.rows.rows.size).toBe(0);
  });
});

describe('UpdateChecklistItem', () => {
  it('edits sessions and marks the invoice and the receipt as issued', async () => {
    const i = await invoices();

    await i.update.execute(company, '2026-12', i.ana.id, { sessions: 5 });
    const item = await i.update.execute(company, '2026-12', i.ana.id, {
      invoiceIssued: true,
      receiptIssued: true,
    });

    expect(item).toEqual({
      patientId: i.ana.id,
      nickname: 'Ana',
      documentType: 'nfse_receipt',
      sessions: 5,
      sessionFeeCents: 20_000,
      totalCents: 100_000,
      invoiceIssuedAt: i.clock.now(),
      receiptIssuedAt: i.clock.now(),
    });
    const unmarked = await i.update.execute(company, '2026-12', i.ana.id, {
      invoiceIssued: false,
    });
    expect(unmarked).toMatchObject({ invoiceIssuedAt: null, receiptIssuedAt: i.clock.now() });
  });

  it('keeps what another request wrote in the meantime', async () => {
    const i = await invoices();
    await i.view.execute(company, '2026-12');
    const issuedAt = new Date('2026-12-05T09:00:00Z');
    // The invoice is ticked in another tab between the read and the write of the sessions.
    i.rows.beforeWrite = () => {
      i.rows.beforeWrite = undefined;
      const row = i.rows.rows.get(`${i.ana.id}:2026-12`)!;
      i.rows.rows.set(`${i.ana.id}:2026-12`, { ...row, invoiceIssuedAt: issuedAt });
    };

    const item = await i.update.execute(company, '2026-12', i.ana.id, { sessions: 5 });

    expect(item).toMatchObject({ sessions: 5, invoiceIssuedAt: issuedAt });
    expect(i.rows.rows.get(`${i.ana.id}:2026-12`)).toMatchObject({
      sessions: 5,
      invoiceIssuedAt: issuedAt,
    });
  });

  it('refuses a receipt for a patient who only needs the NFS-e', async () => {
    const i = await invoices();
    await expect(
      i.update.execute(company, '2026-12', i.bia.id, { receiptIssued: true }),
    ).rejects.toEqual(new DomainError('invalid', 'receipt_not_required'));
  });

  it('answers not found for a paused patient and for another company', async () => {
    const i = await invoices();
    for (const id of [i.caio.id, i.other.id]) {
      await expect(i.update.execute(company, '2026-12', id, { sessions: 1 })).rejects.toEqual(
        new DomainError('not_found', 'patient_month_not_found'),
      );
    }
  });

  it('leaves a closed month untouched', async () => {
    const i = await invoices();
    await i.view.execute(company, '2026-12');
    i.lock.close(company.id, '2026-12');

    await expect(i.update.execute(company, '2026-12', i.ana.id, { sessions: 1 })).rejects.toEqual(
      new DomainError('conflict', 'month_closed'),
    );
    expect([...i.rows.rows.values()].map((r) => r.sessions)).toEqual([4, 2]);
  });

  it('checks the month range first', async () => {
    const i = await invoices();
    await expect(
      i.update.execute(company, '2027-02', i.ana.id, { sessions: 1 }),
    ).rejects.toMatchObject({ code: 'month_out_of_range' });
  });
});

describe('ForecastRevenue', () => {
  it('sums sessions × fee of the opened months', async () => {
    const i = await invoices();
    await i.open.execute(company.id, '2026-11');
    await i.update.execute(company, '2026-11', i.ana.id, { sessions: 5 });

    const revenue = await i.forecast.execute(company.id, ['2026-10', '2026-11']);

    expect([...revenue]).toEqual([['2026-11', 150_000]]);
  });

  it('counts the active patients not yet in the projected month, without opening it', async () => {
    const i = await invoices();
    await i.open.execute(company.id, '2026-12');
    await i.register.execute(company.id, {
      nickname: 'Davi',
      sessionFeeCents: 10_000,
      defaultSessionsPerMonth: 1,
    });

    const revenue = await i.forecast.execute(company.id, ['2026-11', '2026-12'], '2026-12');

    expect([...revenue]).toEqual([['2026-12', 140_000]]);
    expect(i.rows.rows.size).toBe(2);
  });
});
