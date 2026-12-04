import { describe, expect, it } from 'vitest';
import { after, bucket, byCategory, dueBetween, needsReminder, newBill, occurrences, parseMoney, pay, perMonth, unpay } from '../src/lib/bills';
import { addMonths, relative } from '../src/lib/dates';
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
