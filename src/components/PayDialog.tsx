import { useEffect, useRef, useState } from 'react';
import { parseMoney, type Bill } from '../lib/bills';
import { isDay, long, type Day } from '../lib/dates';

/** Record a payment that wasn't the usual amount or wasn't made today, or skip this due date. */
export function PayDialog({ bill, now, onClose, onPay, onSkip }: { bill: Bill | null; now: Day; onClose: () => void; onPay: (paidOn: Day, amount: number, keep: boolean) => void; onSkip: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(now);
  const [keep, setKeep] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const d = ref.current;
    if (bill && d && !d.open) {
      setAmount((bill.amount / 100).toFixed(2));
      setPaidOn(now);
      setKeep(false);
      setError('');
      d.showModal();
    }
    if (!bill && d?.open) d.close();
  }, [bill, now]);
  const cents = parseMoney(amount);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (cents === null) return setError('The amount should be a number, like 15.99.');
    if (!isDay(paidOn)) return setError('Pick the day it was paid.');
    onPay(paidOn, cents, keep);
  };
  const field = 'mt-1 h-11 w-full rounded-lg border border-line bg-paper px-3 text-base';
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="pay-title" className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-line bg-card p-0 text-ink">
      {bill && (
        <form onSubmit={submit} className="space-y-4 p-5">
          <div>
            <h2 id="pay-title" className="text-xl font-semibold">
              {bill.name}
            </h2>
            <p className="text-sm text-muted">Due {long(bill.next, now)}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium">
              Amount paid
              <input autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className={field} />
            </label>
            <label className="block text-sm font-medium">
              Paid on
              <input type="date" value={paidOn} max={now} onChange={(e) => setPaidOn(e.target.value)} className={field} />
            </label>
          </div>
          {cents !== null && cents !== bill.amount && (
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} className="size-5 accent-[var(--color-accent)]" />
              Use this amount from now on
            </label>
          )}
          {error && (
            <p role="alert" className="text-sm text-late">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button className="h-11 rounded-lg bg-accent px-5 font-semibold text-paper">Record payment</button>
            <button type="button" onClick={onSkip} className="h-11 rounded-lg border border-line px-4 font-medium">
              Skip this one
            </button>
            <button type="button" onClick={onClose} className="h-11 rounded-lg px-3 text-muted hover:text-ink">
              Cancel
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
