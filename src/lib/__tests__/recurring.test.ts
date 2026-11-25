import { __reset } from '../../__mocks__/async-storage';
import { recurringDue } from '../recurring';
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
