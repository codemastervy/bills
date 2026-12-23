import { addDays, addMonths, diffDays, parse, type Day } from './dates';

export type Freq = 'weekly' | 'fortnightly' | 'fourweekly' | 'monthly' | 'bimonthly' | 'quarterly' | 'halfyearly' | 'yearly' | 'once';
export const FREQS: { id: Freq; label: string }[] = [
  { id: 'weekly', label: 'Every week' },
  { id: 'fortnightly', label: 'Every 2 weeks' },
  { id: 'fourweekly', label: 'Every 4 weeks' },
  { id: 'monthly', label: 'Every month' },
  { id: 'bimonthly', label: 'Every 2 months' },
  { id: 'quarterly', label: 'Every 3 months' },
  { id: 'halfyearly', label: 'Every 6 months' },
  { id: 'yearly', label: 'Every year' },
  { id: 'once', label: 'Once' },
];

export const CATEGORIES = ['Housing', 'Power & water', 'Phone & internet', 'Streaming', 'Software', 'Insurance', 'Transport', 'Loans', 'Health', 'Other'] as const;

export interface Payment {
  due: Day;
  paidOn: Day;
  /** Cents. */
  amount: number;
}

export interface Bill {
  id: string;
  name: string;
  /** Cents. */
  amount: number;
  freq: Freq;
  /** Next date it's due. */
  next: Day;
  /** Day of month it's really due (31 stays 31 after a short February). */
  anchor: number;
  category: string;
  autopay: boolean;
  notes: string;
  /** Paused bills stay in the list but don't count or remind. */
  paused: boolean;
  history: Payment[];
  /** Last day it can be due, for loans and fixed terms. Nothing after it counts. */
  until?: Day;
  /** Last date a reminder was shown for the current due date. */
  remindedFor?: Day;
}

export function newBill(p: Partial<Bill> & Pick<Bill, 'name' | 'amount' | 'freq' | 'next'>): Bill {
  return {
    id: crypto.randomUUID(),
    category: 'Other',
    autopay: false,
    notes: '',
    paused: false,
    history: [],
    anchor: parse(p.next).d,
    ...p,
  };
}

/** The due date after `d`, or null for a one-off. */
export function after(d: Day, freq: Freq, anchor: number): Day | null {
  switch (freq) {
    case 'weekly':
      return addDays(d, 7);
    case 'fortnightly':
      return addDays(d, 14);
    case 'fourweekly':
      return addDays(d, 28);
    case 'monthly':
      return addMonths(d, 1, anchor);
    case 'bimonthly':
      return addMonths(d, 2, anchor);
    case 'quarterly':
      return addMonths(d, 3, anchor);
    case 'halfyearly':
      return addMonths(d, 6, anchor);
    case 'yearly':
      return addMonths(d, 12, anchor);
    case 'once':
      return null;
  }
}

/** The due date after the current one, or null if that was the last. */
function following(b: Bill): Day | null {
  const d = after(b.next, b.freq, b.anchor);
  return d && b.until && d > b.until ? null : d;
}

/** Move on from the current due date. With nothing left to come, the bill is paused and `ended`. */
function advance(b: Bill): Bill {
  const d = following(b);
  return { ...b, next: d ?? b.next, paused: d ? b.paused : true, remindedFor: undefined };
}

/** Mark the current due date paid and move to the next one. A one-off, or the last of a fixed term, is paused once paid. */
export function pay(b: Bill, paidOn: Day, amount = b.amount): Bill {
  return { ...advance(b), history: [{ due: b.next, paidOn, amount }, ...b.history].slice(0, 120) };
}

/** Move to the next due date without recording a payment (a free month, a holiday). */
export const skip = (b: Bill): Bill => advance(b);

/** Undo the last payment. If paying it finished the bill, it's active again. */
export function unpay(b: Bill): Bill {
  const [last, ...rest] = b.history;
  if (!last) return b;
  const finished = last.due === b.next;
  return { ...b, history: rest, next: last.due, paused: finished ? false : b.paused };
}

/** Auto-pay bills whose date has passed are marked paid on their due dates. */
export function settleAutopay(bills: Bill[], now: Day): Bill[] {
  return bills.map((b) => {
    let x = b;
    for (let i = 0; i < 120 && x.autopay && !x.paused && x.next < now; i++) x = pay(x, x.next);
    return x;
  });
}

/** Every due date of a bill from `from` to `to` (inclusive). */
export function occurrences(b: Bill, from: Day, to: Day, max = 400): Day[] {
  if (b.paused) return [];
  const out: Day[] = [];
  let d: Day | null = b.next;
  while (d && d <= to && !(b.until && d > b.until) && out.length < max) {
    if (d >= from) out.push(d);
    d = after(d, b.freq, b.anchor);
  }
  return out;
}

const PER_MONTH: Record<Freq, number> = { weekly: 52 / 12, fortnightly: 26 / 12, fourweekly: 13 / 12, monthly: 1, bimonthly: 1 / 2, quarterly: 1 / 3, halfyearly: 1 / 6, yearly: 1 / 12, once: 0 };
/** What a bill costs in an average month, in cents. */
export const perMonth = (b: Bill) => (b.paused ? 0 : b.amount * PER_MONTH[b.freq]);

export type Bucket = 'late' | 'week' | 'month' | 'later';
export function bucket(d: Day, now: Day): Bucket {
  const n = diffDays(d, now);
  if (n < 0) return 'late';
  if (n <= 7) return 'week';
  if (n <= 31) return 'month';
  return 'later';
}

/** Total due between two dates, counting every repeat. */
export function dueBetween(bills: Bill[], from: Day, to: Day) {
  return bills.reduce((sum, b) => sum + occurrences(b, from, to).length * b.amount, 0);
}

/** Monthly cost by category, biggest first. */
export function byCategory(bills: Bill[]) {
  const m = new Map<string, number>();
  for (const b of bills) m.set(b.category, (m.get(b.category) ?? 0) + perMonth(b));
  return [...m].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
}

/** Bills due within `days` that haven't had a reminder for this due date yet. */
export function needsReminder(bills: Bill[], now: Day, days: number) {
  return bills.filter((b) => !b.paused && !b.autopay && diffDays(b.next, now) <= days && b.remindedFor !== b.next);
}

/** How the last payment compared with the one before, in cents; null if there's nothing to compare. */
export function priceChange(b: Bill): number | null {
  const [last, before] = b.history;
  return last && before && last.amount !== before.amount ? last.amount - before.amount : null;
}

export type Payday = 'weekly' | 'fortnightly' | 'monthly';
/** What to put aside every payday so every bill is covered when it lands, rounded up to a whole dollar. */
export const setAside = (bills: Bill[], every: Payday) => Math.ceil(bills.reduce((s, b) => s + perMonth(b), 0) / PER_MONTH[every] / 100) * 100;

/** Total actually paid in each of the last `n` months, oldest first. */
export function paidByMonth(bills: Bill[], now: Day, n = 6): { month: string; total: number }[] {
  const months = Array.from({ length: n }, (_, i) => addMonths(`${now.slice(0, 7)}-01`, i - n + 1).slice(0, 7));
  const sums = new Map(months.map((m) => [m, 0]));
  for (const b of bills) for (const h of b.history) if (sums.has(h.paidOn.slice(0, 7))) sums.set(h.paidOn.slice(0, 7), sums.get(h.paidOn.slice(0, 7))! + h.amount);
  return months.map((month) => ({ month, total: sums.get(month)! }));
}

/** A spreadsheet of every payment, newest first. Text that a spreadsheet would run as a formula is made plain. */
export function historyCsv(bills: Bill[]): string {
  const cell = (s: string) => `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  const rows = bills.flatMap((b) => b.history.map((h) => ({ b, h }))).sort((x, y) => y.h.paidOn.localeCompare(x.h.paidOn));
  return ['Paid on,Due,Bill,Category,Amount', ...rows.map(({ b, h }) => [h.paidOn, h.due, cell(b.name), cell(b.category), (h.amount / 100).toFixed(2)].join(','))].join('\r\n') + '\r\n';
}

export function money(cents: number, currency = 'NZD') {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: cents % 100 === 0 && Math.abs(cents) >= 100_000 ? 0 : 2 }).format(cents / 100);
}

/** "12.5" or "$1,200.00" -> cents; null if it isn't a number. */
export function parseMoney(s: string): number | null {
  const clean = s.replace(/[^0-9.-]/g, '');
  if (!clean || !/^-?\d*\.?\d{0,2}$/.test(clean)) return null;
  const n = Math.round(Number(clean) * 100);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
