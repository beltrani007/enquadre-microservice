import { describe, expect, it } from 'vitest';
import { ListPatients } from '../../../src/modules/patients/application/list-patients.use-case';
import { RegisterPatient } from '../../../src/modules/patients/application/register-patient.use-case';
import { UpdatePatient } from '../../../src/modules/patients/application/update-patient.use-case';
import { DomainError } from '../../../src/shared/domain/domain-error';
import { InMemoryPatientRepository } from '../../fakes/patients';

function patients() {
  const repository = new InMemoryPatientRepository();
  return {
    repository,
    list: new ListPatients(repository),
    register: new RegisterPatient(repository),
    update: new UpdatePatient(repository),
  };
}

const ana = { nickname: '  Ana  ', sessionFeeCents: 20_000, defaultSessionsPerMonth: 4 };

describe('RegisterPatient', () => {
  it('keeps the trimmed nickname and defaults the document to an NFS-e', async () => {
    const p = patients();

    expect(await p.register.execute('company-1', ana)).toEqual({
      id: expect.any(String),
      companyId: 'company-1',
      nickname: 'Ana',
      sessionFeeCents: 20_000,
      defaultSessionsPerMonth: 4,
      documentType: 'nfse',
      status: 'active',
    });
  });

  it.each([
    ['123.456.789-09', 'looks_like_cpf'],
    ['ana@example.test', 'looks_like_email'],
    ['   ', 'empty'],
  ])('refuses %s as a nickname (%s)', async (nickname, problem) => {
    await expect(patients().register.execute('company-1', { ...ana, nickname })).rejects.toEqual(
      new DomainError('invalid', 'invalid_nickname', { problem }),
    );
  });
});

describe('ListPatients', () => {
  it('filters by status and sorts by nickname, current patients by default', async () => {
    const p = patients();
    const bia = await p.register.execute('company-1', { ...ana, nickname: 'Bia' });
    await p.register.execute('company-1', { ...ana, nickname: 'Ágata' });
    const caio = await p.register.execute('company-1', { ...ana, nickname: 'Caio' });
    await p.register.execute('company-2', { ...ana, nickname: 'Outra' });
    await p.update.execute('company-1', bia.id, { status: 'paused' });
    await p.update.execute('company-1', caio.id, { status: 'archived' });

    const names = async (filter?: Parameters<ListPatients['execute']>[1]) =>
      (await p.list.execute('company-1', filter)).map((x) => x.nickname);
    expect(await names()).toEqual(['Ágata', 'Bia']);
    expect(await names('active')).toEqual(['Ágata']);
    expect(await names('archived')).toEqual(['Caio']);
    expect(await names('all')).toEqual(['Ágata', 'Bia', 'Caio']);
  });
});

describe('UpdatePatient', () => {
  it('validates a new nickname and answers not found for another company', async () => {
    const p = patients();
    const created = await p.register.execute('company-1', ana);

    expect(await p.update.execute('company-1', created.id, { nickname: ' A. ' })).toMatchObject({
      nickname: 'A.',
    });
    await expect(
      p.update.execute('company-1', created.id, { nickname: 'ana@example.test' }),
    ).rejects.toBeInstanceOf(DomainError);
    await expect(p.update.execute('company-2', created.id, { status: 'paused' })).rejects.toEqual(
      new DomainError('not_found', 'patient_not_found'),
    );
  });
});
