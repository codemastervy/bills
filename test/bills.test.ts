import { describe, expect, it } from 'vitest';
import { after, bucket, byCategory, dueBetween, historyCsv, needsReminder, newBill, occurrences, paidByMonth, parseMoney, pay, perMonth, priceChange, setAside, settleAutopay, skip, unpay } from '../src/lib/bills';
import { addMonths, isDay, monthGrid, relative } from '../src/lib/dates';
import { toIcs } from '../src/lib/ics';
import { validate } from '../src/lib/store';

describe('dates', () => {
  it('a bill due on the 31st stays on the 31st after February', () => {
    expect(addMonths('2027-01-31', 1, 31)).toBe('2027-02-28');
    expect(addMonths('2027-02-28', 1, 31)).toBe('2027-03-31');
    expect(addMonths('2028-01-31', 1, 31)).toBe('2028-02-29'); // leap year
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  });
  it('says when, in words', () => {
    expect(relative('2026-12-04', '2026-12-04')).toBe('Today');
    expect(relative('2026-12-05', '2026-12-04')).toBe('Tomorrow');
    expect(relative('2026-12-01', '2026-12-04')).toBe('3 days late');
    expect(relative('2026-12-08', '2026-12-04')).toBe('In 4 days');
    expect(relative('2026-12-15', '2026-12-04')).toBe('Tue 15 Dec');
    expect(relative('2027-01-15', '2026-12-04')).toBe('Fri 15 Jan 2027');
  });
});

describe('bills', () => {
  const power = newBill({ name: 'Power', amount: 18540, freq: 'monthly', next: '2027-01-31' });
  it('paying moves to the next due date and keeps history; undo puts it back', () => {
    const paid = pay(power, '2027-01-30');
    expect(paid.next).toBe('2027-02-28');
    expect(pay(paid, '2027-02-28').next).toBe('2027-03-31');
    expect(paid.history[0]).toEqual({ due: '2027-01-31', paidOn: '2027-01-30', amount: 18540 });
    expect(unpay(paid).next).toBe('2027-01-31');
  });
  it('a one-off is paused once paid', () => {
    const once = pay(newBill({ name: 'Rego', amount: 10000, freq: 'once', next: '2027-01-01' }), '2027-01-01');
    expect(once.paused).toBe(true);
    expect(unpay(once).paused).toBe(false);
  });
  it('lists every repeat and totals them', () => {
    const rent = newBill({ name: 'Rent', amount: 62000, freq: 'weekly', next: '2026-12-06' });
    expect(occurrences(rent, '2026-12-04', '2027-01-03')).toEqual(['2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27', '2027-01-03']);
    expect(dueBetween([rent, power], '2026-12-04', '2027-01-03')).toBe(5 * 62000);
    expect(after('2026-12-06', 'fortnightly', 6)).toBe('2026-12-20');
  });
  it('works out monthly cost', () => {
    expect(perMonth(newBill({ name: 'x', amount: 1200, freq: 'yearly', next: '2027-01-01' }))).toBe(100);
    expect(Math.round(perMonth(newBill({ name: 'x', amount: 1200, freq: 'weekly', next: '2027-01-01' })))).toBe(5200);
    expect(byCategory([{ ...power, category: 'Power & water' }])).toEqual([['Power & water', 18540]]);
  });
  it('groups by how soon', () => {
    expect(bucket('2026-12-01', '2026-12-04')).toBe('late');
    expect(bucket('2026-12-11', '2026-12-04')).toBe('week');
    expect(bucket('2026-12-30', '2026-12-04')).toBe('month');
    expect(bucket('2027-02-01', '2026-12-04')).toBe('later');
  });
  it('reminds once per due date, never for auto-pay or paused', () => {
    const a = newBill({ name: 'a', amount: 1, freq: 'monthly', next: '2026-12-06' });
    const auto = { ...a, id: 'b', autopay: true };
    const done = { ...a, id: 'c', remindedFor: '2026-12-06' };
    expect(needsReminder([a, auto, done], '2026-12-04', 3).map((b) => b.id)).toEqual([a.id]);
    expect(needsReminder([a], '2026-12-01', 3)).toEqual([]);
  });
  it('reads amounts', () => {
    expect(parseMoney('15.99')).toBe(1599);
    expect(parseMoney('$1,200')).toBe(120000);
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('1.999')).toBeNull();
  });
});

describe('calendar export', () => {
  it('writes repeating events with alarms, and handles month ends', () => {
    const b = newBill({ name: 'Rent, flat', amount: 62000, freq: 'monthly', next: '2027-01-31' });
    const auto = { ...newBill({ name: 'Auto', amount: 1, freq: 'fortnightly', next: '2027-01-02' }), autopay: true };
    const ics = toIcs([b, auto], (c) => `$${c / 100}`, 3, new Date('2026-12-04T00:00:00Z'));
    expect(ics).toContain('DTSTART;VALUE=DATE:20270131');
    expect(ics).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=-1');
    expect(ics).toContain('SUMMARY:Rent\\, flat $620');
    expect(ics).toContain('TRIGGER:-P3D');
    expect(ics).toContain('RRULE:FREQ=WEEKLY;INTERVAL=2');
    expect(ics.match(/BEGIN:VALARM/g)).toHaveLength(1); // none for auto-pay
    expect(ics.split('\r\n').every((l) => l.length <= 75)).toBe(true);
  });
});

describe('backups', () => {
  it('fills in missing fields and refuses damaged files', () => {
    const d = validate({ bills: [{ id: '1', name: 'x', amount: 100, freq: 'monthly', next: '2027-01-30' }] });
    expect(d.bills[0]).toMatchObject({ anchor: 30, history: [], paused: false });
    expect(d.settings.currency).toBe('NZD');
    expect(() => validate({ bills: [{ id: 1 }] })).toThrow('damaged');
    expect(() => validate({})).toThrow("isn't a Bills backup");
  });
});

describe('payments', () => {
  const power = newBill({ name: 'Power', amount: 18000, freq: 'monthly', next: '2027-01-15', category: 'Power & water' });
  it('records a different amount and notices the change', () => {
    const b = pay(pay(power, '2027-01-15'), '2027-02-14', 21000);
    expect(b.history.map((h) => h.amount)).toEqual([21000, 18000]);
    expect(priceChange(b)).toBe(3000);
    expect(priceChange(power)).toBeNull();
  });
  it('skips a due date without recording a payment', () => {
    expect(skip(power)).toMatchObject({ next: '2027-02-15', history: [], paused: false });
  });
  it('stops after the last payment of a fixed term, and undo brings it back', () => {
    const loan = newBill({ name: 'Loan', amount: 100, freq: 'monthly', next: '2027-01-15', until: '2027-02-20' });
    expect(occurrences(loan, '2027-01-01', '2027-12-31')).toEqual(['2027-01-15', '2027-02-15']);
    const done = pay(pay(loan, '2027-01-15'), '2027-02-15');
    expect(done).toMatchObject({ paused: true, next: '2027-02-15' });
    expect(unpay(done)).toMatchObject({ paused: false, next: '2027-02-15' });
  });
  it('undo leaves a bill you paused yourself paused', () => {
    expect(unpay({ ...pay(power, '2027-01-15'), paused: true }).paused).toBe(true);
  });
  it('catches auto-pay up to today and leaves the rest alone', () => {
    const [auto, manual] = settleAutopay([{ ...power, autopay: true }, power], '2027-03-20');
    expect(auto).toMatchObject({ next: '2027-04-15' });
    expect(auto!.history).toHaveLength(3);
    expect(manual).toBe(power);
  });
  it('handles the longer and shorter repeats', () => {
    expect(after('2027-01-01', 'fourweekly', 1)).toBe('2027-01-29');
    expect(after('2026-12-31', 'bimonthly', 31)).toBe('2027-02-28');
    expect(after('2026-12-31', 'halfyearly', 31)).toBe('2027-06-30');
  });
  it('works out what to put aside per payday, rounded up', () => {
    const rent = newBill({ name: 'Rent', amount: 62000, freq: 'weekly', next: '2027-01-01' });
    expect(setAside([rent], 'weekly')).toBe(62000);
    expect(setAside([rent], 'fortnightly')).toBe(124000);
    expect(setAside([newBill({ name: 'Rego', amount: 10000, freq: 'yearly', next: '2027-01-01' })], 'weekly')).toBe(200);
  });
  it('adds up payments by month and exports them safely', () => {
    const b = { ...pay(pay(power, '2027-01-15'), '2027-02-14', 21000), name: '=cmd|"x"' };
    expect(paidByMonth([b], '2027-02-20', 3)).toEqual([
      { month: '2026-12', total: 0 },
      { month: '2027-01', total: 18000 },
      { month: '2027-02', total: 21000 },
    ]);
    expect(historyCsv([b]).split('\r\n')[1]).toBe(`2027-02-14,2027-02-15,"'=cmd|""x""","Power & water",210.00`);
  });
});

describe('calendar page', () => {
  it('starts on Monday and covers the whole month', () => {
    const g = monthGrid('2027-02-01');
    expect(g).toHaveLength(4);
    expect(g[0]![0]).toBe('2027-02-01');
    expect(monthGrid('2027-08-01')).toHaveLength(6);
    expect(monthGrid('2027-08-01')[0]![0]).toBe('2027-07-26');
  });
  it('knows real dates from made-up ones', () => {
    expect(isDay('2028-02-29')).toBe(true);
    for (const bad of ['2027-02-29', '2027-13-01', '27-1-1', null, 5]) expect(isDay(bad)).toBe(false);
  });
});

describe('calendar export details', () => {
  const ics = (b: Parameters<typeof newBill>[0], days = 3) => toIcs([newBill(b)], () => '$1', days, new Date('2026-12-04T00:00:00Z'));
  const base = { name: 'x', amount: 100, freq: 'yearly' as const, next: '2028-02-29' };
  it('escapes semicolons, which would otherwise cut the text short', () => {
    expect(ics({ ...base, notes: 'Acct 12; ref 9' })).toContain('DESCRIPTION:Acct 12\\; ref 9');
  });
  it('folds by bytes without splitting characters', () => {
    const text = ics({ ...base, name: 'ਬਿਜਲੀ ਦਾ ਬਿੱਲ 🏠'.repeat(6) });
    expect(text.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(text.replace(/\r\n /g, '')).toContain('ਬਿਜਲੀ ਦਾ ਬਿੱਲ 🏠'.repeat(6));
  });
  it('keeps a 29 February bill yearly, not every four years', () => {
    expect(ics(base)).toContain('RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1');
  });
  it('alerts on the day itself when asked to, and stops at the end of a term', () => {
    const text = ics({ ...base, freq: 'monthly', next: '2027-01-15', until: '2027-06-30' }, 0);
    expect(text).toContain('TRIGGER:PT9H');
    expect(text).toContain('RRULE:FREQ=MONTHLY;UNTIL=20270630');
  });
});

describe('restoring a hand-edited or old backup', () => {
  const ok = { id: '1', name: 'x', amount: 100, freq: 'monthly', next: '2027-01-30' };
  it("replaces settings that would stop the app opening", () => {
    expect(validate({ bills: [], settings: { currency: 'not a currency', remindDays: 'soon' } }).settings).toEqual({ currency: 'NZD', remindDays: 3, notify: false, payday: 'fortnightly' });
    expect(validate({ bills: [], settings: { currency: 'AUD' } }).settings.currency).toBe('AUD');
  });
  it('repairs bills it can and refuses ones it cannot', () => {
    const b = validate({ bills: [{ ...ok, freq: 'hourly', anchor: 'x', history: [{ due: 'nope' }, null, { due: '2026-12-30', paidOn: '2026-12-30', amount: 100 }] }] }).bills[0]!;
    expect(b).toMatchObject({ freq: 'monthly', anchor: 30 });
    expect(b.history).toHaveLength(1);
    for (const bad of [{ next: '2027-02-31' }, { amount: -5 }, { amount: null }]) expect(() => validate({ bills: [{ ...ok, ...bad }] })).toThrow('damaged');
  });
  it('drops duplicates', () => {
    expect(validate({ bills: [ok, ok] }).bills).toHaveLength(1);
  });
});
