import { addDays, addMonths, diffDays, parse, type Day } from './dates';

export type Freq = 'weekly' | 'fortnightly' | 'monthly' | 'quarterly' | 'yearly' | 'once';
export const FREQS: { id: Freq; label: string }[] = [
  { id: 'weekly', label: 'Every week' },
  { id: 'fortnightly', label: 'Every 2 weeks' },
  { id: 'monthly', label: 'Every month' },
  { id: 'quarterly', label: 'Every 3 months' },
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
    case 'monthly':
      return addMonths(d, 1, anchor);
    case 'quarterly':
      return addMonths(d, 3, anchor);
    case 'yearly':
      return addMonths(d, 12, anchor);
    case 'once':
      return null;
  }
}

/** Mark the current due date paid and move to the next one. A one-off is paused once paid. */
export function pay(b: Bill, paidOn: Day, amount = b.amount): Bill {
  const following = after(b.next, b.freq, b.anchor);
  return {
    ...b,
    history: [{ due: b.next, paidOn, amount }, ...b.history].slice(0, 120),
    next: following ?? b.next,
    paused: following ? b.paused : true,
    remindedFor: undefined,
  };
}

/** Undo the last payment. */
export function unpay(b: Bill): Bill {
  const [last, ...rest] = b.history;
  if (!last) return b;
  return { ...b, history: rest, next: last.due, paused: b.freq === 'once' ? false : b.paused };
}

/** Every due date of a bill from `from` to `to` (inclusive). */
export function occurrences(b: Bill, from: Day, to: Day, max = 400): Day[] {
  if (b.paused) return [];
  const out: Day[] = [];
  let d: Day | null = b.next;
  while (d && d <= to && out.length < max) {
    if (d >= from) out.push(d);
    d = after(d, b.freq, b.anchor);
  }
  return out;
}

const PER_MONTH: Record<Freq, number> = { weekly: 52 / 12, fortnightly: 26 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12, once: 0 };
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
