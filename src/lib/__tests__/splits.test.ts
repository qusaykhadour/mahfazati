import { __reset } from '../../__mocks__/async-storage';
import { topCategoriesForYear } from '../analytics';
import {
  accountBalance,
  totalWealth,
  budgetRows,
  expensePieBreakdown,
  categoryBreakdown,
  categorySpendInMonth,
  splitsBalanced,
  splitsTotal,
  splitRemaining,
  txCategoryShares,
  txSypMinor,
} from '../selectors';
import { defaultDB, parseImportedDB } from '../storage';
import type { DB, Tx, TxSplit } from '../types';

beforeEach(() => __reset());

function split(id: string, categoryId: string, amount: number, note?: string): TxSplit {
  const value: TxSplit = { id, categoryId, amount };
  if (note) value.note = note;
  return value;
}

function tx(partial: Partial<Tx>): Tx {
  return {
    id: 'tx-1',
    kind: 'expense',
    amount: 100000,
    currency: 'SYP',
    accountId: 'acc-cash',
    date: '2026-11-10T10:00:00.000Z',
    ...partial,
  } as Tx;
}

function dbWithUsdRate(): DB {
  const db = defaultDB();
  db.settings.rates.USD = {
    parallel: { buy: 15000, sell: 15200, manual: true },
    official: { buy: 13000, sell: 13200, manual: true },
  };
  return db;
}

/* ==================== حسابات BigInt لأجزاء التقسيم ==================== */

describe('splitsTotal / splitRemaining (BigInt, no floats)', () => {
  it('returns 0 for missing, empty or non-array splits', () => {
    expect(splitsTotal(undefined)).toBe(0);
    expect(splitsTotal(null)).toBe(0);
    expect(splitsTotal([])).toBe(0);
    expect(splitRemaining(5000, undefined)).toBe(5000);
    expect(splitRemaining(5000, [])).toBe(5000);
  });

  it('sums integer minor units exactly and reports the exact remainder', () => {
    const parts = [split('s1', 'cat-food', 100000), split('s2', 'cat-transport', 150000)];
    expect(splitsTotal(parts)).toBe(250000);
    expect(splitRemaining(250000, parts)).toBe(0);
    expect(splitRemaining(300000, parts)).toBe(50000);
    // توزيع زائد → متبقٍ سالب (لا تشبيع إلى صفر)
    expect(splitRemaining(200000, parts)).toBe(-50000);
  });

  it('handles zero and negative parts without throwing', () => {
    expect(splitsTotal([split('s1', 'cat-food', 0), split('s2', 'cat-other', 0)])).toBe(0);
    expect(splitRemaining(1000, [split('s1', 'cat-food', 0)])).toBe(1000);
    expect(splitsTotal([split('s1', 'cat-food', -500), split('s2', 'cat-other', 200)])).toBe(-300);
    expect(splitRemaining(0, [split('s1', 'cat-food', -300)])).toBe(300);
  });

  it('stays exact for huge amounts and saturates beyond the safe integer range', () => {
    const huge = [split('s1', 'cat-food', 1_000_000_000_000_000), split('s2', 'cat-home', 500_000_000_000_000)];
    expect(splitsTotal(huge)).toBe(1_500_000_000_000_000);
    expect(splitRemaining(1_500_000_000_000_000, huge)).toBe(0);

    // مجموع يتجاوز 2^53: يُشبع على MAX_SAFE بدل تقريب صامت
    const beyond = [split('s1', 'cat-food', Number.MAX_SAFE_INTEGER), split('s2', 'cat-home', 2)];
    expect(splitsTotal(beyond)).toBe(Number.MAX_SAFE_INTEGER);
    expect(splitsTotal([split('s1', 'cat-food', -Number.MAX_SAFE_INTEGER), split('s2', 'cat-home', -2)])).toBe(
      -Number.MAX_SAFE_INTEGER
    );
    // المتبقي يبقى دقيقاً رغم تشبيع المجموع
    expect(splitRemaining(Number.MAX_SAFE_INTEGER, beyond)).toBe(-2);
  });

  it('never throws on malformed parts (non-integers, junk, NaN)', () => {
    expect(splitsTotal([split('s1', 'cat-food', 100.4)])).toBe(100);
    const junk = [null, undefined, { amount: 'x' }, { amount: Number.NaN }] as unknown as TxSplit[];
    expect(splitsTotal(junk)).toBe(0);
    expect(splitRemaining(700, junk)).toBe(700);
  });
});

describe('splitsBalanced (save gate)', () => {
  it('accepts only positive parts whose BigInt sum matches the total exactly', () => {
    expect(splitsBalanced(250000, [split('s1', 'cat-food', 100000), split('s2', 'cat-home', 150000)])).toBe(true);
    expect(splitsBalanced(250000, [split('s1', 'cat-food', 100000), split('s2', 'cat-home', 150001)])).toBe(false);
    expect(splitsBalanced(0, [])).toBe(false);
    expect(splitsBalanced(1000, [])).toBe(false);
    // مجموع مطابق لكن فيه جزء صفري/سالب → مرفوض
    expect(splitsBalanced(1000, [split('s1', 'cat-food', 1000), split('s2', 'cat-home', 0)])).toBe(false);
    expect(splitsBalanced(1000, [split('s1', 'cat-food', 1500), split('s2', 'cat-home', -500)])).toBe(false);
  });
});

/* ==================== التجميع الواعي للتقسيم ==================== */

describe('split-aware category aggregation', () => {
  it('ranks annual expenses by the same rounded split shares as the monthly report', () => {
    const db = dbWithUsdRate();
    db.txs = [tx({
      categoryId: 'cat-food', currency: 'USD', amount: 2,
      appliedRate: { buy: 150, sell: 150, market: 'parallel', at: '2026-11-10T09:00:00.000Z' },
      splits: [split('s1', 'cat-food', 1), split('s2', 'cat-transport', 1)],
    }), tx({ id: 'plain', categoryId: 'cat-transport', amount: 5 })];
    const monthly = categoryBreakdown(db, 'expense', '2026-11');
    expect(monthly.map(row => row.total)).toEqual([6, 2]);
    expect(topCategoriesForYear(db, 2026)).toMatchObject(
      monthly.map(({ categoryId, total }) => ({ id: categoryId, totalSypMinor: total }))
    );
  });

  it('attributes each split to its own category in SYP using the frozen rate', () => {
    const db = dbWithUsdRate();
    const divided = tx({
      id: 'tx-usd',
      currency: 'USD',
      amount: 10000, // 100.00 USD
      accountId: 'acc-cash-usd',
      categoryId: 'cat-shopping',
      appliedRate: { buy: 15000, sell: 15200, market: 'parallel', at: '2026-11-10T09:00:00.000Z' },
      splits: [split('s1', 'cat-food', 4000), split('s2', 'cat-transport', 6000)],
    });
    db.txs = [divided];

    // 4000 سنت × 15000 = 600000 ل.س و6000 × 15000 = 900000 ل.س
    const slices = categoryBreakdown(db, 'expense', '2026-11');
    const byId = new Map(slices.map((slice) => [slice.categoryId, slice.total]));
    expect(byId.get('cat-food')).toBe(600000);
    expect(byId.get('cat-transport')).toBe(900000);
    // التصنيف الأصلي لا يُحتسب إطلاقاً عندما تكون هناك أجزاء
    expect(byId.has('cat-shopping')).toBe(false);
    // ولا احتساب مزدوج: مجموع الأنصبة = مبلغ الحركة مرة واحدة
    const sum = slices.reduce((acc, slice) => acc + slice.total, 0);
    expect(sum).toBe(txSypMinor(divided, db.settings));
    expect(sum).toBe(1500000);
    expect(slices.find((slice) => slice.categoryId === 'cat-food')?.share).toBeCloseTo(0.4);
  });

  it('ignores later rate updates (frozen appliedRate wins) for split amounts', () => {
    const db = dbWithUsdRate();
    db.txs = [
      tx({
        currency: 'USD',
        amount: 10000,
        accountId: 'acc-cash-usd',
        appliedRate: { buy: 15000, sell: 15200, market: 'parallel', at: '2026-11-10T09:00:00.000Z' },
        splits: [split('s1', 'cat-food', 4000), split('s2', 'cat-transport', 6000)],
      }),
    ];
    // المستخدم يرفع سعر الصرف لاحقاً — الأرقام التاريخية لا تتغير
    db.settings.rates.USD = {
      parallel: { buy: 20000, sell: 20200, manual: true },
      official: { buy: 18000, sell: 18200, manual: true },
    };
    const byId = new Map(categoryBreakdown(db, 'expense', '2026-11').map((s) => [s.categoryId, s.total]));
    expect(byId.get('cat-food')).toBe(600000);
    expect(byId.get('cat-transport')).toBe(900000);
  });

  it('falls back to the single category when there are no usable splits', () => {
    const db = defaultDB();
    db.txs = [
      tx({ id: 'plain', categoryId: 'cat-food', amount: 300000 }),
      tx({ id: 'empty-splits', categoryId: 'cat-home', amount: 200000, splits: [] }),
      // كل الأجزاء غير صالحة (صفرية أو بلا تصنيف) → الرجوع للتصنيف الأصلي
      tx({
        id: 'bad-splits',
        categoryId: 'cat-bills',
        amount: 100000,
        splits: [split('s1', 'cat-food', 0), split('s2', '', 50000)],
      }),
    ];
    const byId = new Map(categoryBreakdown(db, 'expense', '2026-11').map((s) => [s.categoryId, s.total]));
    expect(byId.get('cat-food')).toBe(300000);
    expect(byId.get('cat-home')).toBe(200000);
    expect(byId.get('cat-bills')).toBe(100000);
    expect(byId.get('')).toBeUndefined();
    expect(categorySpendInMonth(db, 'cat-food', '2026-11')).toBe(300000);
  });

  it('buckets uncategorized transactions under cat-other once', () => {
    const db = defaultDB();
    db.txs = [tx({ id: 'no-cat', amount: 120000 })];
    const slices = categoryBreakdown(db, 'expense', '2026-11');
    expect(slices).toHaveLength(1);
    expect(slices[0]).toMatchObject({ categoryId: 'cat-other', total: 120000 });
  });

  it('categorySpendInMonth counts only the split share of the requested category', () => {
    const db = defaultDB();
    db.txs = [
      tx({
        id: 'divided',
        amount: 250000,
        categoryId: 'cat-shopping',
        splits: [split('s1', 'cat-food', 100000), split('s2', 'cat-transport', 150000)],
      }),
    ];
    expect(categorySpendInMonth(db, 'cat-food', '2026-11')).toBe(100000);
    expect(categorySpendInMonth(db, 'cat-transport', '2026-11')).toBe(150000);
    // التصنيف الأصلي للحركة المقسومة لا يأخذ المبلغ كاملاً
    expect(categorySpendInMonth(db, 'cat-shopping', '2026-11')).toBe(0);
    // شهر آخر لا يظهر
    expect(categorySpendInMonth(db, 'cat-food', '2026-10')).toBe(0);
  });

  it('budget rows honor split shares instead of the whole transaction', () => {
    const db = defaultDB();
    db.budgets = [{ id: 'b1', categoryId: 'cat-transport', capMinor: 1000000, month: '2026-11' }];
    db.txs = [
      tx({
        amount: 250000,
        categoryId: 'cat-food',
        splits: [split('s1', 'cat-food', 100000), split('s2', 'cat-transport', 150000)],
      }),
    ];
    const [row] = budgetRows(db, '2026-11');
    expect(row.spentMinor).toBe(150000);
  });

  it('converts 150 once at 2.02 and awards the tied remainder to the first share', () => {
    const db = dbWithUsdRate();
    const divided = tx({
      currency: 'USD', amount: 15000,
      appliedRate: { buy: 2.02, sell: 2.03, market: 'parallel', at: '2026-12-20T00:00:00Z' },
      splits: [split('a', 'food', 7500), split('b', 'travel', 7500)],
    });
    const shares = txCategoryShares(divided, db.settings);
    expect(shares.map(s => s.sypMinor)).toEqual([152, 151]);
    expect(txSypMinor(divided, db.settings)).toBe(303);
    divided.splits = [split('a', 'food', 2000), split('b', 'travel', 13000)];
    expect(txCategoryShares(divided, db.settings).map(s => s.sypMinor)).toEqual([40, 263]);
  });

  it('refuses overflow within an account and across accounts', () => {
    const db = defaultDB();
    const first = { ...db.accounts[0], currency: 'SYP' as const, opening: Number.MAX_SAFE_INTEGER };
    db.accounts = [first, { ...first, id: 'second', opening: 1 }];
    db.txs = [];
    expect(() => totalWealth(db)).toThrow(RangeError);
    db.txs = [tx({ accountId: first.id, amount: 1, kind: 'income' })];
    expect(() => accountBalance(db, first.id)).toThrow(RangeError);
  });

  it('txCategoryShares never returns both the whole amount and its parts', () => {
    const db = dbWithUsdRate();
    const divided = tx({
      currency: 'USD',
      amount: 10000,
      accountId: 'acc-cash-usd',
      categoryId: 'cat-shopping',
      appliedRate: { buy: 15000, sell: 15200, market: 'parallel', at: '2026-11-10T09:00:00.000Z' },
      splits: [split('s1', 'cat-food', 4000), split('s2', 'cat-transport', 6000)],
    });
    const shares = txCategoryShares(divided, db.settings);
    expect(shares.map((share) => share.categoryId)).toEqual(['cat-food', 'cat-transport']);
    expect(shares.reduce((acc, share) => acc + share.sypMinor, 0)).toBe(txSypMinor(divided, db.settings));
  });

  it('keeps the top seven named expense categories and groups all remaining spend into Other', () => {
    const db = defaultDB();
    db.categories = Array.from({ length: 9 }, (_, index) => ({
      id: `cat-${index + 1}`,
      name: `Category ${index + 1}`,
      color: `#00000${index + 1}`,
      emoji: 'x',
      kind: 'expense',
    })) as DB['categories'];
    db.txs = [
      ...Array.from({ length: 9 }, (_, index) => tx({
        id: `tx-${index + 1}`,
        categoryId: `cat-${index + 1}`,
        amount: (9 - index) * 100,
      })),
      tx({ id: 'existing-other', categoryId: 'cat-other', amount: 200 }),
    ];

    const slices = expensePieBreakdown(db, '2026-11');
    expect(slices.find((slice) => slice.categoryId === 'cat-other')?.total).toBe(500);
    expect(slices.reduce((sum, slice) => sum + slice.total, 0)).toBe(4_700);
    expect(slices.reduce((sum, slice) => sum + slice.share, 0)).toBeCloseTo(1);
  });
});

/* ==================== نجاة الأجزاء من الحفظ/الاستيراد ==================== */

describe('split persistence through storage sanitization', () => {
  it('keeps splits intact after a JSON round-trip (save → load/import)', () => {
    const db = defaultDB();
    db.txs = [
      tx({
        id: 'divided',
        amount: 250000,
        categoryId: 'cat-food',
        splits: [
          split('s1', 'cat-food', 100000, 'غداء'),
          split('s2', 'cat-transport', 150000),
        ],
      }),
    ];
    const imported = parseImportedDB(JSON.stringify(db));
    expect(imported.txs[0].splits).toEqual([
      { id: 's1', categoryId: 'cat-food', amount: 100000, note: 'غداء' },
      { id: 's2', categoryId: 'cat-transport', amount: 150000 },
    ]);
  });

  it('drops invalid parts, duplicate ids and keeps at most 20 parts', () => {
    const db = defaultDB();
    const many = Array.from({ length: 25 }, (_, index) => split(`s${index}`, 'cat-food', 1000));
    many.push(split('s0', 'cat-home', 999)); // معرّف مكرر
    db.txs = [
      tx({
        id: 'dirty',
        amount: 25000,
        splits: [
          split('ok', 'cat-food', 5000),
          split('zero', 'cat-food', 0),
          split('negative', 'cat-food', -100),
          { id: '', categoryId: 'cat-food', amount: 100 } as TxSplit,
          { id: 'no-cat', categoryId: '', amount: 100 } as TxSplit,
          ...many,
        ],
      }),
    ];
    const imported = parseImportedDB(JSON.stringify(db));
    const splits = imported.txs[0].splits ?? [];
    expect(splits).toHaveLength(20);
    expect(splits[0]).toEqual({ id: 'ok', categoryId: 'cat-food', amount: 5000 });
    expect(splits.some((part) => part.id === 'zero' || part.id === 'negative')).toBe(false);
    expect(new Set(splits.map((part) => part.id)).size).toBe(splits.length);
  });

  it('leaves transactions without splits without a splits key', () => {
    const db = defaultDB();
    db.txs = [tx({ id: 'plain', categoryId: 'cat-food' })];
    const imported = parseImportedDB(JSON.stringify(db));
    expect(imported.txs[0]).not.toHaveProperty('splits');
  });
});
