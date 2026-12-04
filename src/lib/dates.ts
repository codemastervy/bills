/** Calendar dates as "YYYY-MM-DD", worked out in UTC so time zones and daylight saving never shift a day. */
export type Day = string;

export const parse = (d: Day) => {
  const [y, m, dd] = d.split('-').map(Number) as [number, number, number];
  return { y, m, d: dd };
};
export const fmt = (y: number, m: number, d: number): Day => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const toUtc = (d: Day) => {
  const p = parse(d);
  return Date.UTC(p.y, p.m - 1, p.d);
};
const fromUtc = (ms: number): Day => {
  const x = new Date(ms);
  return fmt(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate());
};

export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const addDays = (d: Day, n: number): Day => fromUtc(toUtc(d) + n * 86400_000);
export const diffDays = (a: Day, b: Day) => Math.round((toUtc(a) - toUtc(b)) / 86400_000);

/** Add months, keeping to `anchor` (the day of month the bill is really due) and clamping to short months. */
export function addMonths(d: Day, n: number, anchor?: number): Day {
  const p = parse(d);
  const total = p.y * 12 + (p.m - 1) + n;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return fmt(y, m, Math.min(anchor ?? p.d, daysInMonth(y, m)));
}

export const today = (now = new Date()): Day => fmt(now.getFullYear(), now.getMonth() + 1, now.getDate());

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Today", "Tomorrow", "In 3 days", "Tue 9 Dec", "3 days late". */
export function relative(d: Day, now: Day): string {
  const n = diffDays(d, now);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return '1 day late';
  if (n < 0) return `${-n} days late`;
  if (n < 7) return `In ${n} days`;
  return long(d, now);
}

export function long(d: Day, now?: Day): string {
  const p = parse(d);
  const wd = WEEKDAYS[new Date(toUtc(d)).getUTCDay()];
  const sameYear = now ? parse(now).y === p.y : false;
  return `${wd} ${p.d} ${MONTHS[p.m - 1]}${sameYear ? '' : ` ${p.y}`}`;
}

export const monthName = (m: number) => MONTHS[m - 1]!;
