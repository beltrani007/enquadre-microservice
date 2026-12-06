import { describe, expect, it } from 'vitest';
import { isBusinessDay, lastBusinessDayOfMonth, weekday } from './calendar';
import { deadlineStatus, generateDeadlines, type DeadlineSettings } from './deadlines';
import { addMonths } from './year-month';

const settings: DeadlineSettings = { proLaboreDay: 5, invoiceMode: 'last_business_day' };

function due(month: string, type: string) {
  return generateDeadlines(month, settings).find((d) => d.type === type);
}

describe('generateDeadlines', () => {
  it('CT-10: December 2026 dates', () => {
    expect(due('2026-12', 'das')).toMatchObject({
      reference: '2026-11',
      nominalDate: '2026-12-20',
      dueDate: '2026-12-21',
      adjustment: 'next_business_day',
    });
    expect(due('2026-12', 'darf_inss_irrf')?.dueDate).toBe('2026-12-18');
    expect(due('2026-12', 'dctfweb')?.dueDate).toBe('2026-12-31');
  });

  it('CT-11: DMED 2027 is due on the last business day of February', () => {
    expect(due('2027-02', 'dmed')).toMatchObject({
      reference: '2026',
      dueDate: '2027-02-26',
      frequency: 'annual',
    });
  });

  it('adds DEFIS on March 31 and annual items only in their months', () => {
    expect(due('2027-03', 'defis')).toMatchObject({ reference: '2026', dueDate: '2027-03-31' });
    expect(due('2027-04', 'defis')).toBeUndefined();
    expect(due('2027-04', 'dmed')).toBeUndefined();
  });

  it('places invoices on the fixed day when configured', () => {
    const items = generateDeadlines('2026-12', {
      proLaboreDay: 10,
      invoiceMode: 'fixed_day',
      invoiceDay: 25,
    });
    expect(items.find((d) => d.type === 'invoices')?.dueDate).toBe('2026-12-25');
    expect(items.find((d) => d.type === 'pro_labore')?.dueDate).toBe('2026-12-10');
  });

  it('returns items sorted by due date', () => {
    const dates = generateDeadlines('2026-12', settings).map((d) => d.dueDate);
    expect(dates).toEqual([...dates].sort());
  });

  it('keeps every adjusted date on a business day in 2026 and 2027', () => {
    let month = '2026-01';
    for (let i = 0; i < 24; i++, month = addMonths(month, 1)) {
      const items = generateDeadlines(month, settings);
      for (const item of items.filter((d) => d.adjustment !== 'none')) {
        expect(isBusinessDay(item.dueDate), `${item.type} ${item.dueDate}`).toBe(true);
        expect(item.dueDate.slice(0, 7)).toBe(month);
      }
      expect(weekday(lastBusinessDayOfMonth(month))).not.toBe(0);
      expect(weekday(lastBusinessDayOfMonth(month))).not.toBe(6);
    }
  });

  it('rejects invalid days', () => {
    expect(() => generateDeadlines('2026-12', { ...settings, proLaboreDay: 31 })).toThrow();
    expect(() => generateDeadlines('2026-12', { ...settings, invoiceMode: 'fixed_day' })).toThrow();
  });
});

describe('deadlineStatus', () => {
  it('classifies deadlines (RF-13)', () => {
    expect(deadlineStatus('2026-12-21', '2026-12-22')).toEqual({
      status: 'overdue',
      daysUntil: -1,
    });
    expect(deadlineStatus('2026-12-21', '2026-12-21')).toEqual({
      status: 'due_today',
      daysUntil: 0,
    });
    expect(deadlineStatus('2026-12-21', '2026-12-06')).toEqual({
      status: 'upcoming',
      daysUntil: 15,
    });
    expect(deadlineStatus('2026-12-21', '2026-12-22', '2026-12-20T10:00:00Z').status).toBe('done');
  });
});
