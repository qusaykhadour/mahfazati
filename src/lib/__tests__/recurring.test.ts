import { __reset } from '../../__mocks__/async-storage';
import { daysInMonth, effectiveDayOfMonth, recurringDue } from '../recurring';
import { defaultDB } from '../storage';
import type { DB } from '../types';

beforeEach(() => __reset());

describe('recurringDue', () => {
  it('marks a rule due when its day passed this month and it has not run', () => {
    const db = defaultDB();
    db.recurring = [{ id: 'r1', kind: 'expense', name: 'إيجار', amount: 500000, currency: 'SYP', accountId: 'a1', dayOfMonth: 5, lastRun: null }];
    const due = recurringDue(db, new Date('2026-11-20T12:00:00'));
    expect(due.map((r) => r.id)).toEqual(['r1']);
  });

  it('not due when already run this month', () => {
    const db = defaultDB();
    db.recurring = [{ id: 'r1', kind: 'expense', name: 'إيجار', amount: 500000, currency: 'SYP', accountId: 'a1', dayOfMonth: 5, lastRun: '2026-11-06' }];
    expect(recurringDue(db, new Date('2026-11-20T12:00:00'))).toHaveLength(0);
  });

  it('not due before the scheduled day', () => {
    const db = defaultDB();
    db.recurring = [{ id: 'r1', kind: 'expense', name: 'إيجار', amount: 500000, currency: 'SYP', accountId: 'a1', dayOfMonth: 25, lastRun: null }];
    expect(recurringDue(db, new Date('2026-11-20T12:00:00'))).toHaveLength(0);
  });

  it('unscheduled rules never appear', () => {
    const db = defaultDB();
    db.recurring = [{ id: 'r1', kind: 'expense', name: 'تنظيف', amount: 50000, currency: 'SYP', accountId: 'a1', dayOfMonth: null, lastRun: null }];
    expect(recurringDue(db, new Date('2026-11-20T12:00:00'))).toHaveLength(0);
  });
});

describe('month-end clamping · تثبيت أيام 29/30/31 في الأشهر القصيرة', () => {
  const rule = (dayOfMonth: number): DB['recurring'] => [
    { id: 'r1', kind: 'expense', name: 'إيجار', amount: 500000, currency: 'SYP', accountId: 'a1', dayOfMonth, lastRun: null },
  ];

  it('reports the real month length', () => {
    expect(daysInMonth(2026, 1)).toBe(28); // فبراير 2026
    expect(daysInMonth(2028, 1)).toBe(29); // فبراير 2028 (سنة كبيسة)
    expect(daysInMonth(2026, 3)).toBe(30); // أبريل
    expect(daysInMonth(2026, 0)).toBe(31); // يناير
  });

  it('clamps 31 to 28 in February', () => {
    expect(effectiveDayOfMonth(31, new Date('2026-02-10T12:00:00'))).toBe(28);
  });

  it('clamps to 29 in a leap February', () => {
    expect(effectiveDayOfMonth(31, new Date('2028-02-10T12:00:00'))).toBe(29);
    expect(effectiveDayOfMonth(30, new Date('2028-02-10T12:00:00'))).toBe(29);
    expect(effectiveDayOfMonth(29, new Date('2026-02-10T12:00:00'))).toBe(28);
  });

  it('clamps 31 to 30 in a 30-day month, and keeps 31 in a 31-day month', () => {
    expect(effectiveDayOfMonth(31, new Date('2026-04-10T12:00:00'))).toBe(30);
    expect(effectiveDayOfMonth(30, new Date('2026-04-10T12:00:00'))).toBe(30);
    expect(effectiveDayOfMonth(31, new Date('2026-01-10T12:00:00'))).toBe(31);
    expect(effectiveDayOfMonth(5, new Date('2026-02-10T12:00:00'))).toBe(5);
  });

  it('a 31-day rule is due on Feb 28 instead of being skipped', () => {
    const db = defaultDB();
    db.recurring = rule(31);
    // 27 فبراير: لم يحن بعد
    expect(recurringDue(db, new Date('2026-02-27T12:00:00'))).toHaveLength(0);
    // 28 فبراير: يستحق (آخر يوم متاح)
    const due = recurringDue(db, new Date('2026-02-28T12:00:00'));
    expect(due.map((r) => r.id)).toEqual(['r1']);
    expect(due[0].dayOfMonth).toBe(28);
    // ويبقى مستحقاً لبقية الشهر
    expect(recurringDue(db, new Date('2026-02-28T23:00:00')).map((r) => r.id)).toEqual(['r1']);
  });

  it('a 30-day rule is due on Apr 30, not Apr 29', () => {
    const db = defaultDB();
    db.recurring = rule(30);
    expect(recurringDue(db, new Date('2026-04-29T12:00:00'))).toHaveLength(0);
    expect(recurringDue(db, new Date('2026-04-30T12:00:00')).map((r) => r.id)).toEqual(['r1']);
  });

  it('a 31-day rule still fires on the 31st in a 31-day month', () => {
    const db = defaultDB();
    db.recurring = rule(31);
    expect(recurringDue(db, new Date('2026-01-30T12:00:00'))).toHaveLength(0);
    const due = recurringDue(db, new Date('2026-01-31T12:00:00'));
    expect(due.map((r) => r.id)).toEqual(['r1']);
    expect(due[0].dayOfMonth).toBe(31);
  });

  it('stays silent after the clamped day already ran this month', () => {
    const db = defaultDB();
    db.recurring = [{ ...rule(31)[0], lastRun: '2026-02-28T10:00:00.000Z' }];
    expect(recurringDue(db, new Date('2026-02-28T20:00:00'))).toHaveLength(0);
  });
});
