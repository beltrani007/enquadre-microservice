import { describe, expect, it } from 'vitest';
import { AcceptTerms } from '../../../src/modules/identity/application/accept-terms.use-case';
import { CompanyMonths } from '../../../src/modules/company/application/company-months';
import { FindCompanyOfUser } from '../../../src/modules/company/application/find-company-of-user.use-case';
import { GetCompany } from '../../../src/modules/company/application/get-company.use-case';
import { OnboardCompany } from '../../../src/modules/company/application/onboard-company.use-case';
import { UpdateCompanySettings } from '../../../src/modules/company/application/update-company-settings.use-case';
import { DomainError } from '../../../src/shared/domain/domain-error';
import { InMemoryCompanyRepository, RecordingHistoryImporter } from '../../fakes/company';
import { FakeClock } from '../../fakes/fake-clock';
import { InMemoryUserRepository } from '../../fakes/identity';
import { InlineUnitOfWork } from '../../fakes/unit-of-work';

function company() {
  const clock = new FakeClock();
  const users = new InMemoryUserRepository();
  const companies = new InMemoryCompanyRepository();
  const history = new RecordingHistoryImporter();
  const uow = new InlineUnitOfWork();
  return {
    clock,
    users,
    companies,
    history,
    uow,
    onboard: new OnboardCompany(companies, history, new AcceptTerms(users), uow, clock),
    get: new GetCompany(companies),
    update: new UpdateCompanySettings(companies),
    findOfUser: new FindCompanyOfUser(companies),
    months: new CompanyMonths(companies, clock),
  };
}

const november = {
  month: '2026-11',
  revenueCents: 1_000_000,
  proLaboreCents: 280_000,
  otherPayrollCents: 0,
  actualDasCents: null,
};

async function onboarded(c = company(), settings = {}) {
  const user = await c.users.findOrCreate('ana@example.test');
  const created = await c.onboard.execute(user.id, {
    tradeName: 'Consultório Ana',
    activityStart: '2024-03-01',
    termsVersion: '2026-12',
    settings,
    history: [november],
  });
  return { c, userId: user.id, company: created };
}

describe('OnboardCompany', () => {
  it('creates the company with the default settings, accepts the terms and imports the history in one unit of work', async () => {
    const { c, userId, company: created } = await onboarded();

    expect(created).toEqual({
      id: expect.any(String),
      userId,
      tradeName: 'Consultório Ana',
      activityStart: '2024-03-01',
      createdAt: c.clock.now(),
      factorRTarget: 0.28,
      includeCppInPayroll: false,
      proLaboreDay: 5,
      invoiceMode: 'last_business_day',
      invoiceDay: null,
      irrfDependents: 0,
      emailReminders: true,
    });
    expect(c.users.terms.get(userId)).toEqual({ version: '2026-12', acceptedAt: c.clock.now() });
    expect(c.history.imported).toEqual([{ companyId: created.id, months: [november] }]);
    expect(c.uow.runs).toBe(1);
  });

  it('refuses history months from the current month on or before the activity start', async () => {
    const c = company();
    const user = await c.users.findOrCreate('ana@example.test');
    const months = ['2024-02', '2026-12'].map((month) => ({ ...november, month }));

    await expect(
      c.onboard.execute(user.id, {
        tradeName: 'Consultório',
        activityStart: '2024-03-01',
        termsVersion: '2026-12',
        history: months,
      }),
    ).rejects.toEqual(
      new DomainError('invalid', 'invalid_history_months', { months: ['2024-02', '2026-12'] }),
    );
    expect(c.companies.companies.size).toBe(0);
  });

  it('refuses a second onboarding', async () => {
    const { c, userId } = await onboarded();

    await expect(
      c.onboard.execute(userId, {
        tradeName: 'Outro',
        activityStart: '2024-03-01',
        termsVersion: '2026-12',
        history: [],
      }),
    ).rejects.toEqual(new DomainError('conflict', 'already_onboarded'));
  });

  it('needs the invoice day only in the fixed-day mode', async () => {
    const { company: fixed } = await onboarded(company(), {
      invoiceMode: 'fixed_day',
      invoiceDay: 10,
    });
    expect(fixed).toMatchObject({ invoiceMode: 'fixed_day', invoiceDay: 10 });

    const { company: other } = await onboarded(company(), { invoiceDay: 10 });
    expect(other).toMatchObject({ invoiceMode: 'last_business_day', invoiceDay: null });

    await expect(onboarded(company(), { invoiceMode: 'fixed_day' })).rejects.toEqual(
      new DomainError('invalid', 'invoice_day_required'),
    );
  });
});

describe('UpdateCompanySettings and GetCompany', () => {
  it('keeps the invoice day consistent with the mode', async () => {
    const { c, company: created } = await onboarded();

    await expect(c.update.execute(created.id, { invoiceMode: 'fixed_day' })).rejects.toEqual(
      new DomainError('invalid', 'invoice_day_required'),
    );

    const fixed = await c.update.execute(created.id, { invoiceMode: 'fixed_day', invoiceDay: 12 });
    expect(fixed).toMatchObject({ invoiceMode: 'fixed_day', invoiceDay: 12 });

    const back = await c.update.execute(created.id, { invoiceMode: 'per_session' });
    expect(back).toMatchObject({ invoiceMode: 'per_session', invoiceDay: null });

    const renamed = await c.update.execute(created.id, {
      tradeName: 'Novo nome',
      factorRTarget: 0.3,
    });
    expect(await c.get.execute(created.id)).toEqual(renamed);
    expect(renamed).toMatchObject({ tradeName: 'Novo nome', factorRTarget: 0.3 });
  });
});

describe('FindCompanyOfUser', () => {
  it('finds the company of a user and its first month, or nothing before the onboarding', async () => {
    const { c, userId, company: created } = await onboarded();
    const other = await c.users.findOrCreate('bia@example.test');

    expect(await c.findOfUser.execute(userId)).toEqual({
      id: created.id,
      activityStartMonth: '2024-03',
    });
    expect(await c.findOfUser.execute(other.id)).toBeNull();
  });
});

describe('CompanyMonths', () => {
  it('allows months from the activity start to the given months after the current one', async () => {
    const { c, company: created } = await onboarded();

    await expect(c.months.assertInRange(created.id, '2024-03', 0)).resolves.toEqual(created);
    await expect(c.months.assertInRange(created.id, '2027-01', 1)).resolves.toEqual(created);
    await expect(c.months.assertInRange(created.id, '2027-01', 0)).rejects.toEqual(
      new DomainError('invalid', 'month_out_of_range', {
        allowed: { from: '2024-03', to: '2026-12' },
      }),
    );
    await expect(c.months.assertInRange(created.id, '2024-02', 1)).rejects.toBeInstanceOf(
      DomainError,
    );
  });
});
