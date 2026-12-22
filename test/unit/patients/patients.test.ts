import { describe, expect, it } from 'vitest';
import { ListPatients } from '../../../src/modules/patients/application/list-patients.use-case';
import { RegisterPatient } from '../../../src/modules/patients/application/register-patient.use-case';
import { UpdatePatient } from '../../../src/modules/patients/application/update-patient.use-case';
import { ErasePatientData } from '../../../src/modules/patients/application/erase-patient-data.use-case';
import { GetInvoiceRecipient } from '../../../src/modules/patients/application/get-invoice-recipient.use-case';
import { DomainError } from '../../../src/shared/domain/domain-error';
import { FakeClock } from '../../fakes/fake-clock';
import { InMemoryPatientRepository } from '../../fakes/patients';

const clock = new FakeClock(new Date('2026-12-06T12:00:00Z'));

function patients() {
  const repository = new InMemoryPatientRepository();
  return {
    repository,
    list: new ListPatients(repository),
    register: new RegisterPatient(repository),
    update: new UpdatePatient(repository),
    recipient: new GetInvoiceRecipient(repository),
    erase: new ErasePatientData(repository, clock),
  };
}

const ana = { name: '  Ana  ', sessionFeeCents: 20_000, defaultSessionsPerMonth: 4 };

describe('RegisterPatient', () => {
  it('keeps the trimmed name and defaults the document to an NFS-e', async () => {
    const p = patients();

    expect(await p.register.execute('company-1', ana)).toEqual({
      id: expect.any(String),
      companyId: 'company-1',
      name: 'Ana',
      sessionFeeCents: 20_000,
      defaultSessionsPerMonth: 4,
      documentType: 'nfse',
      status: 'active',
      cpf: null,
      payer: null,
      startDate: null,
      frequency: null,
      erasedAt: null,
    });
  });

  it('keeps the CPF digits, the payer, the start date and the frequency', async () => {
    const created = await patients().register.execute('company-1', {
      ...ana,
      cpf: '123.456.789-09',
      payer: { name: ' Maria Andrade ', cpf: '529.982.247-25' },
      startDate: '2026-12-01',
      frequency: 'weekly',
    });

    expect(created).toMatchObject({
      cpf: '12345678909',
      payer: { name: 'Maria Andrade', cpf: '52998224725' },
      startDate: '2026-12-01',
      frequency: 'weekly',
    });
  });

  it.each([
    [{ cpf: '123.456.789-00' }, new DomainError('invalid', 'invalid_cpf', { field: 'cpf' })],
    [
      { payer: { name: 'Maria', cpf: '111.111.111-11' } },
      new DomainError('invalid', 'invalid_cpf', { field: 'payer.cpf' }),
    ],
    [
      { payer: { name: 'maria@example.test', cpf: null } },
      new DomainError('invalid', 'invalid_name', {
        problem: 'looks_like_email',
        field: 'payer.name',
      }),
    ],
  ])('refuses %j', async (changes, error) => {
    await expect(patients().register.execute('company-1', { ...ana, ...changes })).rejects.toEqual(
      error,
    );
  });

  it.each([
    ['123.456.789-09', 'looks_like_cpf'],
    ['ana@example.test', 'looks_like_email'],
    ['   ', 'empty'],
  ])('refuses %s as a name (%s)', async (name, problem) => {
    await expect(patients().register.execute('company-1', { ...ana, name })).rejects.toEqual(
      new DomainError('invalid', 'invalid_name', { problem }),
    );
  });
});

describe('ListPatients', () => {
  it('filters by status and sorts by name, current patients by default', async () => {
    const p = patients();
    const bia = await p.register.execute('company-1', { ...ana, name: 'Bia' });
    await p.register.execute('company-1', { ...ana, name: 'Ágata' });
    const caio = await p.register.execute('company-1', { ...ana, name: 'Caio' });
    await p.register.execute('company-2', { ...ana, name: 'Outra' });
    await p.update.execute('company-1', bia.id, { status: 'paused' });
    await p.update.execute('company-1', caio.id, { status: 'archived' });

    const names = async (filter?: Parameters<ListPatients['execute']>[1]) =>
      (await p.list.execute('company-1', filter)).map((x) => x.name);
    expect(await names()).toEqual(['Ágata', 'Bia']);
    expect(await names('active')).toEqual(['Ágata']);
    expect(await names('archived')).toEqual(['Caio']);
    expect(await names('all')).toEqual(['Ágata', 'Bia', 'Caio']);
  });
});

describe('UpdatePatient', () => {
  it('validates a new name and answers not found for another company', async () => {
    const p = patients();
    const created = await p.register.execute('company-1', ana);

    expect(await p.update.execute('company-1', created.id, { name: ' A. ' })).toMatchObject({
      name: 'A.',
    });
    await expect(
      p.update.execute('company-1', created.id, { name: 'ana@example.test' }),
    ).rejects.toBeInstanceOf(DomainError);
    await expect(p.update.execute('company-2', created.id, { status: 'paused' })).rejects.toEqual(
      new DomainError('not_found', 'patient_not_found'),
    );
  });
});

describe('GetInvoiceRecipient', () => {
  it('names who pays when it is someone else, and the patient otherwise', async () => {
    const p = patients();
    const child = await p.register.execute('company-1', {
      ...ana,
      cpf: '123.456.789-09',
      payer: { name: 'Maria Andrade', cpf: '529.982.247-25' },
    });
    const adult = await p.register.execute('company-1', { ...ana, cpf: '123.456.789-09' });

    expect(await p.recipient.execute('company-1', child.id)).toEqual({
      name: 'Maria Andrade',
      cpf: '52998224725',
      payer: true,
    });
    expect(await p.recipient.execute('company-1', adult.id)).toEqual({
      name: 'Ana',
      cpf: '12345678909',
      payer: false,
    });
    await expect(p.recipient.execute('company-2', adult.id)).rejects.toEqual(
      new DomainError('not_found', 'patient_not_found'),
    );
  });
});

describe('ErasePatientData', () => {
  it('drops the name, the CPF and the payer, and archives the patient', async () => {
    const p = patients();
    const created = await p.register.execute('company-1', {
      ...ana,
      cpf: '123.456.789-09',
      payer: { name: 'Maria Andrade', cpf: null },
    });

    const erased = await p.erase.execute('company-1', created.id);

    expect(erased).toMatchObject({
      name: 'Paciente removido',
      cpf: null,
      payer: null,
      status: 'archived',
      erasedAt: new Date('2026-12-06T12:00:00Z'),
    });
    expect(JSON.stringify([...p.repository.patients.values()])).not.toMatch(/Ana|Maria|123456/);
    await expect(p.recipient.execute('company-1', created.id)).rejects.toEqual(
      new DomainError('conflict', 'patient_erased'),
    );
    await expect(p.update.execute('company-1', created.id, { status: 'active' })).rejects.toEqual(
      new DomainError('conflict', 'patient_erased'),
    );
    await expect(p.erase.execute('company-2', created.id)).rejects.toEqual(
      new DomainError('not_found', 'patient_not_found'),
    );
  });
});
