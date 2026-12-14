import { describe, expect, it } from 'vitest';
import { ListCompaniesWithEmailReminders } from '../../../src/modules/company/application/list-companies-with-email-reminders.use-case';
import { DEFAULT_SETTINGS, type Company } from '../../../src/modules/company/domain/company';
import { ListDeadlines } from '../../../src/modules/deadlines/application/list-deadlines.use-case';
import { GetUserEmail } from '../../../src/modules/identity/application/get-user-email.use-case';
import { SendDailyReminders } from '../../../src/modules/reminders/application/send-daily-reminders.use-case';
import type { Mailer } from '../../../src/shared/application/mailer';
import { InMemoryMailer } from '../../../src/shared/infrastructure/mail/in-memory.mailer';
import { InMemoryCompanyRepository } from '../../fakes/company';
import { InMemoryObligationStatusRepository } from '../../fakes/deadlines';
import { FakeClock } from '../../fakes/fake-clock';
import { InMemoryUserRepository } from '../../fakes/identity';
import { FailingMailer, InMemorySentReminderRepository } from '../../fakes/reminders';

const config = { apiUrl: 'https://api.example.test', appUrl: 'https://app.example.test' };

/** 8 a.m. in São Paulo, when the daily job runs. */
const at = (day: string) => `${day}T11:00:00Z`;

async function job(mailer: Mailer = new InMemoryMailer()) {
  const users = new InMemoryUserRepository();
  const companies = new InMemoryCompanyRepository();
  const statuses = new InMemoryObligationStatusRepository();
  const sent = new InMemorySentReminderRepository();
  const clock = new FakeClock();

  async function addCompany(email: string, settings: Partial<Company> = {}) {
    const user = await users.findOrCreate(email);
    const company: Company = {
      ...DEFAULT_SETTINGS,
      id: `company-${email}`,
      userId: user.id,
      tradeName: 'Consultório',
      activityStart: '2024-03-01',
      createdAt: new Date('2026-12-01T10:00:00Z'),
      ...settings,
    };
    companies.companies.set(company.id, company);
    return company;
  }

  return {
    clock,
    mailer,
    sent,
    statuses,
    addCompany,
    send: new SendDailyReminders(
      new ListCompaniesWithEmailReminders(companies),
      new GetUserEmail(users),
      new ListDeadlines(statuses),
      sent,
      mailer,
      clock,
      config,
    ),
  };
}

describe('SendDailyReminders (PRD RF-14)', () => {
  it('e-mails the deadlines due tomorrow, grouped in one message', async () => {
    const j = await job();
    await j.addCompany('ana@example.test');
    j.clock.set(at('2026-12-30'));

    const result = await j.send.execute();

    const mailer = j.mailer as InMemoryMailer;
    expect(result).toEqual({ sent: 1, failed: 0 });
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]).toMatchObject({
      to: 'ana@example.test',
      subject: 'PSIEnquadre: 2 prazos vencem amanhã',
    });
    expect(mailer.sent[0]!.text).toContain('amanhã, 31/12/2026');
    expect(mailer.sent[0]!.text).toContain('- Enviar a DCTFWeb de 11/2026');
    expect(mailer.sent[0]!.text).toContain('- Emitir as notas de 12/2026');
    expect(mailer.sent[0]!.text).toContain('https://app.example.test');
  });

  it('e-mails the deadlines due today, apart from the ones due tomorrow', async () => {
    const j = await job();
    await j.addCompany('ana@example.test', { proLaboreDay: 21 });
    j.clock.set(at('2026-12-21'));

    await j.send.execute();

    const subjects = (j.mailer as InMemoryMailer).sent.map((m) => m.subject);
    expect(subjects).toEqual(['PSIEnquadre: 2 prazos vencem hoje']);
    expect((j.mailer as InMemoryMailer).sent[0]!.text).toContain('- Pagar o DAS de 11/2026');
    expect((j.mailer as InMemoryMailer).sent[0]!.text).toContain('- Pagar o pró-labore de 12/2026');
  });

  it('uses the singular for a single deadline', async () => {
    const j = await job();
    await j.addCompany('ana@example.test');
    j.clock.set(at('2026-12-17'));

    await j.send.execute();

    expect((j.mailer as InMemoryMailer).sent[0]).toMatchObject({
      subject: 'PSIEnquadre: 1 prazo vence amanhã',
    });
  });

  it('sends each reminder once, even if the job runs twice', async () => {
    const j = await job();
    await j.addCompany('ana@example.test');
    j.clock.set(at('2026-12-17'));

    await j.send.execute();
    const second = await j.send.execute();

    expect(second).toEqual({ sent: 0, failed: 0 });
    expect((j.mailer as InMemoryMailer).sent).toHaveLength(1);
    expect([...j.sent.sent.keys()]).toEqual([
      'company-ana@example.test:darf_inss_irrf:2026-11:day_before',
    ]);
  });

  it('skips deadlines marked as done and days with nothing due', async () => {
    const j = await job();
    const company = await j.addCompany('ana@example.test');
    await j.statuses.markDone(
      company.id,
      { type: 'darf_inss_irrf', reference: '2026-11', dueDate: '2026-12-18' },
      new Date(),
    );

    j.clock.set(at('2026-12-17'));
    expect(await j.send.execute()).toEqual({ sent: 0, failed: 0 });
    j.clock.set(at('2026-12-10'));
    expect(await j.send.execute()).toEqual({ sent: 0, failed: 0 });
  });

  it('leaves out companies that turned the e-mail off', async () => {
    const j = await job();
    await j.addCompany('ana@example.test', { emailReminders: false });
    j.clock.set(at('2026-12-17'));

    expect(await j.send.execute()).toEqual({ sent: 0, failed: 0 });
  });

  it('keeps going when one e-mail fails and tries it again on the next run', async () => {
    const mailer = new FailingMailer(['bia@example.test']);
    const j = await job(mailer);
    await j.addCompany('bia@example.test');
    await j.addCompany('ana@example.test');
    j.clock.set(at('2026-12-17'));

    expect(await j.send.execute()).toEqual({ sent: 1, failed: 1 });
    expect(mailer.sent.map((m) => m.to)).toEqual(['ana@example.test']);
    expect([...j.sent.sent.keys()].some((k) => k.startsWith('company-bia'))).toBe(false);
  });

  it('never mentions patients, amounts or the trade name', async () => {
    const j = await job();
    await j.addCompany('ana@example.test', { tradeName: 'Consultório Joana' });
    j.clock.set(at('2026-12-30'));

    await j.send.execute();

    const message = (j.mailer as InMemoryMailer).sent[0]!;
    expect(`${message.subject}\n${message.text}`).not.toMatch(/Joana|R\$/);
  });
});
