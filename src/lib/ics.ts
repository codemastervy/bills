import type { Bill } from './bills';
import { addDays } from './dates';

const RRULE: Record<Bill['freq'], string | null> = {
  weekly: 'FREQ=WEEKLY',
  fortnightly: 'FREQ=WEEKLY;INTERVAL=2',
  monthly: 'FREQ=MONTHLY',
  quarterly: 'FREQ=MONTHLY;INTERVAL=3',
  yearly: 'FREQ=YEARLY',
  once: null,
};

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** Lines over 75 octets are folded, as the spec asks. */
const fold = (line: string) => {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = ' ' + rest.slice(74);
  }
  out.push(rest);
  return out.join('\r\n');
};

/**
 * An iCalendar file with one all-day repeating event per bill, and an alarm `remindDays` before.
 * Monthly bills due on the 29th-31st use BYMONTHDAY=-1 when that's the last day, so short months still get one.
 */
export function toIcs(bills: Bill[], money: (c: number) => string, remindDays: number, stamp = new Date()): string {
  const dt = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bills//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Bills'];
  for (const b of bills) {
    if (b.paused) continue;
    const start = b.next.replace(/-/g, '');
    let rule = RRULE[b.freq];
    if (rule && rule.startsWith('FREQ=MONTHLY') && b.anchor >= 29) rule += ';BYMONTHDAY=' + (b.anchor === 31 ? '-1' : `${b.anchor},-1;BYSETPOS=1`);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${b.id}@bills`,
      `DTSTAMP:${dt}`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${addDays(b.next, 1).replace(/-/g, '')}`,
      `SUMMARY:${esc(`${b.name} ${money(b.amount)}${b.autopay ? ' (auto-pay)' : ''}`)}`,
      ...(b.notes ? [`DESCRIPTION:${esc(b.notes)}`] : []),
      `CATEGORIES:${esc(b.category)}`,
      ...(rule ? [`RRULE:${rule}`] : []),
      ...(remindDays > 0 && !b.autopay ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(b.name)} is due`, `TRIGGER:-P${remindDays}D`, 'END:VALARM'] : []),
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
