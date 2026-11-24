import { __reset } from '../../__mocks__/async-storage';
import { netWithPerson, nettingPairs, debtsDueSoon } from '../netting';
import { defaultDB } from '../storage';
import type { Debt } from '../types';

function debt(partial: Partial<Debt>): Debt {
  return {
    id: 'd1', direction: 'owed', person: 'أحمد', amount: 100000, paid: 0,
    currency: 'SYP', date: '2026-11-01', ...partial,
  } as Debt;
}

beforeEach(() => __reset());

describe('netting', () => {
  it('nets mutual debts with one person into a single signed figure', () => {
    const db = defaultDB();
    db.debts = [
      debt({ id: 'a', direction: 'owed', person: 'أحمد', amount: 500000 }),
      debt({ id: 'b', direction: 'owing', person: 'أحمد', amount: 200000 }),
    ];
    expect(netWithPerson(db, 'أحمد')).toBe(300000);
    const pairs = nettingPairs(db);
    expect(pairs).toEqual([{ person: 'أحمد', netSypMinor: 300000 }]);
  });

  it('different people never merge', () => {
    const db = defaultDB();
    db.debts = [
      debt({ id: 'a', direction: 'owed', person: 'أحمد', amount: 100000 }),
      debt({ id: 'b', direction: 'owing', person: 'سامر', amount: 100000 }),
    ];
    expect(nettingPairs(db)).toHaveLength(2);
  });

  it('converts currencies to SYP before netting', () => {
    const db = defaultDB();
    const usdBuy = defaultDB().settings.rates.USD?.parallel.buy ?? 0;
    db.debts = [
      debt({ id: 'a', direction: 'owing', person: 'سامر', currency: 'USD', amount: 100 * 100 }), // 100 دولار
      debt({ id: 'b', direction: 'owed', person: 'سامر', currency: 'SYP', amount: 100 * 100 * usdBuy }), // نفس القيمة بالليرة
    ];
    expect(netWithPerson(db, 'سامر')).toBe(0);
    expect(nettingPairs(db)).toHaveLength(0);
  });

  it('fully paid debts drop out', () => {
    const db = defaultDB();
    db.debts = [debt({ id: 'a', person: 'أحمد', amount: 100000, paid: 100000 })];
    expect(nettingPairs(db)).toHaveLength(0);
  });

  it('debtsDueSoon includes overdue and near-due, excludes far and paid', () => {
    const db = defaultDB();
    db.debts = [
      debt({ id: 'past', dueDate: '2026-11-20', person: 'أ' }),
      debt({ id: 'soon', dueDate: '2026-11-26', person: 'ب' }),
      debt({ id: 'far', dueDate: '2027-01-01', person: 'ج' }),
      debt({ id: 'paid', dueDate: '2026-11-22', paid: 100000, person: 'د' }),
    ];
    const due = debtsDueSoon(db, new Date('2026-11-24T12:00:00'));
    expect(due.map((d) => d.debt.id).sort()).toEqual(['past', 'soon']);
    expect(due.find((d) => d.debt.id === 'past')!.daysLeft).toBe(-4);
    expect(due.find((d) => d.debt.id === 'soon')!.daysLeft).toBe(2);
  });
});
