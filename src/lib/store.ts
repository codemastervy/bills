import { useEffect, useState } from 'react';
import type { Bill } from './bills';

export interface Settings {
  currency: string;
  remindDays: number;
  notify: boolean;
}
export interface Data {
  version: 1;
  bills: Bill[];
  settings: Settings;
}

const KEY = 'bills.v1';
export const DEFAULTS: Settings = { currency: 'NZD', remindDays: 3, notify: false };

export function load(): Data {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return validate(JSON.parse(raw));
  } catch {
    /* fall through to empty */
  }
  return { version: 1, bills: [], settings: DEFAULTS };
}

/** Checks an import (or what's stored) has the right shape. Throws a readable error. */
export function validate(x: unknown): Data {
  const d = x as Partial<Data>;
  if (!d || typeof d !== 'object' || !Array.isArray(d.bills)) throw new Error("That file isn't a Bills backup.");
  for (const b of d.bills) {
    if (typeof b?.id !== 'string' || typeof b.name !== 'string' || typeof b.amount !== 'number' || !/^\d{4}-\d{2}-\d{2}$/.test(String(b.next))) {
      throw new Error('A bill in that file is damaged.');
    }
  }
  return {
    version: 1,
    bills: (d.bills as Partial<Bill>[]).map((b) => ({ category: 'Other', autopay: false, notes: '', paused: false, history: [], anchor: Number(String(b.next).slice(8)), ...b }) as Bill),
    settings: { ...DEFAULTS, ...(d.settings ?? {}) },
  };
}

/** App state saved to this device on every change, and kept in step across open tabs. */
export function useData() {
  const [data, setData] = useState<Data>(load);
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(data));
  }, [data]);
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key === KEY && e.newValue) {
        try {
          setData(validate(JSON.parse(e.newValue)));
        } catch {
          /* ignore */
        }
      }
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);
  return [data, setData] as const;
}

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
