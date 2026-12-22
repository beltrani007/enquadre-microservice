import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniqueEmail } from './helpers/database';
import { createPatient, createTestApp, onboardedUser, type TestApp } from './helpers/app';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

interface Checklist {
  month: string;
  totalCents: number;
  pendingInvoices: number;
  pendingReceipts: number;
  items: {
    patientId: string;
    name: string;
    documentType: string;
    sessions: number;
    sessionFeeCents: number;
    totalCents: number;
    invoiceIssuedAt: string | null;
    invoiceNumber: string | null;
    receiptIssuedAt: string | null;
  }[];
}

async function setup() {
  const cookie = await onboardedUser(t, uniqueEmail());
  const ana = await createPatient(t, cookie, {
    name: 'Ana',
    sessionFeeCents: 20_000,
    defaultSessionsPerMonth: 4,
    documentType: 'nfse_receipt',
  });
  const bia = await createPatient(t, cookie, {
    name: 'Bia',
    sessionFeeCents: 25_000,
    defaultSessionsPerMonth: 2,
  });
  const caio = await createPatient(t, cookie, {
    name: 'Caio',
    sessionFeeCents: 30_000,
    defaultSessionsPerMonth: 4,
  });
  await request(t.server)
    .patch(`/v1/patients/${caio.id}`)
    .set('Cookie', cookie)
    .send({ status: 'paused' })
    .expect(200);
  return { cookie, ana, bia, caio };
}

const checklist = async (cookie: string, month = '2026-12') =>
  (await request(t.server).get(`/v1/invoices/${month}`).set('Cookie', cookie).expect(200))
    .body as Checklist;

describe('monthly invoice checklist (PRD RF-10)', () => {
  it('opens the month with the active patients and their defaults', async () => {
    const { cookie } = await setup();

    const list = await checklist(cookie);

    expect(list).toMatchObject({
      month: '2026-12',
      totalCents: 130_000,
      pendingInvoices: 2,
      pendingReceipts: 1,
    });
    expect(
      list.items.map((i) => [i.name, i.sessions, i.sessionFeeCents, i.totalCents, i.documentType]),
    ).toEqual([
      ['Ana', 4, 20_000, 80_000, 'nfse_receipt'],
      ['Bia', 2, 25_000, 50_000, 'nfse'],
    ]);
  });

  it('keeps the fee of the month when the patient fee changes, and adds new patients', async () => {
    const { cookie, ana } = await setup();
    await checklist(cookie);

    await request(t.server)
      .patch(`/v1/patients/${ana.id}`)
      .set('Cookie', cookie)
      .send({ sessionFeeCents: 30_000 })
      .expect(200);
    await createPatient(t, cookie, {
      name: 'Davi',
      sessionFeeCents: 10_000,
      defaultSessionsPerMonth: 1,
    });
    const list = await checklist(cookie);

    expect(list.items.map((i) => [i.name, i.sessionFeeCents])).toEqual([
      ['Ana', 20_000],
      ['Bia', 25_000],
      ['Davi', 10_000],
    ]);
  });

  it('edits sessions and marks invoices and receipts as issued', async () => {
    const { cookie, ana, bia } = await setup();
    await checklist(cookie);

    await request(t.server)
      .patch(`/v1/invoices/2026-12/${ana.id}`)
      .set('Cookie', cookie)
      .send({ sessions: 5 })
      .expect(200);
    const issued = await request(t.server)
      .patch(`/v1/invoices/2026-12/${ana.id}`)
      .set('Cookie', cookie)
      .send({ invoiceIssued: true, receiptIssued: true })
      .expect(200);
    expect(issued.body).toMatchObject({
      sessions: 5,
      totalCents: 100_000,
      invoiceIssuedAt: t.clock.now().toISOString(),
      receiptIssuedAt: t.clock.now().toISOString(),
    });

    let list = await checklist(cookie);
    expect(list).toMatchObject({ totalCents: 150_000, pendingInvoices: 1, pendingReceipts: 0 });

    await request(t.server)
      .patch(`/v1/invoices/2026-12/${ana.id}`)
      .set('Cookie', cookie)
      .send({ invoiceIssued: false })
      .expect(200);
    await request(t.server)
      .patch(`/v1/invoices/2026-12/${bia.id}`)
      .set('Cookie', cookie)
      .send({ sessions: 0 })
      .expect(200);
    list = await checklist(cookie);
    expect(list).toMatchObject({ pendingInvoices: 1 });
  });

  it('keeps the number of the NFS-e with the invoice, and drops it when unticked', async () => {
    const { cookie, bia } = await setup();

    const issued = await request(t.server)
      .patch(`/v1/invoices/2026-12/${bia.id}`)
      .set('Cookie', cookie)
      .send({ invoiceIssued: true, invoiceNumber: ' 000123 ' })
      .expect(200);
    expect(issued.body).toMatchObject({ invoiceNumber: '000123' });
    expect((await checklist(cookie)).items.find((i) => i.patientId === bia.id)).toMatchObject({
      invoiceNumber: '000123',
    });

    const unticked = await request(t.server)
      .patch(`/v1/invoices/2026-12/${bia.id}`)
      .set('Cookie', cookie)
      .send({ invoiceIssued: false })
      .expect(200);
    expect(unticked.body).toMatchObject({ invoiceIssuedAt: null, invoiceNumber: null });
    for (const invoiceNumber of ['', 'x'.repeat(31), '12 34', '<b>1</b>']) {
      await request(t.server)
        .patch(`/v1/invoices/2026-12/${bia.id}`)
        .set('Cookie', cookie)
        .send({ invoiceIssued: true, invoiceNumber })
        .expect(400);
    }
  });

  it('lists a patient from the month the treatment starts', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    await createPatient(t, cookie, {
      name: 'Lucas',
      startDate: '2027-01-10',
      sessionFeeCents: 28_000,
      defaultSessionsPerMonth: 4,
    });

    const december = await request(t.server)
      .get('/v1/invoices/2026-12')
      .set('Cookie', cookie)
      .expect(200);
    // No browser or proxy may keep a page with patient names.
    expect(december.headers['cache-control']).toBe('no-store');
    expect((december.body as Checklist).items).toEqual([]);
    expect((await checklist(cookie, '2027-01')).items).toEqual([
      expect.objectContaining({ name: 'Lucas', sessions: 4 }),
    ]);
  });

  it('refuses a receipt for a patient who only needs the NFS-e', async () => {
    const { cookie, bia } = await setup();
    await checklist(cookie);
    const res = await request(t.server)
      .patch(`/v1/invoices/2026-12/${bia.id}`)
      .set('Cookie', cookie)
      .send({ receiptIssued: true })
      .expect(400);
    expect(res.body).toMatchObject({ code: 'receipt_not_required' });
  });

  it('answers 404 for a patient outside the month or the company', async () => {
    const { cookie, caio } = await setup();
    const other = await setup();
    await checklist(cookie);

    await request(t.server)
      .patch(`/v1/invoices/2026-12/${caio.id}`)
      .set('Cookie', cookie)
      .send({ sessions: 1 })
      .expect(404);
    await request(t.server)
      .patch(`/v1/invoices/2026-12/${other.ana.id}`)
      .set('Cookie', cookie)
      .send({ sessions: 1 })
      .expect(404);
  });

  it('accepts months from the activity start to next month', async () => {
    const { cookie } = await setup();
    await request(t.server).get('/v1/invoices/2027-01').set('Cookie', cookie).expect(200);
    for (const month of ['2027-02', '2024-02', '2026-13']) {
      await request(t.server).get(`/v1/invoices/${month}`).set('Cookie', cookie).expect(400);
    }
  });
});
