import type { Bill } from './bills';
import { addDays } from './dates';

const RRULE: Record<Bill['freq'], string | null> = {
  weekly: 'FREQ=WEEKLY',
  fortnightly: 'FREQ=WEEKLY;INTERVAL=2',
  fourweekly: 'FREQ=WEEKLY;INTERVAL=4',
  monthly: 'FREQ=MONTHLY',
  bimonthly: 'FREQ=MONTHLY;INTERVAL=2',
  quarterly: 'FREQ=MONTHLY;INTERVAL=3',
  halfyearly: 'FREQ=MONTHLY;INTERVAL=6',
  yearly: 'FREQ=YEARLY',
  once: null,
};

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const bytes = (s: string) => new TextEncoder().encode(s).length;
/** Lines over 75 bytes are folded, as the spec asks, without cutting a character (or emoji) in half. */
const fold = (line: string) => {
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (bytes(cur + ch) > 75) {
      out.push(cur);
      cur = ' ';
    }
    cur += ch;
  }
  return [...out, cur].join('\r\n');
};

/** When the alert goes off: days before, or 9am on the day. */
const trigger = (days: number) => (days > 0 ? `TRIGGER:-P${days}D` : 'TRIGGER:PT9H');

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
    // 29 February only comes round in leap years; in the others it's due on the 28th.
    if (b.freq === 'yearly' && b.anchor === 29 && b.next.slice(5, 7) === '02') rule += ';BYMONTH=2;BYMONTHDAY=-1';
    if (rule && b.until) rule += `;UNTIL=${b.until.replace(/-/g, '')}`;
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
      ...(!b.autopay ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(b.name)} is due`, trigger(remindDays), 'END:VALARM'] : []),
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
