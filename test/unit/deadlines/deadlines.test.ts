import { describe, expect, it } from 'vitest';
import { GetDueDate } from '../../../src/modules/deadlines/application/get-due-date.use-case';
import { ListDeadlines } from '../../../src/modules/deadlines/application/list-deadlines.use-case';
import { ListTrackedDeadlines } from '../../../src/modules/deadlines/application/list-tracked-deadlines.use-case';
import { MarkObligationDone } from '../../../src/modules/deadlines/application/mark-obligation-done.use-case';
import type { DeadlineCompany } from '../../../src/modules/deadlines/domain/deadline';
import { InMemoryObligationStatusRepository } from '../../fakes/deadlines';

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
