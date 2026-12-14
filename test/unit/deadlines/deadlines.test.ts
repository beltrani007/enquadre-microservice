import { describe, expect, it } from 'vitest';
import { GetDueDate } from '../../../src/modules/deadlines/application/get-due-date.use-case';
import { ListDeadlines } from '../../../src/modules/deadlines/application/list-deadlines.use-case';
import { ListDeadlinesOfCompanies } from '../../../src/modules/deadlines/application/list-deadlines-of-companies.use-case';
import { ListTrackedDeadlines } from '../../../src/modules/deadlines/application/list-tracked-deadlines.use-case';
import { MarkObligationDone } from '../../../src/modules/deadlines/application/mark-obligation-done.use-case';
import type { DeadlineCompany } from '../../../src/modules/deadlines/domain/deadline';
import { GetCompany } from '../../../src/modules/company/application/get-company.use-case';
import { DEFAULT_SETTINGS, type Company } from '../../../src/modules/company/domain/company';
import { SetObligationStatus } from '../../../src/modules/deadlines/application/set-obligation-status.use-case';
import { ViewAnnualDeadlines } from '../../../src/modules/deadlines/application/view-annual-deadlines.use-case';
import { ViewMonthDeadlines } from '../../../src/modules/deadlines/application/view-month-deadlines.use-case';
import { DomainError } from '../../../src/shared/domain/domain-error';
import { InMemoryCompanyRepository } from '../../fakes/company';
import { InMemoryObligationStatusRepository } from '../../fakes/deadlines';
import { FakeClock } from '../../fakes/fake-clock';

const company: DeadlineCompany = {
  id: 'company-1',
  activityStart: '2024-03-01',
  createdAt: new Date('2026-12-01T10:00:00Z'),
  proLaboreDay: 5,
  invoiceMode: 'last_business_day',
  invoiceDay: null,
};

function deadlines() {
  const statuses = new InMemoryObligationStatusRepository();
  const list = new ListDeadlines(statuses);
  return {
    statuses,
    list,
    tracked: new ListTrackedDeadlines(list),
    dueDate: new GetDueDate(),
    markDone: new MarkObligationDone(statuses),
  };
}

describe('ListDeadlines', () => {
  it('lists the deadlines due in the months by due date, with their status', async () => {
    const d = deadlines();

    const items = await d.list.execute(company, ['2026-12'], '2026-12-06');

    expect(items.map((i) => [i.type, i.reference, i.dueDate, i.status])).toEqual([
      ['pro_labore', '2026-12', '2026-12-05', 'overdue'],
      ['darf_inss_irrf', '2026-11', '2026-12-18', 'upcoming'],
      ['das', '2026-11', '2026-12-21', 'upcoming'],
      ['dctfweb', '2026-11', '2026-12-31', 'upcoming'],
      ['invoices', '2026-12', '2026-12-31', 'upcoming'],
    ]);
    expect(items[0]!.daysUntil).toBe(-1);
  });

  it('shows what the user marked as done, for their company only', async () => {
    const d = deadlines();
    await d.markDone.execute(
      company.id,
      { type: 'pro_labore', reference: '2026-12', dueDate: '2026-12-05' },
      new Date('2026-12-06T12:00:00Z'),
    );

    const [mine] = await d.list.execute(company, ['2026-12'], '2026-12-06');
    const [theirs] = await d.list.execute(
      { ...company, id: 'company-2' },
      ['2026-12'],
      '2026-12-06',
    );

    expect(mine).toMatchObject({ type: 'pro_labore', status: 'done' });
    expect(theirs).toMatchObject({ type: 'pro_labore', status: 'overdue' });
  });

  it('leaves out periods before the activity start', async () => {
    const items = await deadlines().list.execute(
      { ...company, activityStart: '2026-12-01' },
      ['2026-12'],
      '2026-12-06',
    );
    expect(items.map((i) => i.reference)).toEqual(['2026-12', '2026-12']);
  });
});

describe('ListDeadlinesOfCompanies', () => {
  it('lists each company’s deadlines with its own settings and marks', async () => {
    const statuses = new InMemoryObligationStatusRepository();
    const other = { ...company, id: 'company-2', proLaboreDay: 10 };
    await statuses.markDone(
      other.id,
      { type: 'das', reference: '2026-11', dueDate: '2026-12-21' },
      new Date('2026-12-06T12:00:00Z'),
    );

    const lists = await new ListDeadlinesOfCompanies(statuses).execute(
      [company, other],
      ['2026-12'],
      '2026-12-06',
    );

    const status = (id: string, type: string) => lists.get(id)!.find((i) => i.type === type);
    expect(status(company.id, 'das')).toMatchObject({ status: 'upcoming' });
    expect(status(other.id, 'das')).toMatchObject({ status: 'done' });
    expect(status(company.id, 'pro_labore')).toMatchObject({ dueDate: '2026-12-05' });
    expect(status(other.id, 'pro_labore')).toMatchObject({ dueDate: '2026-12-10' });
    expect(
      (await new ListDeadlinesOfCompanies(statuses).execute([], ['2026-12'], '2026-12-06')).size,
    ).toBe(0);
  });
});

describe('ListTrackedDeadlines', () => {
  it('goes from the month of the onboarding to the given days after today', async () => {
    const items = await deadlines().tracked.execute(company, '2026-12-06', 30);
    expect(items[0]!.dueDate).toBe('2026-12-05');
    expect(items.at(-1)!.dueDate.slice(0, 7)).toBe('2027-01');
  });
});

describe('GetDueDate', () => {
  it('finds the due date of a monthly obligation', () => {
    const d = deadlines();
    expect(d.dueDate.execute(company, 'pro_labore', '2026-12')).toBe('2026-12-05');
    expect(d.dueDate.execute({ ...company, proLaboreDay: 20 }, 'pro_labore', '2026-12')).toBe(
      '2026-12-20',
    );
  });
});

function screens() {
  const companies = new InMemoryCompanyRepository();
  const statuses = new InMemoryObligationStatusRepository();
  const clock = new FakeClock();
  const getCompany = new GetCompany(companies);
  const stored: Company = {
    ...DEFAULT_SETTINGS,
    id: company.id,
    userId: 'user-1',
    tradeName: 'Consultório',
    activityStart: company.activityStart,
    createdAt: company.createdAt,
  };
  companies.companies.set(stored.id, stored);
  const ref = { id: stored.id, activityStartMonth: '2024-03' };
  return {
    ref,
    statuses,
    month: new ViewMonthDeadlines(getCompany, statuses, clock),
    annual: new ViewAnnualDeadlines(getCompany, statuses, clock),
    setStatus: new SetObligationStatus(getCompany, statuses, clock),
  };
}

describe('ViewMonthDeadlines', () => {
  it('shows each deadline with its nominal date, adjustment and status', async () => {
    const s = screens();

    const view = await s.month.execute(s.ref, '2026-12');

    expect(view.month).toBe('2026-12');
    expect(view.items.find((i) => i.type === 'das')).toEqual({
      type: 'das',
      reference: '2026-11',
      frequency: 'monthly',
      nominalDate: '2026-12-20',
      dueDate: '2026-12-21',
      adjustment: 'next_business_day',
      status: 'upcoming',
      daysUntil: 15,
      doneAt: null,
    });
  });

  it('refuses months before the activity start or beyond fifteen months ahead', async () => {
    const s = screens();
    await expect(s.month.execute(s.ref, '2024-02')).rejects.toMatchObject({
      code: 'month_out_of_range',
      details: { allowed: { from: '2024-03', to: '2028-02' } },
    });
    await expect(s.month.execute(s.ref, '2028-03')).rejects.toBeInstanceOf(DomainError);
  });
});

describe('ViewAnnualDeadlines', () => {
  it('lists DMED and DEFIS due in the year, this year by default', async () => {
    const s = screens();

    const next = await s.annual.execute(s.ref, 2027);
    const current = await s.annual.execute(s.ref);

    expect(next.items.map((i) => [i.type, i.reference, i.dueDate])).toEqual([
      ['dmed', '2026', '2027-02-26'],
      ['defis', '2026', '2027-03-31'],
    ]);
    expect(current.year).toBe(2026);
    expect((await s.annual.execute(s.ref, 2024)).items).toEqual([]);
  });

  it('refuses years before the activity start or after next year', async () => {
    const s = screens();
    await expect(s.annual.execute(s.ref, 2023)).rejects.toMatchObject({ code: 'invalid_year' });
    await expect(s.annual.execute(s.ref, 2028)).rejects.toMatchObject({ code: 'invalid_year' });
  });
});

describe('SetObligationStatus', () => {
  it('marks a deadline as done at the current time and undoes it', async () => {
    const s = screens();

    const done = await s.setStatus.execute(s.ref, 'das', '2026-11', true);
    expect(done).toMatchObject({ dueDate: '2026-12-21', status: 'done' });
    expect(done.doneAt).toEqual(new Date('2026-12-06T12:00:00Z'));
    expect(s.statuses.statuses.size).toBe(1);

    const undone = await s.setStatus.execute(s.ref, 'das', '2026-11', false);
    expect(undone).toMatchObject({ status: 'upcoming', doneAt: null });
    expect(s.statuses.statuses.size).toBe(0);
  });

  it('finds annual obligations by the year they refer to', async () => {
    const s = screens();
    const done = await s.setStatus.execute(s.ref, 'defis', '2026', true);
    expect(done).toMatchObject({ dueDate: '2027-03-31', frequency: 'annual' });
  });

  it('refuses unknown types, references in the wrong shape and periods out of range', async () => {
    const s = screens();
    const set = (type: string, reference: string) =>
      s.setStatus.execute(s.ref, type, reference, true);

    await expect(set('fgts', '2026-11')).rejects.toMatchObject({ code: 'invalid_deadline_type' });
    await expect(set('das', '2026')).rejects.toMatchObject({ code: 'invalid_reference' });
    await expect(set('defis', '2026-01')).rejects.toMatchObject({ code: 'invalid_reference' });
    await expect(set('das', '2026-13')).rejects.toMatchObject({ code: 'invalid_reference' });
    await expect(set('das', '2024-01')).rejects.toMatchObject({ code: 'month_out_of_range' });
    // Due in March 2024, but it refers to February, before the activity start.
    await expect(set('das', '2024-02')).rejects.toMatchObject({
      kind: 'not_found',
      code: 'deadline_not_found',
    });
    expect(s.statuses.statuses.size).toBe(0);
  });
});
