import { useEffect, useMemo, useRef, useState } from 'react';
import { BillForm } from './components/BillForm';
import { MonthView } from './components/MonthView';
import { PayDialog } from './components/PayDialog';
import { bucket, byCategory, dueBetween, FREQS, historyCsv, money as fmtMoney, needsReminder, occurrences, paidByMonth, pay, perMonth, priceChange, setAside, settleAutopay, skip, unpay, type Bill, type Bucket, type Payday } from './lib/bills';
import { addDays, long, monthName, relative, today, type Day } from './lib/dates';
import { toIcs } from './lib/ics';
import { notify } from './lib/notify';
import { download, useData, validate } from './lib/store';

type Tab = 'upcoming' | 'all' | 'spending' | 'settings';
const TABS: { id: Tab; label: string }[] = [
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'all', label: 'All bills' },
  { id: 'spending', label: 'Spending' },
  { id: 'settings', label: 'Settings' },
];
const BUCKETS: { id: Bucket; label: string }[] = [
  { id: 'late', label: 'Late' },
  { id: 'week', label: 'Next 7 days' },
  { id: 'month', label: 'This month' },
  { id: 'later', label: 'Later' },
];

export function App() {
  const [data, setData] = useData();
  const [tab, setTab] = useState<Tab>(() => (TABS.some((t) => `#${t.id}` === location.hash) ? (location.hash.slice(1) as Tab) : 'upcoming'));
  const [editing, setEditing] = useState<Bill | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [now, setNow] = useState(today);
  const [paying, setPaying] = useState<Bill | null>(null);
  const [toast, setToast] = useState<{ text: string; before: Bill } | null>(null);
  const { bills, settings } = data;
  const money = (c: number) => fmtMoney(c, settings.currency);

  useEffect(() => {
    history.replaceState(null, '', `#${tab}`);
  }, [tab]);
  // Roll over at midnight and when the app comes back to the front.
  useEffect(() => {
    const tick = () => setNow(today());
    const id = setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  useEffect(() => {
    setData((d) => {
      const settled = settleAutopay(d.bills, now);
      return settled.some((b, i) => b !== d.bills[i]) ? { ...d, bills: settled } : d;
    });
  }, [now, setData]);
  // Reminders, while the app is open (a web app can't wake itself up; the calendar export covers the rest).
  useEffect(() => {
    if (!settings.notify || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const due = needsReminder(bills, now, settings.remindDays);
    if (!due.length) return;
    for (const b of due) void notify(`${b.name}: ${money(b.amount)}`, { body: `Due ${relative(b.next, now).toLowerCase()}`, tag: `${b.id}:${b.next}` });
    const ids = new Set(due.map((b) => b.id));
    setData((d) => ({ ...d, bills: d.bills.map((b) => (ids.has(b.id) ? { ...b, remindedFor: b.next } : b)) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bills, now, settings.notify, settings.remindDays]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(id);
  }, [toast]);

  const save = (edited: Bill) => {
    const b = settleAutopay([edited], now)[0]!;
    setData((d) => ({ ...d, bills: d.bills.some((x) => x.id === b.id) ? d.bills.map((x) => (x.id === b.id ? b : x)) : [...d.bills, b] }));
    setFormOpen(false);
  };
  const update = (id: string, fn: (b: Bill) => Bill) => setData((d) => ({ ...d, bills: d.bills.map((b) => (b.id === id ? fn(b) : b)) }));
  /** Change a bill and offer to put it back. */
  const change = (b: Bill, text: string, fn: (b: Bill) => Bill) => {
    update(b.id, fn);
    setPaying(null);
    setToast({ text, before: b });
  };
  const open = (b: Bill | null) => {
    setEditing(b);
    setFormOpen(true);
  };

  const active = bills.filter((b) => !b.paused);
  const monthly = active.reduce((s, b) => s + perMonth(b), 0);
  const next30 = dueBetween(active, now, addDays(now, 30));

  return (
    <div className="mx-auto max-w-5xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4 py-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Bills</h1>
          <p className="text-muted">{bills.length ? `${active.length} active · ${money(monthly)} a month` : 'Everything you pay regularly, in one place.'}</p>
        </div>
        <button onClick={() => open(null)} className="h-11 rounded-lg bg-accent px-5 font-semibold text-paper">
          + Add bill
        </button>
      </header>

      {bills.length > 0 && (
        <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Totals">
          <Stat label="Next 30 days" value={money(next30)} />
          <Stat label="Per month" value={money(monthly)} />
          <Stat label="Per year" value={money(monthly * 12)} />
          <Stat label="Late" value={String(active.filter((b) => b.next < now).length)} tone={active.some((b) => b.next < now) ? 'late' : undefined} />
        </section>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:static sm:mb-5 sm:border-0 sm:bg-transparent sm:pb-0">
        <ul className="mx-auto flex max-w-5xl sm:gap-1">
          {TABS.map((t) => (
            <li key={t.id} className="flex-1 sm:flex-none">
              <button
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? 'page' : undefined}
                className={`h-14 w-full px-3 text-sm font-medium sm:h-10 sm:rounded-lg ${tab === t.id ? 'text-accent sm:bg-accent-soft' : 'text-muted hover:text-ink'}`}
              >
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <main>
        {bills.length === 0 && tab !== 'settings' ? (
          <Empty onAdd={() => open(null)} onSample={() => setData((d) => ({ ...d, bills: sample(now) }))} />
        ) : tab === 'upcoming' ? (
          <Upcoming bills={active} now={now} money={money} onPay={(b) => change(b, `${b.name} marked paid.`, (x) => pay(x, now))} onOther={setPaying} onOpen={open} />
        ) : tab === 'all' ? (
          <AllBills bills={bills} now={now} money={money} onOpen={open} onPause={(id) => update(id, (b) => ({ ...b, paused: !b.paused }))} onUndo={(id) => update(id, unpay)} />
        ) : tab === 'spending' ? (
          <Spending bills={bills} now={now} money={money} payday={settings.payday} onPayday={(payday) => setData((d) => ({ ...d, settings: { ...d.settings, payday } }))} />
        ) : (
          <SettingsTab data={data} setData={setData} money={money} />
        )}
      </main>

      <BillForm
        bill={editing}
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSave={save}
        onDelete={(id) => {
          setData((d) => ({ ...d, bills: d.bills.filter((b) => b.id !== id) }));
          setFormOpen(false);
        }}
      />
      <PayDialog
        bill={paying}
        now={now}
        onClose={() => setPaying(null)}
        onPay={(paidOn, amount, keep) => paying && change(paying, `${paying.name} marked paid.`, (b) => ({ ...pay(b, paidOn, amount), ...(keep ? { amount } : {}) }))}
        onSkip={() => paying && change(paying, `${paying.name} skipped.`, skip)}
      />
      {toast && (
        <div role="status" className="fixed inset-x-4 bottom-20 z-20 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl bg-ink px-4 py-2 text-paper shadow-lg sm:bottom-6">
          <span className="truncate">{toast.text}</span>
          <button
            onClick={() => {
              update(toast.before.id, () => toast.before);
              setToast(null);
            }}
            className="h-11 shrink-0 px-2 font-semibold underline underline-offset-4"
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'late' }) {
  return (
    <div className={`rounded-xl border border-line p-4 ${tone === 'late' ? 'bg-late-soft' : 'bg-card'}`}>
      <div className="text-sm text-muted">{label}</div>
      <div className={`mt-1 text-2xl font-semibold ${tone === 'late' ? 'text-late' : ''}`}>{value}</div>
    </div>
  );
}

function Empty({ onAdd, onSample }: { onAdd: () => void; onSample: () => void }) {
  return (
    <div className="rounded-2xl border border-dashed border-line p-8 text-center">
      <h2 className="text-xl font-semibold">No bills yet</h2>
      <p className="mx-auto mt-2 max-w-md text-muted">Add rent, power, phone, subscriptions: anything that comes round again. Everything stays on this device.</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button onClick={onAdd} className="h-11 rounded-lg bg-accent px-5 font-semibold text-paper">
          Add your first bill
        </button>
        <button onClick={onSample} className="h-11 rounded-lg border border-line px-5 font-medium">
          Try with examples
        </button>
      </div>
    </div>
  );
}

function Upcoming({ bills, now, money, onPay, onOther, onOpen }: { bills: Bill[]; now: Day; money: (c: number) => string; onPay: (b: Bill) => void; onOther: (b: Bill) => void; onOpen: (b: Bill) => void }) {
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const sorted = [...bills].sort((a, b) => a.next.localeCompare(b.next) || a.name.localeCompare(b.name));
  // Repeats inside the next two months, so a weekly bill shows each time it's due.
  const repeats = useMemo(() => {
    const out: { b: Bill; d: Day }[] = [];
    for (const b of bills) for (const d of occurrences(b, addDays(b.next, 1), addDays(now, 60))) out.push({ b, d });
    return out.sort((x, y) => x.d.localeCompare(y.d));
  }, [bills, now]);
  return (
    <div className="space-y-6">
      <div role="group" aria-label="View" className="flex gap-1">
        {(['list', 'calendar'] as const).map((v) => (
          <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`h-11 rounded-lg px-4 text-sm font-medium capitalize ${view === v ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink'}`}>
            {v}
          </button>
        ))}
      </div>
      {bills.length === 0 && <p className="text-muted">Nothing coming up: every bill is paused or finished.</p>}
      {view === 'calendar' && <MonthView bills={bills} now={now} money={money} onOpen={onOpen} />}
      {view === 'list' && BUCKETS.map(({ id, label }) => {
        const list = sorted.filter((b) => bucket(b.next, now) === id);
        if (!list.length) return null;
        return (
          <section key={id}>
            <h2 className={`mb-2 text-sm font-semibold tracking-wide uppercase ${id === 'late' ? 'text-late' : 'text-muted'}`}>
              {label} <span className="font-normal">· {money(list.reduce((s, b) => s + b.amount, 0))}</span>
            </h2>
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
              {list.map((b) => (
                <li key={b.id} className="flex items-center gap-3 px-4 py-3">
                  <button onClick={() => onOpen(b)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate font-medium">{b.name}</span>
                    <span className={`text-sm ${b.next < now ? 'text-late' : 'text-muted'}`}>
                      {relative(b.next, now)}
                      {bucket(b.next, now) !== 'later' && bucket(b.next, now) !== 'month' ? ` · ${long(b.next, now)}` : ''} · {b.category}
                    </span>
                  </button>
                  <button onClick={() => onOther(b)} aria-label={`${b.name}, ${money(b.amount)}: paid a different amount, or skip`} className="h-11 text-right font-semibold underline decoration-line decoration-dotted underline-offset-4 hover:decoration-accent">
                    {money(b.amount)}
                  </button>
                  {b.autopay ? (
                    <span className="w-20 text-center text-xs text-muted">Auto-pay</span>
                  ) : (
                    <button onClick={() => onPay(b)} aria-label={`Mark ${b.name} paid`} className="h-11 w-20 rounded-lg border border-line text-sm font-medium hover:border-accent hover:text-accent">
                      Paid
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {view === 'list' && repeats.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted uppercase">Coming round again</h2>
          <ul className="grid gap-x-6 text-sm sm:grid-cols-2">
            {repeats.slice(0, 30).map(({ b, d }) => (
              <li key={b.id + d} className="flex justify-between border-b border-line py-2">
                <span>
                  <span className="text-muted">{long(d, now)}</span> · {b.name}
                </span>
                <span>{money(b.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function AllBills({ bills, now, money, onOpen, onPause, onUndo }: { bills: Bill[]; now: Day; money: (c: number) => string; onOpen: (b: Bill) => void; onPause: (id: string) => void; onUndo: (id: string) => void }) {
  const [q, setQ] = useState('');
  const list = bills.filter((b) => `${b.name} ${b.category} ${b.notes}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => Number(a.paused) - Number(b.paused) || a.name.localeCompare(b.name));
  return (
    <div>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search bills" aria-label="Search bills" className="mb-4 h-11 w-full rounded-lg border border-line bg-card px-3 sm:max-w-sm" />
      <div className="grid gap-3 md:grid-cols-2">
        {list.map((b) => (
          <article key={b.id} className={`rounded-xl border border-line bg-card p-4 ${b.paused ? 'opacity-60' : ''}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="truncate font-semibold">{b.name}</h3>
                <p className="text-sm text-muted">
                  {FREQS.find((f) => f.id === b.freq)?.label} · {b.category}
                  {b.autopay && ' · Auto-pay'}
                  {b.paused && ' · Paused'}
                </p>
              </div>
              <div className="text-right">
                <div className="font-semibold">{money(b.amount)}</div>
                {b.freq !== 'monthly' && b.freq !== 'once' && <div className="text-xs text-muted">{money(perMonth(b))}/mo</div>}
              </div>
            </div>
            {!b.paused && <p className="mt-2 text-sm">Next: {long(b.next, now)}{b.until && ` · last one by ${long(b.until, now)}`}</p>}
            {priceChange(b) !== null && (
              <p className={`mt-1 text-sm ${priceChange(b)! > 0 ? 'text-late' : 'text-accent'}`}>
                {priceChange(b)! > 0 ? 'Up' : 'Down'} {money(Math.abs(priceChange(b)!))} on the payment before
              </p>
            )}
            {b.notes && <p className="mt-1 text-sm whitespace-pre-line text-muted">{b.notes}</p>}
            {b.history.length > 0 && (
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-muted">
                  Paid {b.history.length} time{b.history.length === 1 ? '' : 's'} · last {long(b.history[0]!.paidOn, now)}
                </summary>
                <ul className="mt-1 max-h-40 overflow-auto">
                  {b.history.map((h, i) => (
                    <li key={i} className="flex justify-between py-0.5">
                      <span>
                        {long(h.due, now)}
                        {h.paidOn !== h.due && <span className="text-muted"> (paid {long(h.paidOn, now)})</span>}
                      </span>
                      <span>{money(h.amount)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              <button onClick={() => onOpen(b)} className="h-11 rounded-lg border border-line px-3">
                Edit
              </button>
              <button onClick={() => onPause(b.id)} className="h-11 rounded-lg border border-line px-3">
                {b.paused ? 'Resume' : 'Pause'}
              </button>
              {b.history.length > 0 && (
                <button onClick={() => onUndo(b.id)} className="h-11 rounded-lg px-3 text-muted hover:text-ink">
                  Undo last payment
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      {list.length === 0 && <p className="text-muted">Nothing matches “{q}”.</p>}
    </div>
  );
}

function Spending({ bills, now, money, payday, onPayday }: { bills: Bill[]; now: Day; money: (c: number) => string; payday: Payday; onPayday: (p: Payday) => void }) {
  const months = paidByMonth(bills, now);
  const most = Math.max(...months.map((m) => m.total));
  const cats = byCategory(bills);
  const total = cats.reduce((s, [, v]) => s + v, 0);
  const top = [...bills].filter((b) => !b.paused).sort((a, b) => perMonth(b) - perMonth(a)).slice(0, 5);
  const subs = bills.filter((b) => !b.paused && (b.category === 'Streaming' || b.category === 'Software'));
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-xl border border-line bg-card p-5">
        <h2 className="font-semibold">By category, per month</h2>
        <ul className="mt-4 space-y-3">
          {cats.map(([c, v]) => (
            <li key={c}>
              <div className="flex justify-between text-sm">
                <span>{c}</span>
                <span>
                  {money(v)} <span className="text-muted">· {Math.round((v / total) * 100)}%</span>
                </span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-accent-soft">
                <div className="h-2 rounded-full bg-accent" style={{ width: `${(v / cats[0]![1]) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </section>
      <div className="space-y-6">
        <section className="rounded-xl border border-line bg-card p-5">
          <h2 className="font-semibold">Put aside each payday</h2>
          <p className="mt-2 text-3xl font-semibold">{money(setAside(bills, payday))}</p>
          <p className="mt-1 text-sm text-muted">Enough to cover every bill when it lands, yearly ones included.</p>
          <label className="mt-3 block text-sm font-medium">
            I'm paid
            <select value={payday} onChange={(e) => onPayday(e.target.value as Payday)} className="mt-1 h-11 w-full rounded-lg border border-line bg-paper px-3">
              <option value="weekly">every week</option>
              <option value="fortnightly">every 2 weeks</option>
              <option value="monthly">every month</option>
            </select>
          </label>
        </section>
        {most > 0 && (
          <section className="rounded-xl border border-line bg-card p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold">Paid each month</h2>
              <button onClick={() => download('bills-payments.csv', historyCsv(bills), 'text/csv')} className="h-11 rounded-lg border border-line px-3 text-sm font-medium">
                Download CSV
              </button>
            </div>
            <ul className="mt-3 space-y-2 text-sm">
              {months.map(({ month, total }) => (
                <li key={month} className="grid grid-cols-[3rem_1fr_auto] items-center gap-3">
                  <span className="text-muted">{monthName(Number(month.slice(5)))}</span>
                  <span className="h-2 rounded-full bg-accent-soft">
                    <span className="block h-2 rounded-full bg-accent" style={{ width: `${(total / most) * 100}%` }} />
                  </span>
                  <span>{money(total)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="rounded-xl border border-line bg-card p-5">
          <h2 className="font-semibold">Biggest costs</h2>
          <ol className="mt-3 space-y-2 text-sm">
            {top.map((b) => (
              <li key={b.id} className="flex justify-between">
                <span>{b.name}</span>
                <span>
                  {money(perMonth(b))}/mo · {money(perMonth(b) * 12)}/yr
                </span>
              </li>
            ))}
          </ol>
        </section>
        {subs.length > 0 && (
          <section className="rounded-xl border border-line bg-card p-5">
            <h2 className="font-semibold">Subscriptions</h2>
            <p className="mt-1 text-sm text-muted">
              {subs.length} streaming and software subscriptions cost {money(subs.reduce((s, b) => s + perMonth(b), 0) * 12)} a year. Pausing one you don't use saves the lot.
            </p>
          </section>
        )}
      </div>
    </div>
  );
}

function SettingsTab({ data, setData, money }: { data: ReturnType<typeof useData>[0]; setData: ReturnType<typeof useData>[1]; money: (c: number) => string }) {
  const [msg, setMsg] = useState('');
  const s = data.settings;
  const set = (p: Partial<typeof s>) => setData((d) => ({ ...d, settings: { ...d.settings, ...p } }));
  const canNotify = typeof Notification !== 'undefined';
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="space-y-4 rounded-xl border border-line bg-card p-5">
        <h2 className="font-semibold">Reminders</h2>
        <label className="block text-sm font-medium">
          Remind me
          <select value={s.remindDays} onChange={(e) => set({ remindDays: Number(e.target.value) })} className="mt-1 h-11 w-full rounded-lg border border-line bg-paper px-3">
            {[0, 1, 2, 3, 5, 7].map((n) => (
              <option key={n} value={n}>
                {n === 0 ? 'On the day' : `${n} day${n > 1 ? 's' : ''} before`}
              </option>
            ))}
          </select>
        </label>
        {canNotify && (
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="size-5 accent-[var(--color-accent)]"
              checked={s.notify && Notification.permission === 'granted'}
              onChange={async (e) => {
                if (!e.target.checked) return set({ notify: false });
                const p = await Notification.requestPermission();
                set({ notify: p === 'granted' });
                if (p !== 'granted') setMsg('Notifications are blocked for this site in your browser settings.');
              }}
            />
            <span>
              Notifications while Bills is open
              <span className="block text-muted">For reminders when it's closed, add the calendar below.</span>
            </span>
          </label>
        )}
        <button
          onClick={() => download('bills.ics', toIcs(data.bills, money, s.remindDays), 'text/calendar')}
          className="h-11 w-full rounded-lg bg-accent px-4 font-semibold text-paper"
        >
          Add to calendar (.ics)
        </button>
        <p className="text-sm text-muted">Each bill becomes a repeating all-day event with an alert, for Apple, Google or Outlook Calendar. Export again after changes.</p>
      </section>
      <section className="space-y-4 rounded-xl border border-line bg-card p-5">
        <h2 className="font-semibold">Currency</h2>
        <select value={s.currency} onChange={(e) => set({ currency: e.target.value })} className="h-11 w-full rounded-lg border border-line bg-paper px-3">
          {['NZD', 'AUD', 'USD', 'GBP', 'EUR', 'CAD', 'INR', 'SGD', 'JPY'].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <h2 className="pt-2 font-semibold">Your data</h2>
        <p className="text-sm text-muted">Bills are saved only in this browser. Back them up to move to another device.</p>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => download(`bills-backup-${today()}.json`, JSON.stringify(data, null, 2), 'application/json')} className="h-11 rounded-lg border border-line px-4 font-medium">
            Back up
          </button>
          <label className="flex h-11 cursor-pointer items-center rounded-lg border border-line px-4 font-medium">
            Restore…
            <input
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  const d = validate(JSON.parse(await f.text()));
                  if (confirm(`Replace your ${data.bills.length} bills with the ${d.bills.length} in this backup?`)) {
                    setData({ ...d, bills: settleAutopay(d.bills, today()) });
                    setMsg(`Restored ${d.bills.length} bills.`);
                  }
                } catch (err) {
                  setMsg(err instanceof SyntaxError ? "That file isn't a Bills backup." : (err as Error).message);
                }
              }}
            />
          </label>
          <button
            onClick={() => {
              if (confirm('Delete every bill on this device? This can’t be undone.')) setData((d) => ({ ...d, bills: [] }));
            }}
            className="h-11 rounded-lg px-4 text-late hover:bg-late-soft"
          >
            Delete all
          </button>
        </div>
        {msg && (
          <p role="status" className="text-sm">
            {msg}
          </p>
        )}
      </section>
    </div>
  );
}

function sample(now: Day): Bill[] {
  const mk = (name: string, dollars: number, freq: Bill['freq'], inDays: number, category: string, autopay = false): Bill => {
    const next = addDays(now, inDays);
    return { id: crypto.randomUUID(), name, amount: Math.round(dollars * 100), freq, next, anchor: Number(next.slice(8)), category, autopay, notes: '', paused: false, history: [] };
  };
  return [
    mk('Rent', 620, 'weekly', 2, 'Housing', true),
    mk('Power', 185.4, 'monthly', 9, 'Power & water'),
    mk('Fibre broadband', 89, 'monthly', 14, 'Phone & internet', true),
    mk('Netflix', 25.99, 'monthly', 4, 'Streaming', true),
    mk('Car insurance', 412, 'yearly', 40, 'Insurance'),
    mk('Water rates', 310, 'quarterly', -2, 'Power & water'),
  ];
}
