import { describe, expect, it } from 'vitest';
import { FindCompanyByCalendarToken } from '../../../src/modules/company/application/find-company-by-calendar-token.use-case';
import { GetCalendarToken } from '../../../src/modules/company/application/get-calendar-token.use-case';
import { RenewCalendarToken } from '../../../src/modules/company/application/renew-calendar-token.use-case';
import { DEFAULT_SETTINGS, type Company } from '../../../src/modules/company/domain/company';
import { ListDeadlines } from '../../../src/modules/deadlines/application/list-deadlines.use-case';
import { GetCalendarLink } from '../../../src/modules/reminders/application/get-calendar-link.use-case';
import { RenewCalendarLink } from '../../../src/modules/reminders/application/renew-calendar-link.use-case';
import { ViewCalendarFeed } from '../../../src/modules/reminders/application/view-calendar-feed.use-case';
import { InMemoryCompanyRepository } from '../../fakes/company';
import { InMemoryObligationStatusRepository } from '../../fakes/deadlines';
import { FakeCipher, SequentialTokenGenerator } from '../../fakes/fake-crypto';
import { FakeClock } from '../../fakes/fake-clock';

const stored: Company = {
  ...DEFAULT_SETTINGS,
  id: 'company-1',
  userId: 'user-1',
  tradeName: 'Consultório',
  activityStart: '2024-03-01',
  createdAt: new Date('2026-12-01T10:00:00Z'),
};
const ref = { id: stored.id, activityStartMonth: '2024-03' };
const config = { apiUrl: 'https://api.example.test/' };

function calendar() {
  const companies = new InMemoryCompanyRepository();
  companies.companies.set(stored.id, structuredClone(stored));
  const tokens = new SequentialTokenGenerator();
  const cipher = new FakeCipher();
  const clock = new FakeClock();
  return {
    companies,
    clock,
    link: new GetCalendarLink(new GetCalendarToken(companies, cipher), config),
    renew: new RenewCalendarLink(new RenewCalendarToken(companies, tokens, cipher), config),
    feed: new ViewCalendarFeed(
      new FindCompanyByCalendarToken(companies, tokens),
      new ListDeadlines(new InMemoryObligationStatusRepository()),
      clock,
    ),
  };
}

describe('calendar link', () => {
  it('has no link until the user creates one', async () => {
    expect(await calendar().link.execute(ref)).toBeNull();
  });

  it('creates a secret link, stores only its hash and an encrypted copy, and shows it again', async () => {
    const c = calendar();

    const created = await c.renew.execute(ref);

    expect(created).toEqual({
      url: 'https://api.example.test/v1/calendar/token-1.ics',
      webcalUrl: 'webcal://api.example.test/v1/calendar/token-1.ics',
    });
    expect(c.companies.calendarTokens.get(stored.id)).toEqual({
      hash: 'hash(token-1)',
      encrypted: expect.stringMatching(/^sealed\(company\.calendar_token\):/),
    });
    expect(await c.link.execute(ref)).toEqual(created);
  });

  it('renews the link, so the old one stops working', async () => {
    const c = calendar();
    await c.renew.execute(ref);

    const renewed = await c.renew.execute(ref);

    expect(renewed.url).toContain('/token-2.ics');
    await expect(c.feed.execute('token-1')).rejects.toMatchObject({
      kind: 'not_found',
      code: 'calendar_not_found',
    });
    await expect(c.feed.execute('token-2')).resolves.toContain('BEGIN:VCALENDAR');
  });
});

describe('ViewCalendarFeed', () => {
  it('lists the deadlines of the next fifteen months', async () => {
    const c = calendar();
    await c.renew.execute(ref);

    const feed = await c.feed.execute('token-1');
    const starts = [...feed.matchAll(/DTSTART;VALUE=DATE:(\d{6})/g)].map((m) => m[1]);

    expect(starts[0]).toBe('202612');
    expect(starts.at(-1)).toBe('202802');
    expect(new Set(starts).size).toBe(15);
    expect(feed).toContain('UID:das-2026-11.company-1@psienquadre');
    expect(feed).toContain('DTSTAMP:20261206T120000Z');
  });

  it('refuses an unknown token', async () => {
    await expect(calendar().feed.execute('nope')).rejects.toMatchObject({
      code: 'calendar_not_found',
    });
  });
});
