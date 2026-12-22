import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniqueEmail } from './helpers/database';
import { createTestApp, onboardedUser, type TestApp } from './helpers/app';

let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t.app.close();
});

const ana = {
  name: 'Ana P.',
  sessionFeeCents: 20_000,
  defaultSessionsPerMonth: 4,
  documentType: 'nfse_receipt',
};

const lucas = {
  name: 'Lucas Andrade',
  cpf: '123.456.789-09',
  startDate: '2026-12-01',
  frequency: 'weekly',
  sessionFeeCents: 28_000,
  defaultSessionsPerMonth: 4,
};

async function createPatient(cookie: string, body: object = ana) {
  const res = await request(t.server)
    .post('/v1/patients')
    .set('Cookie', cookie)
    .send(body)
    .expect(201);
  return res.body as { id: string };
}

describe('patients (PRD RF-09)', () => {
  it('creates a patient and keeps the name encrypted in the database', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());

    const res = await request(t.server)
      .post('/v1/patients')
      .set('Cookie', cookie)
      .send(ana)
      .expect(201);

    expect(res.body).toEqual({
      id: expect.any(String),
      name: 'Ana P.',
      cpfMasked: null,
      payer: null,
      startDate: null,
      frequency: null,
      sessionFeeCents: 20_000,
      defaultSessionsPerMonth: 4,
      documentType: 'nfse_receipt',
      status: 'active',
      erasedAt: null,
    });
    const stored = await t.prisma.patient.findUniqueOrThrow({
      where: { id: (res.body as { id: string }).id },
    });
    expect(stored.nameEncrypted).toMatch(/^v1\./);
    expect(stored.nameEncrypted).not.toContain('Ana');
  });

  it('defaults to NFS-e only', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const res = await request(t.server)
      .post('/v1/patients')
      .set('Cookie', cookie)
      .send({ name: 'J.M.', sessionFeeCents: 18_000, defaultSessionsPerMonth: 4 })
      .expect(201);
    expect(res.body).toMatchObject({ documentType: 'nfse' });
  });

  it.each([
    ['a CPF in the name', { ...ana, name: 'Ana 123.456.789-09' }, 'looks_like_cpf'],
    ['an e-mail in the name', { ...ana, name: 'ana@example.com' }, 'looks_like_email'],
    ['an empty name', { ...ana, name: '  ' }, 'empty'],
  ])('rejects %s', async (_, body, problem) => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const res = await request(t.server)
      .post('/v1/patients')
      .set('Cookie', cookie)
      .send(body)
      .expect(400);
    expect(res.body).toMatchObject({ code: 'invalid_name', problem });
  });

  it('keeps the invoice data encrypted and answers with the CPF masked', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());

    const res = await request(t.server)
      .post('/v1/patients')
      .set('Cookie', cookie)
      .send({ ...lucas, payer: { name: 'Maria Andrade', cpf: '529.982.247-25' } })
      .expect(201);

    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toMatchObject({
      name: 'Lucas Andrade',
      cpfMasked: '***.456.789-**',
      payer: { name: 'Maria Andrade', cpfMasked: '***.982.247-**' },
      startDate: '2026-12-01',
      frequency: 'weekly',
    });
    expect(res.text).not.toMatch(/12345678909|123\.456\.789-09|52998224725/);
    const stored = await t.prisma.patient.findUniqueOrThrow({
      where: { id: (res.body as { id: string }).id },
    });
    const row = JSON.stringify(stored);
    expect(stored.cpfEncrypted).toMatch(/^v1\./);
    expect(stored.payerEncrypted).toMatch(/^v1\./);
    for (const clear of ['Lucas', 'Maria', '12345678909', '52998224725', '456.789']) {
      expect(row).not.toContain(clear);
    }
  });

  it('gives the full name and CPF of who receives the invoice, only to the owner', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const other = await onboardedUser(t, uniqueEmail());
    const child = await createPatient(cookie, {
      ...lucas,
      payer: { name: 'Maria Andrade', cpf: '529.982.247-25' },
    });
    const adult = await createPatient(cookie, lucas);

    const res = await request(t.server)
      .get(`/v1/patients/${child.id}/invoice-recipient`)
      .set('Cookie', cookie)
      .expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ name: 'Maria Andrade', cpf: '52998224725', payer: true });
    const own = await request(t.server)
      .get(`/v1/patients/${adult.id}/invoice-recipient`)
      .set('Cookie', cookie)
      .expect(200);
    expect(own.body).toEqual({ name: 'Lucas Andrade', cpf: '12345678909', payer: false });
    await request(t.server)
      .get(`/v1/patients/${child.id}/invoice-recipient`)
      .set('Cookie', other)
      .expect(404);
  });

  it('changes or removes the CPF and the payer', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const { id } = await createPatient(cookie, {
      ...lucas,
      payer: { name: 'Maria Andrade', cpf: null },
    });

    const res = await request(t.server)
      .patch(`/v1/patients/${id}`)
      .set('Cookie', cookie)
      .send({ cpf: null, payer: null, frequency: 'biweekly' })
      .expect(200);

    expect(res.body).toMatchObject({ cpfMasked: null, payer: null, frequency: 'biweekly' });
  });

  it('never echoes a refused CPF back', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const res = await request(t.server)
      .post('/v1/patients')
      .set('Cookie', cookie)
      .send({ ...lucas, cpf: '987.654.321-99' })
      .expect(400);
    expect(res.body).toEqual({ statusCode: 400, code: 'invalid_cpf', field: 'cpf' });
  });

  it("erases a patient's personal data and keeps the months for the fiscal history", async () => {
    t.clock.set('2026-12-06T12:00:00Z');
    const cookie = await onboardedUser(t, uniqueEmail());
    const { id } = await createPatient(cookie, {
      ...lucas,
      payer: { name: 'Maria Andrade', cpf: '529.982.247-25' },
    });
    await request(t.server).get('/v1/invoices/2026-12').set('Cookie', cookie).expect(200);

    const res = await request(t.server)
      .delete(`/v1/patients/${id}/personal-data`)
      .set('Cookie', cookie)
      .expect(200);

    expect(res.body).toMatchObject({
      name: 'Paciente removido',
      cpfMasked: null,
      payer: null,
      status: 'archived',
      erasedAt: '2026-12-06T12:00:00.000Z',
    });
    const stored = await t.prisma.patient.findUniqueOrThrow({ where: { id } });
    expect(stored.cpfEncrypted).toBeNull();
    expect(stored.payerEncrypted).toBeNull();
    const checklist = await request(t.server)
      .get('/v1/invoices/2026-12')
      .set('Cookie', cookie)
      .expect(200);
    expect(checklist.body).toMatchObject({
      totalCents: 112_000,
      items: [expect.objectContaining({ name: 'Paciente removido', totalCents: 112_000 })],
    });
    await request(t.server)
      .get(`/v1/patients/${id}/invoice-recipient`)
      .set('Cookie', cookie)
      .expect(409);
    await request(t.server)
      .patch(`/v1/patients/${id}`)
      .set('Cookie', cookie)
      .send({ name: 'Lucas' })
      .expect(409);
  });

  it('rejects fees in reais and impossible session counts', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    for (const body of [
      { ...ana, sessionFeeCents: 200.5 },
      { ...ana, defaultSessionsPerMonth: 40 },
      { ...ana, cpf: '12345678900' },
      { ...ana, frequency: 'daily' },
      { ...ana, startDate: '01/12/2026' },
    ]) {
      await request(t.server).post('/v1/patients').set('Cookie', cookie).send(body).expect(400);
    }
  });

  it('lists active and paused patients by name, and archived ones on request', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const bia = await createPatient(cookie, { ...ana, name: 'Bia' });
    await createPatient(cookie, { ...ana, name: 'Ana' });
    const caio = await createPatient(cookie, { ...ana, name: 'Caio' });
    await request(t.server)
      .patch(`/v1/patients/${bia.id}`)
      .set('Cookie', cookie)
      .send({ status: 'paused' })
      .expect(200);
    await request(t.server)
      .patch(`/v1/patients/${caio.id}`)
      .set('Cookie', cookie)
      .send({ status: 'archived' })
      .expect(200);

    const current = await request(t.server).get('/v1/patients').set('Cookie', cookie).expect(200);
    expect(
      (current.body as { name: string; status: string }[]).map((p) => [p.name, p.status]),
    ).toEqual([
      ['Ana', 'active'],
      ['Bia', 'paused'],
    ]);
    const archived = await request(t.server)
      .get('/v1/patients?status=archived')
      .set('Cookie', cookie)
      .expect(200);
    expect((archived.body as { name: string }[]).map((p) => p.name)).toEqual(['Caio']);
  });

  it('updates a patient', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const { id } = await createPatient(cookie);

    const res = await request(t.server)
      .patch(`/v1/patients/${id}`)
      .set('Cookie', cookie)
      .send({ name: 'A.P.', sessionFeeCents: 22_000 })
      .expect(200);
    expect(res.body).toMatchObject({ id, name: 'A.P.', sessionFeeCents: 22_000 });
  });

  it("never reaches another user's patient", async () => {
    const owner = await onboardedUser(t, uniqueEmail());
    const other = await onboardedUser(t, uniqueEmail());
    const { id } = await createPatient(owner);

    await request(t.server)
      .patch(`/v1/patients/${id}`)
      .set('Cookie', other)
      .send({ status: 'archived' })
      .expect(404);
    const list = await request(t.server).get('/v1/patients').set('Cookie', other).expect(200);
    expect(list.body).toEqual([]);
    await request(t.server)
      .delete(`/v1/patients/${id}/personal-data`)
      .set('Cookie', other)
      .expect(404);
    await request(t.server)
      .patch('/v1/patients/not-a-uuid')
      .set('Cookie', owner)
      .send({})
      .expect(400);
  });
});
