import { FREQS, type Bill, type Payday } from './bills';
import { isDay } from './dates';
import { usePersisted } from './persist';

export interface Settings {
  currency: string;
  remindDays: number;
  notify: boolean;
  /** How often you're paid, for working out what to put aside. */
  payday: Payday;
}
export interface Data {
  version: 1;
  bills: Bill[];
  settings: Settings;
}

const KEY = 'bills.v1';
export const DEFAULTS: Settings = { currency: 'NZD', remindDays: 3, notify: false, payday: 'fortnightly' };

const empty = (): Data => ({ version: 1, bills: [], settings: DEFAULTS });

const text = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
const cents = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
/** A currency code the browser can format; anything else would stop the app opening. */
const currencyOk = (x: unknown): x is string => {
  try {
    return typeof x === 'string' && !!new Intl.NumberFormat(undefined, { style: 'currency', currency: x });
  } catch {
    return false;
  }
};

function cleanBill(b: Partial<Bill> | null): Bill {
  if (typeof b?.id !== 'string' || typeof b.name !== 'string' || !cents(b.amount) || !isDay(b.next)) throw new Error('A bill in that file is damaged.');
  const anchor = Number(b.anchor);
  return {
    id: b.id,
    name: b.name,
    amount: Math.round(b.amount),
    freq: FREQS.some((f) => f.id === b.freq) ? b.freq! : 'monthly',
    next: b.next,
    anchor: Number.isInteger(anchor) && anchor >= 1 && anchor <= 31 ? anchor : Number(b.next.slice(8)),
    category: text(b.category, 60) || 'Other',
    autopay: b.autopay === true,
    notes: text(b.notes, 500),
    paused: b.paused === true,
    history: (Array.isArray(b.history) ? b.history : []).filter((h) => isDay(h?.due) && isDay(h.paidOn) && cents(h.amount)),
    ...(isDay(b.until) ? { until: b.until } : {}),
    ...(isDay(b.remindedFor) ? { remindedFor: b.remindedFor } : {}),
  };
}

/** Checks an import (or what's stored) has the right shape, and repairs what it can. Throws a readable error. */
export function validate(x: unknown): Data {
  const d = x as Partial<Data>;
  if (!d || typeof d !== 'object' || !Array.isArray(d.bills)) throw new Error("That file isn't a Bills backup.");
  const s: Partial<Settings> = d.settings && typeof d.settings === 'object' ? d.settings : {};
  return {
    version: 1,
    bills: [...new Map(d.bills.map(cleanBill).map((b) => [b.id, b])).values()],
    settings: {
      currency: currencyOk(s.currency) ? s.currency : DEFAULTS.currency,
      remindDays: Number.isInteger(s.remindDays) && s.remindDays! >= 0 && s.remindDays! <= 31 ? s.remindDays! : DEFAULTS.remindDays,
      notify: s.notify === true,
      payday: s.payday === 'weekly' || s.payday === 'monthly' ? s.payday : DEFAULTS.payday,
    },
  };
}

/** App state saved to this device on every change, and kept in step across open tabs. */
export const useData = () => usePersisted(KEY, validate, empty);

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
