import { useMemo, useState } from 'react';
import { occurrences, type Bill } from '../lib/bills';
import { addDays, addMonths, long, monthGrid, monthName, parse, type Day } from '../lib/dates';

/** A calendar page: what lands on each day, with the bills for the chosen day listed underneath. */
export function MonthView({ bills, now, money, onOpen }: { bills: Bill[]; now: Day; money: (c: number) => string; onOpen: (b: Bill) => void }) {
  const [month, setMonth] = useState<Day>(`${now.slice(0, 7)}-01`);
  const [picked, setPicked] = useState<Day>(now);
  const weeks = useMemo(() => monthGrid(month), [month]);
  const due = useMemo(() => {
    const m = new Map<Day, Bill[]>();
    const last = addDays(addMonths(month, 1, 1), 6);
    for (const b of bills) for (const d of occurrences(b, addDays(month, -6), last)) m.set(d, [...(m.get(d) ?? []), b]);
    return m;
  }, [bills, month]);
  const inMonth = (d: Day) => d.slice(0, 7) === month.slice(0, 7);
  const total = [...due].reduce((s, [d, list]) => (inMonth(d) ? s + list.reduce((t, b) => t + b.amount, 0) : s), 0);
  const { y, m } = parse(month);
  const list = due.get(picked) ?? [];
  const nav = 'h-11 w-11 rounded-lg border border-line text-lg';
  return (
    <section aria-label="Calendar" className="rounded-xl border border-line bg-card p-3 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <button onClick={() => setMonth(addMonths(month, -1, 1))} aria-label="Previous month" className={nav}>
          ‹
        </button>
        <h2 className="text-center font-semibold" aria-live="polite">
          {monthName(m)} {y} <span className="block text-sm font-normal text-muted">{money(total)} still to come</span>
        </h2>
        <button onClick={() => setMonth(addMonths(month, 1, 1))} aria-label="Next month" className={nav}>
          ›
        </button>
      </div>
      <table className="w-full table-fixed border-collapse text-center text-sm">
        <thead>
          <tr className="text-muted">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <th key={d} scope="col" className="py-1 font-medium">
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w[0]}>
              {w.map((d) => {
                const here = due.get(d) ?? [];
                return (
                  <td key={d} className="p-0.5">
                    <button
                      onClick={() => setPicked(d)}
                      aria-pressed={d === picked}
                      aria-label={`${long(d, now)}, ${here.length ? `${here.length} due` : 'nothing due'}`}
                      className={`flex h-14 w-full flex-col items-center justify-center rounded-lg ${d === picked ? 'bg-accent-soft' : ''} ${inMonth(d) ? '' : 'opacity-40'}`}
                    >
                      <span className={d === now ? 'font-bold text-accent underline underline-offset-4' : ''}>{parse(d).d}</span>
                      <span className={`max-w-full truncate text-[0.7rem] ${d < now ? 'text-late' : 'text-muted'}`}>{here.length ? money(here.reduce((s, b) => s + b.amount, 0)) : '\u00a0'}</span>
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="mt-4 text-sm font-semibold">{long(picked, now)}</h3>
      {list.length === 0 ? (
        <p className="text-sm text-muted">Nothing due.</p>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((b) => (
            <li key={b.id}>
              <button onClick={() => onOpen(b)} className="flex min-h-11 w-full items-center justify-between gap-3 text-left">
                <span className="truncate">{b.name}</span>
                <span className="font-medium">{money(b.amount)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
