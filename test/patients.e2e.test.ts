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
  nickname: 'Ana P.',
  sessionFeeCents: 20_000,
  defaultSessionsPerMonth: 4,
  documentType: 'nfse_receipt',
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
  it('creates a patient and keeps the nickname encrypted in the database', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());

    const res = await request(t.server)
      .post('/v1/patients')
      .set('Cookie', cookie)
      .send(ana)
      .expect(201);

    expect(res.body).toEqual({
      id: expect.any(String),
      nickname: 'Ana P.',
      sessionFeeCents: 20_000,
      defaultSessionsPerMonth: 4,
      documentType: 'nfse_receipt',
      status: 'active',
    });
    const stored = await t.prisma.patient.findUniqueOrThrow({
      where: { id: (res.body as { id: string }).id },
    });
    expect(stored.nicknameEncrypted).toMatch(/^v1\./);
    expect(stored.nicknameEncrypted).not.toContain('Ana');
  });

  it('defaults to NFS-e only', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const res = await request(t.server)
      .post('/v1/patients')
      .set('Cookie', cookie)
      .send({ nickname: 'J.M.', sessionFeeCents: 18_000, defaultSessionsPerMonth: 4 })
      .expect(201);
    expect(res.body).toMatchObject({ documentType: 'nfse' });
  });

  it.each([
    ['a CPF in the nickname', { ...ana, nickname: 'Ana 123.456.789-09' }, 'looks_like_cpf'],
    ['an e-mail in the nickname', { ...ana, nickname: 'ana@example.com' }, 'looks_like_email'],
    ['an empty nickname', { ...ana, nickname: '  ' }, 'empty'],
  ])('rejects %s', async (_, body, problem) => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const res = await request(t.server)
      .post('/v1/patients')
      .set('Cookie', cookie)
      .send(body)
      .expect(400);
    expect(res.body).toMatchObject({ code: 'invalid_nickname', problem });
  });

  it('rejects fees in reais and impossible session counts', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    for (const body of [
      { ...ana, sessionFeeCents: 200.5 },
      { ...ana, defaultSessionsPerMonth: 40 },
      { ...ana, cpf: '12345678909' },
    ]) {
      await request(t.server).post('/v1/patients').set('Cookie', cookie).send(body).expect(400);
    }
  });

  it('lists active and paused patients by nickname, and archived ones on request', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const bia = await createPatient(cookie, { ...ana, nickname: 'Bia' });
    await createPatient(cookie, { ...ana, nickname: 'Ana' });
    const caio = await createPatient(cookie, { ...ana, nickname: 'Caio' });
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
      (current.body as { nickname: string; status: string }[]).map((p) => [p.nickname, p.status]),
    ).toEqual([
      ['Ana', 'active'],
      ['Bia', 'paused'],
    ]);
    const archived = await request(t.server)
      .get('/v1/patients?status=archived')
      .set('Cookie', cookie)
      .expect(200);
    expect((archived.body as { nickname: string }[]).map((p) => p.nickname)).toEqual(['Caio']);
  });

  it('updates a patient', async () => {
    const cookie = await onboardedUser(t, uniqueEmail());
    const { id } = await createPatient(cookie);

    const res = await request(t.server)
      .patch(`/v1/patients/${id}`)
      .set('Cookie', cookie)
      .send({ nickname: 'A.P.', sessionFeeCents: 22_000 })
      .expect(200);
    expect(res.body).toMatchObject({ id, nickname: 'A.P.', sessionFeeCents: 22_000 });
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
      .patch('/v1/patients/not-a-uuid')
      .set('Cookie', owner)
      .send({})
      .expect(400);
  });
});
