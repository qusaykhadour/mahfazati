import { __reset } from '../../__mocks__/async-storage';
import { budgetRows, categorySpendInMonth, monthKey } from '../selectors';
import { defaultDB } from '../storage';
import type { DB, Tx } from '../types';

function tx(partial: Partial<Tx>): Tx {
  return {
    id: 'tx-1', kind: 'expense', amount: 100000, currency: 'SYP',
    accountId: 'acc-cash', date: '2026-11-10', ...partial,
  } as Tx;
}

function dbWith(budgets: DB['budgets'], txs: Tx[]): DB {
  const db = defaultDB();
  return { ...db, budgets, txs };
}

beforeEach(() => __reset());

describe('budgetRows', () => {
  it('groups spend per category and computes levels for the month', () => {
    const db = dbWith(
      [{ id: 'b1', categoryId: 'cat-food', capMinor: 500000, month: '2026-11' }],
      [
        tx({ id: 'a', categoryId: 'cat-food', amount: 300000 }),
        tx({ id: 'b', categoryId: 'cat-food', amount: 150000 }),
        tx({ id: 'c', kind: 'income', categoryId: 'cat-food', amount: 999999 }), // الدخل لا يُحتسب
        tx({ id: 'd', categoryId: 'cat-food', amount: 100000, date: '2026-10-05' }), // شهر آخر
      ],
    );
    const rows = budgetRows(db, '2026-11');
    expect(rows).toHaveLength(1);
    expect(rows[0].spentMinor).toBe(450000);
    expect(rows[0].ratio).toBeCloseTo(0.9);
    expect(rows[0].level).toBe('warn');
    expect(rows[0].remainingMinor).toBe(50000);
    expect(rows[0].overMinor).toBe(0);
  });

  it('flags over when spend exceeds the cap and sums remaining as zero', () => {
    const db = dbWith(
      [{ id: 'b1', categoryId: 'cat-food', capMinor: 100000, month: '2026-11' }],
      [tx({ categoryId: 'cat-food', amount: 120000 })],
    );
    const [row] = budgetRows(db, '2026-11');
    expect(row.level).toBe('over');
    expect(row.overMinor).toBe(20000);
    expect(row.remainingMinor).toBe(0);
  });

  it('safe under 80%', () => {
    const db = dbWith(
      [{ id: 'b1', categoryId: 'cat-food', capMinor: 1000000, month: '2026-11' }],
      [tx({ categoryId: 'cat-food', amount: 100000 })],
    );
    expect(budgetRows(db, '2026-11')[0].level).toBe('safe');
  });

  it('converts foreign-currency expenses into SYP minor', () => {
    const db = dbWith(
      [{ id: 'b1', categoryId: 'cat-food', capMinor: 1000000000, month: '2026-11' }],
      [tx({ categoryId: 'cat-food', currency: 'USD', amount: 100 * 100 })], // 100 دولار = 10000 سنت
    );
    db.settings.rates.USD = {
      parallel: { buy: 15000, sell: 15200, manual: true },
      official: { buy: 13000, sell: 13200, manual: true },
    };
    const [row] = budgetRows(db, '2026-11');
    expect(row.spentMinor).toBe(100 * 15000);
  });

  it('ignores budgets of other months', () => {
    const db = dbWith([{ id: 'b1', categoryId: 'cat-food', capMinor: 100000, month: '2026-12' }], []);
    expect(budgetRows(db, '2026-11')).toHaveLength(0);
  });
});
