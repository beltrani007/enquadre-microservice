import { addDays, type DeadlineType, type IsoDate } from '../../../tax-engine';

/** One all-day event of the feed. */
export interface CalendarEvent {
  uid: string;
  date: IsoDate;
  title: string;
}

const TITLES: Record<DeadlineType, string> = {
  pro_labore: 'Pagar o pró-labore',
  invoices: 'Emitir as notas',
  das: 'Pagar o DAS',
  darf_inss_irrf: 'Pagar o DARF de INSS e IRRF',
  dctfweb: 'Enviar a DCTFWeb',
  dmed: 'Entregar a DMED',
  defis: 'Entregar a DEFIS',
};

/** `2026-11` → `11/2026`; years stay as they are. */
function displayReference(reference: string): string {
  return reference.length === 7 ? `${reference.slice(5)}/${reference.slice(0, 4)}` : reference;
}

/**
 * Generic title of an obligation (PRD RNF-04): never a patient, an amount or
 * a count, because calendar apps show titles on locked screens and share them.
 */
export function deadlineTitle(type: DeadlineType, reference: string): string {
  return `${TITLES[type]} de ${displayReference(reference)}`;
}

/** One event per deadline, with a UID that stays the same across fetches and token renewals. */
export function calendarEvents(
  companyId: string,
  deadlines: readonly { type: DeadlineType; reference: string; dueDate: IsoDate }[],
): CalendarEvent[] {
  return deadlines
    .map((d) => ({
      uid: `${d.type}-${d.reference}.${companyId}@psienquadre`,
      date: d.dueDate,
      title: deadlineTitle(d.type, d.reference),
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.uid.localeCompare(b.uid));
}

const DESCRIPTION = 'Abra o PSIEnquadre para ver os detalhes e marcar como feito.';

/** RFC 5545 TEXT escaping. */
function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Octets of one character in UTF-8. */
function utf8Length(char: string): number {
  const code = char.codePointAt(0) ?? 0;
  if (code < 0x80) return 1;
  if (code < 0x800) return 2;
  return code < 0x10000 ? 3 : 4;
}

/** RFC 5545 folding: lines of at most 75 octets, continued with CRLF and a space. */
function fold(line: string): string {
  const parts: string[] = [];
  let current = '';
  let octets = 0;
  for (const char of line) {
    const size = utf8Length(char);
    if (octets + size > 75) {
      parts.push(current);
      current = ' ';
      octets = 1;
    }
    current += char;
    octets += size;
  }
  parts.push(current);
  return parts.join('\r\n');
}

const compactDate = (date: IsoDate) => date.replace(/-/g, '');

function compactTimestamp(at: Date): string {
  return `${at.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
}

/**
 * The iCalendar feed (PRD RF-14): explicit all-day events instead of RRULE,
 * because "the 20th or the next business day" does not fit a recurrence rule.
 * Each event has an alarm at 9 a.m. on the day before (15 hours before midnight).
 */
export function renderCalendar(events: readonly CalendarEvent[], stamp: Date): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//PSIEnquadre//Prazos//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:PSIEnquadre',
    'X-WR-CALDESC:Prazos fiscais e do pró-labore',
    'REFRESH-INTERVAL;VALUE=DURATION:PT12H',
    'X-PUBLISHED-TTL:PT12H',
  ];
  for (const event of events) {
    const title = escapeText(event.title);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.uid}`,
      `DTSTAMP:${compactTimestamp(stamp)}`,
      `DTSTART;VALUE=DATE:${compactDate(event.date)}`,
      `DTEND;VALUE=DATE:${compactDate(addDays(event.date, 1))}`,
      `SUMMARY:${title}`,
      `DESCRIPTION:${escapeText(DESCRIPTION)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${title}`,
      'TRIGGER:-PT15H',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map((line) => `${fold(line)}\r\n`).join('');
}
