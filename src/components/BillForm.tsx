import { useEffect, useRef, useState } from 'react';
import { CATEGORIES, FREQS, newBill, parseMoney, type Bill, type Freq } from '../lib/bills';
import { isDay, parse, today } from '../lib/dates';

/** Add or edit a bill, in a native <dialog> (Esc closes it, focus is trapped by the browser). */
export function BillForm({ bill, open, onClose, onSave, onDelete }: { bill: Bill | null; open: boolean; onClose: () => void; onSave: (b: Bill) => void; onDelete: (id: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [freq, setFreq] = useState<Freq>('monthly');
  const [next, setNext] = useState(today());
  const [category, setCategory] = useState('Other');
  const [autopay, setAutopay] = useState(false);
  const [notes, setNotes] = useState('');
  const [until, setUntil] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setName(bill?.name ?? '');
      setAmount(bill ? (bill.amount / 100).toFixed(2) : '');
      setFreq(bill?.freq ?? 'monthly');
      setNext(bill?.next ?? today());
      setCategory(bill?.category ?? 'Other');
      setAutopay(bill?.autopay ?? false);
      setNotes(bill?.notes ?? '');
      setUntil(bill?.until ?? '');
      setError('');
      d.showModal();
    }
    if (!open && d.open) d.close();
  }, [open, bill]);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const cents = parseMoney(amount);
    if (!name.trim()) return setError('Give it a name.');
    if (cents === null) return setError('The amount should be a number, like 15.99.');
    if (!isDay(next)) return setError('Pick the next due date.');
    if (until && until < next) return setError('The last payment can\'t be before the next one.');
    const fields = { name: name.trim(), amount: cents, freq, next, category, autopay, notes: notes.trim(), until: until && freq !== 'once' ? until : undefined };
    // Changing the date resets which day of the month it's anchored to.
    onSave(bill ? { ...bill, ...fields, anchor: next !== bill.next ? parse(next).d : bill.anchor } : newBill(fields));
  };

  const field = 'mt-1 h-11 w-full rounded-lg border border-line bg-paper px-3 text-base';
  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-line bg-card p-0 text-ink">
      <form onSubmit={save} className="space-y-4 p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">{bill ? 'Edit bill' : 'New bill'}</h2>
          <button type="button" onClick={onClose} className="rounded-md px-2 py-1 text-muted hover:text-ink" aria-label="Close">
            ✕
          </button>
        </div>
        <label className="block text-sm font-medium">
          Name
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Power, Netflix, rent…" className={field} maxLength={60} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">
            Amount
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0.00" className={field} />
          </label>
          <label className="block text-sm font-medium">
            Next due
            <input type="date" value={next} onChange={(e) => setNext(e.target.value)} className={field} />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">
            Repeats
            <select value={freq} onChange={(e) => setFreq(e.target.value as Freq)} className={field}>
              {FREQS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Category
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={field}>
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        {freq !== 'once' && (
          <label className="block text-sm font-medium">
            Last payment <span className="font-normal text-muted">(optional, for loans and fixed terms)</span>
            <input type="date" value={until} min={next} onChange={(e) => setUntil(e.target.value)} className={field} />
          </label>
        )}
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={autopay} onChange={(e) => setAutopay(e.target.checked)} className="size-5 accent-[var(--color-accent)]" />
          <span>
            Paid automatically
            <span className="block text-muted">No reminders; it's marked paid on the day.</span>
          </span>
        </label>
        <label className="block text-sm font-medium">
          Notes
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} placeholder="Account number, how to pay…" className="mt-1 w-full rounded-lg border border-line bg-paper p-3 text-base" />
        </label>
        {error && (
          <p role="alert" className="text-sm text-late">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button className="h-11 rounded-lg bg-accent px-5 font-semibold text-paper">{bill ? 'Save' : 'Add bill'}</button>
          <button type="button" onClick={onClose} className="h-11 rounded-lg px-4 text-muted hover:text-ink">
            Cancel
          </button>
          {bill && (
            <button
              type="button"
              onClick={() => {
                if (confirm(`Delete ${bill.name}? Its payment history goes too.`)) onDelete(bill.id);
              }}
              className="ml-auto h-11 rounded-lg px-4 text-late hover:bg-late-soft"
            >
              Delete
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
