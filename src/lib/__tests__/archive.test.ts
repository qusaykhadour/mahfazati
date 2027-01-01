import { __reset } from '../../__mocks__/async-storage';
import {
  setAccountArchived,
  setDebtArchived,
  monthlySeries,
  sumAccountsIn,
  totalWealth,
} from '../selectors';
import { defaultDB } from '../storage';
import type { DB, Tx } from '../types';

beforeEach(() => __reset());

describe('archive helpers', () => {
  it('archives and restores an account without deleting its transactions', () => {
    const db = defaultDB();
    const withArchived = setAccountArchived(db, 'acc-cash', true);
    expect(withArchived.accounts.find((a) => a.id === 'acc-cash')?.archived).toBe(true);
    // الأصل لا يتغير (نمط غير مدمّر)
    expect(db.accounts.find((a) => a.id === 'acc-cash')?.archived).toBeUndefined();
    const restored = setAccountArchived(withArchived, 'acc-cash', false);
    expect(restored.accounts.find((a) => a.id === 'acc-cash')?.archived).toBe(false);
  });

  it('archives and restores a debt', () => {
    const db = defaultDB();
    db.debts = [{ id: 'd1', direction: 'owed', person: 'أحمد', amount: 100000, paid: 100000, currency: 'SYP', date: '2026-11-01' }];
    const arch = setDebtArchived(db, 'd1', true);
    expect(arch.debts[0].archived).toBe(true);
    expect(setDebtArchived(arch, 'd1', false).debts[0].archived).toBe(false);
  });
});

describe('monthlySeries', () => {
  function tx(month: string, kind: 'income' | 'expense', amount: number): Tx {
    return { id: 'x' + month + kind + amount, kind, amount, currency: 'SYP', accountId: 'a1', date: `${month}-12` } as Tx;
  }

  it('returns exactly n months ending with the current one, summing per month', () => {
    const db = defaultDB();
    db.txs = [
      tx('2026-11', 'income', 300000),
      tx('2026-11', 'expense', 100000),
      tx('2026-09', 'expense', 50000),
      tx('2026-05', 'income', 999), // خارج النافذة
    ];
    const series = monthlySeries(db, 6, new Date('2026-11-24T12:00:00'));
    expect(series).toHaveLength(6);
    expect(series[5].month).toBe('2026-11');
    expect(series[5].incomeMinor).toBe(300000);
    expect(series[5].expenseMinor).toBe(100000);
    expect(series[3].month).toBe('2026-09');
    expect(series[3].expenseMinor).toBe(50000);
    const total = series.reduce((s, p) => {
      if (p.incomeMinor === null || p.expenseMinor === null || p.missingCurrencies?.length) {
        throw new Error(`Expected fully priced local amounts for ${p.month}`);
      }
      return s + p.incomeMinor + p.expenseMinor;
    }, 0);
    expect(total).toBe(300000 + 100000 + 50000);
  });

  it('converts mixed-currency movements into SYP', () => {
    const db = defaultDB();
    db.settings.rates.USD = {
      parallel: { buy: 15000, sell: 15200, manual: true },
      official: { buy: 13000, sell: 13200, manual: true },
    };
    db.txs = [
      {
        id: 'usd-income',
        kind: 'income',
        amount: 200,
        currency: 'USD',
        accountId: 'acc-cash',
        date: '2026-11-12',
      },
    ];
    const series = monthlySeries(db, 1, new Date(2026, 10, 24));
    expect(series[0].incomeMinor).toBe(30000);
  });
});

describe('archived account totals', () => {
  it('excludes archived accounts from wealth totals', () => {
    const db = defaultDB();
    db.settings.rates.USD = {
      parallel: { buy: 15000, sell: 15200, manual: true },
      official: { buy: 13000, sell: 13200, manual: true },
    };
    db.accounts = [
      { id: 'active', name: 'حالي', kind: 'cash', currency: 'SYP', opening: 10000 },
      { id: 'archived', name: 'قديم', kind: 'cash', currency: 'USD', opening: 100 * 100, archived: true },
    ];
    expect(sumAccountsIn(db, 'SYP')).toBe(10000);
    expect(totalWealth(db).syp).toBe(10000);
  });
});
