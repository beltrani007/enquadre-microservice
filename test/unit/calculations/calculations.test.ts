import { describe, expect, it } from 'vitest';
import { TAX_ENGINE_VERSION } from '../../../src/tax-engine';
import { DomainError } from '../../../src/shared/domain/domain-error';
import { decemberScreen } from './harness';

const outOfRange = (to: string) =>
  new DomainError('invalid', 'month_out_of_range', { allowed: { from: '2024-03', to } });

describe('AssessMonth', () => {
  it('feeds the engine with the history and the forecast of the month', async () => {
    const s = await decemberScreen();

    const { input, record, assessment } = await s.assess.execute(s.company, '2026-12');

    expect(input.history).toHaveLength(12);
    expect(input.current).toEqual({
      revenueCents: 1_120_000,
      proLaboreCents: null,
      otherPayrollCents: 0,
    });
    expect(record).toMatchObject({ revenueCents: 1_120_000, revenueSource: 'patients' });
    expect(assessment.minimumProLabore.amountCents).toBe(314_000);
  });

  it('turns an error of the tax engine into an unprocessable domain error', async () => {
    const s = await decemberScreen({ factorRTarget: 0.5 });
    await expect(s.assess.execute(s.company, '2026-12')).rejects.toEqual(
      new DomainError('unprocessable', 'invalid_settings'),
    );
  });
});

describe('GetProLabore', () => {
  it('shows the minimum pró-labore while none is reported, and its due date', async () => {
    const s = await decemberScreen();

    const view = await s.getProLabore.execute(s.company, '2026-12');

    expect(view).toMatchObject({
      month: '2026-12',
      amountCents: 314_000,
      source: 'minimum',
      paidAt: null,
      dueDate: '2026-12-05',
    });
    expect(view.cost).not.toHaveProperty('trail');
  });

  it('accepts months up to next month', async () => {
    const s = await decemberScreen();
    // Next month is in range; the engine has no 2027 tables yet.
    await expect(s.getProLabore.execute(s.company, '2027-01')).rejects.toEqual(
      new DomainError('unprocessable', 'tax_table_not_found'),
    );
    await expect(s.getProLabore.execute(s.company, '2027-02')).rejects.toEqual(
      outOfRange('2027-01'),
    );
  });
});

describe('PayProLabore', () => {
  it('pays the minimum, marks the deadline as done and audits the calculation in one unit', async () => {
    const s = await decemberScreen();
    const now = s.clock.now();

    const view = await s.payProLabore.execute(s.company, '2026-12');

    expect(view).toMatchObject({ amountCents: 314_000, source: 'reported', paidAt: now });
    expect(await s.records.find(s.company.id, '2026-12')).toMatchObject({
      proLaboreCents: 314_000,
      proLaborePaidAt: now,
    });
    expect([...s.obligations.statuses.values()]).toEqual([
      {
        companyId: s.company.id,
        type: 'pro_labore',
        reference: '2026-12',
        dueDate: '2026-12-05',
        doneAt: now,
      },
    ]);
    expect(s.uow.runs).toBe(1);
    expect(s.audit.entries).toHaveLength(1);
    const [entry] = s.audit.entries;
    expect(entry).toMatchObject({
      companyId: s.company.id,
      month: '2026-12',
      engineVersion: TAX_ENGINE_VERSION,
      inputs: {
        month: '2026-12',
        current: { revenueCents: 1_120_000, proLaboreCents: 314_000, otherPayrollCents: 0 },
        settings: { factorRTarget: 0.28, includeCppInPayroll: false, dependents: 0 },
      },
      result: { evaluatedProLabore: { amountCents: 314_000, source: 'reported' } },
    });
    expect(entry!.taxTableIds).toEqual([
      entry!.result.tables.simples,
      entry!.result.tables.payroll,
    ]);
    expect(entry!.inputs.history).toHaveLength(12);
  });

  it('pays another amount', async () => {
    const s = await decemberScreen();
    const view = await s.payProLabore.execute(s.company, '2026-12', 300_000);
    expect(view.amountCents).toBe(300_000);
    expect(view.warnings.map((w) => w.code)).toContain('pro_labore_below_minimum');
  });

  it('refuses a closed month or one that has not started, writing nothing', async () => {
    const s = await decemberScreen();
    await s.closeMonth.execute(s.company, '2026-12');
    const runs = s.uow.runs;

    await expect(s.payProLabore.execute(s.company, '2026-12')).rejects.toEqual(
      new DomainError('conflict', 'month_closed'),
    );
    await expect(s.payProLabore.execute(s.company, '2027-01')).rejects.toEqual(
      outOfRange('2026-12'),
    );
    expect(s.audit.entries).toEqual([]);
    expect(s.obligations.statuses.size).toBe(0);
    expect(s.uow.runs).toBe(runs);
  });
});

describe('GetClosing', () => {
  it('shows what is left in the month without opening it', async () => {
    const s = await decemberScreen();

    const closing = await s.getClosing.execute(s.company, '2026-12');

    expect(closing).toMatchObject({
      month: '2026-12',
      closedAt: null,
      revenue: { cents: 1_120_000, source: 'patients' },
      checklist: [
        { key: 'invoices_issued', done: false, pending: 2 },
        { key: 'pro_labore_paid', done: false },
      ],
      projectedFactorR: { month: '2027-01', annex: 'III' },
    });
    expect(s.patientMonths.rows.size).toBe(0);
  });
});

describe('CloseMonth', () => {
  it('freezes the forecast revenue and the checklist of the current month', async () => {
    const s = await decemberScreen();
    const now = s.clock.now();

    const closing = await s.closeMonth.execute(s.company, '2026-12');

    expect(closing).toMatchObject({ closedAt: now, revenue: { cents: 1_120_000 } });
    expect(await s.records.find(s.company.id, '2026-12')).toMatchObject({
      revenueCents: 1_120_000,
      revenueSource: 'patients',
      closedAt: now,
    });
    expect(s.patientMonths.rows.size).toBe(2);
    expect(s.uow.runs).toBe(1);
  });

  it('keeps a reported revenue as it is', async () => {
    const s = await decemberScreen();
    await s.closeMonth.execute(s.company, '2026-11');
    expect(await s.records.find(s.company.id, '2026-11')).toMatchObject({
      revenueCents: 1_060_000,
      revenueSource: 'reported',
    });
    expect(s.patientMonths.rows.size).toBe(0);
  });

  it('closes a month only once, and only months that have started', async () => {
    const s = await decemberScreen();
    await s.closeMonth.execute(s.company, '2026-12');
    await expect(s.closeMonth.execute(s.company, '2026-12')).rejects.toEqual(
      new DomainError('conflict', 'month_closed'),
    );
    await expect(s.closeMonth.execute(s.company, '2027-01')).rejects.toEqual(outOfRange('2026-12'));
  });
});

describe('GetDashboard', () => {
  it('puts together the month, its deadlines and the series of the year', async () => {
    const s = await decemberScreen();

    const dashboard = await s.getDashboard.execute(s.company, '2026-12');

    expect(dashboard).toMatchObject({
      month: '2026-12',
      revenue: { cents: 1_120_000, source: 'patients' },
      proLabore: { amountCents: 314_000, source: 'minimum', paidAt: null },
      tasks: { done: 0, total: 5 },
    });
    expect(dashboard.deadlines.overdue.map((d) => d.type)).toEqual(['pro_labore']);
    expect(dashboard.series).toHaveLength(12);
    expect(dashboard.series[11]).toEqual({
      month: '2026-12',
      revenueCents: 1_120_000,
      proLaboreCents: null,
    });
    expect(s.patientMonths.rows.size).toBe(0);
  });

  it('counts a paid pró-labore as a task done', async () => {
    const s = await decemberScreen();
    await s.payProLabore.execute(s.company, '2026-12');

    const dashboard = await s.getDashboard.execute(s.company, '2026-12');

    expect(dashboard.tasks).toEqual({ done: 1, total: 5 });
    expect(dashboard.proLabore).toEqual({
      amountCents: 314_000,
      source: 'reported',
      paidAt: s.clock.now(),
    });
  });

  it('accepts months up to next month', async () => {
    const s = await decemberScreen();
    await expect(s.getDashboard.execute(s.company, '2027-02')).rejects.toEqual(
      outOfRange('2027-01'),
    );
  });
});
