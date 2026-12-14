import { describe, expect, it } from 'vitest';
import { generateDeadlines } from '../../../tax-engine';
import { calendarEvents, deadlineTitle, renderCalendar } from './calendar-feed';

const settings = { proLaboreDay: 5, invoiceMode: 'last_business_day' as const };
const stamp = new Date('2026-12-06T12:00:00Z');

function feedOf(month: string): string {
  return renderCalendar(calendarEvents('company-1', generateDeadlines(month, settings)), stamp);
}

describe('calendar feed (PRD RF-14)', () => {
  it('CT-10: December 2026', async () => {
    await expect(feedOf('2026-12')).toMatchFileSnapshot('__snapshots__/ct-10-2026-12.ics');
  });

  it('CT-11: February 2027, with the DMED', async () => {
    await expect(feedOf('2027-02')).toMatchFileSnapshot('__snapshots__/ct-11-2027-02.ics');
  });

  it('makes all-day events with a stable id and an alarm at 9 a.m. the day before', () => {
    const feed = feedOf('2026-12');
    const das = feed.split('BEGIN:VEVENT').find((e) => e.includes('UID:das-2026-11'))!;

    expect(das).toContain('UID:das-2026-11.company-1@psienquadre\r\n');
    expect(das).toContain('DTSTART;VALUE=DATE:20261221\r\n');
    expect(das).toContain('DTEND;VALUE=DATE:20261222\r\n');
    expect(das).toContain('DTSTAMP:20261206T120000Z\r\n');
    expect(das).toContain('TRIGGER:-PT15H\r\n');
  });

  it('uses CRLF and folds lines longer than 75 octets', () => {
    const feed = renderCalendar([{ uid: 'x', date: '2026-12-21', title: 'á'.repeat(60) }], stamp);

    expect(feed.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(feed.replace(/\r\n/g, '')).not.toContain('\n');
    for (const line of feed.split('\r\n')) {
      expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    }
    const unfolded = feed.replace(/\r\n /g, '');
    expect(unfolded).toContain(`SUMMARY:${'á'.repeat(60)}\r\n`);
  });

  it('escapes text values', () => {
    const feed = renderCalendar([{ uid: 'x', date: '2026-12-21', title: 'a, b; c\\d' }], stamp);
    expect(feed).toContain('SUMMARY:a\\, b\\; c\\\\d\r\n');
  });

  it('gives every obligation a generic title, with no amounts or patients', () => {
    expect(deadlineTitle('pro_labore', '2026-12')).toBe('Pagar o pró-labore de 12/2026');
    expect(deadlineTitle('invoices', '2026-12')).toBe('Emitir as notas de 12/2026');
    expect(deadlineTitle('das', '2026-11')).toBe('Pagar o DAS de 11/2026');
    expect(deadlineTitle('darf_inss_irrf', '2026-11')).toBe(
      'Pagar o DARF de INSS e IRRF de 11/2026',
    );
    expect(deadlineTitle('dctfweb', '2026-11')).toBe('Enviar a DCTFWeb de 11/2026');
    expect(deadlineTitle('dmed', '2026')).toBe('Entregar a DMED de 2026');
    expect(deadlineTitle('defis', '2026')).toBe('Entregar a DEFIS de 2026');
  });
});
