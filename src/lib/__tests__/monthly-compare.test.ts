import { __reset } from '../../__mocks__/async-storage';
import { monthlyCompare } from '../monthly-compare';
import { defaultDB } from '../storage';
import type { DB, Tx } from '../types';

function tx(partial: Partial<Tx>): Tx {
  return {
    id: 'tx-1',
    kind: 'expense',
    amount: 100000,
    currency: 'SYP',
    accountId: 'acc-cash',
    date: '2026-03-10',
    ...partial,
  } as Tx;
}

function dbWith(txs: Tx[], patch?: (db: DB) => void): DB {
  const db = defaultDB();
  db.txs = txs;
  if (patch) patch(db);
  return db;
}

beforeEach(() => __reset());

describe('monthlyCompare — إجماليات الشهر مقابل السابق', () => {
  it('يجمع الدخل والمصروف والصافي للشهرين', () => {
    const db = dbWith([
      tx({ id: 'a', kind: 'income', amount: 500000, date: '2026-03-01', categoryId: 'cat-salary' }),
      tx({ id: 'b', kind: 'expense', amount: 300000, date: '2026-03-05', categoryId: 'cat-food' }),
      tx({ id: 'c', kind: 'income', amount: 400000, date: '2026-02-01', categoryId: 'cat-salary' }),
      tx({ id: 'd', kind: 'expense', amount: 200000, date: '2026-02-10', categoryId: 'cat-food' }),
    ]);
    const result = monthlyCompare(db, '2026-03');

    expect(result.current.month).toBe('2026-03');
    expect(result.previous.month).toBe('2026-02');
    expect(result.current.incomeMinor).toBe(500000);
    expect(result.current.expenseMinor).toBe(300000);
    expect(result.current.netMinor).toBe(200000);
    expect(result.previous.incomeMinor).toBe(400000);
    expect(result.previous.expenseMinor).toBe(200000);
    expect(result.previous.netMinor).toBe(200000);
    expect(result.incomeChangePct).toBe(25);
    expect(result.expenseChangePct).toBe(50);
    expect(result.netChangeMinor).toBe(0);
  });

  it('يستثني التحويلات من الدخل والمصروف', () => {
    const db = dbWith([
      tx({ kind: 'transfer', amount: 900000, accountId: 'acc-cash', toAccountId: 'acc-usd', date: '2026-03-02' }),
    ]);
    const result = monthlyCompare(db, '2026-03');
    expect(result.current.incomeMinor).toBe(0);
    expect(result.current.expenseMinor).toBe(0);
    expect(result.current.netMinor).toBe(0);
    expect(result.categories).toEqual([]);
  });

  it('يحسب التغير عبر حدود السنة (كانون الثاني مقابل كانون الأول)', () => {
    const db = dbWith([
      tx({ kind: 'expense', amount: 100000, date: '2026-01-10', categoryId: 'cat-food' }),
      tx({ kind: 'expense', amount: 50000, date: '2025-12-10', categoryId: 'cat-food' }),
    ]);
    const result = monthlyCompare(db, '2026-01');
    expect(result.previous.month).toBe('2025-12');
    expect(result.previous.expenseMinor).toBe(50000);
    expect(result.expenseChangePct).toBe(100);
  });

  it('نسب null عندما يكون الشهر السابق صفراً', () => {
    const db = dbWith([
      tx({ kind: 'income', amount: 700000, date: '2026-05-02', categoryId: 'cat-salary' }),
      tx({ kind: 'expense', amount: 200000, date: '2026-05-04', categoryId: 'cat-food' }),
    ]);
    const result = monthlyCompare(db, '2026-05');
    expect(result.previous.incomeMinor).toBe(0);
    expect(result.incomeChangePct).toBeNull();
    expect(result.expenseChangePct).toBeNull();
    expect(result.netChangeMinor).toBe(500000);
  });

  it('شهر غير معروف أو فارغ: أصفار ومصفوفة فارغة بلا NaN', () => {
    const db = dbWith([tx({ amount: 100000, date: '2026-03-10' })]);
    for (const month of ['', 'غير-شهر', '2026-3', '2026-13']) {
      const result = monthlyCompare(db, month);
      const numbers = [
        result.current.incomeMinor,
        result.current.expenseMinor,
        result.current.netMinor,
        result.previous.incomeMinor,
        result.previous.expenseMinor,
        result.previous.netMinor,
        result.netChangeMinor,
      ];
      numbers.forEach((value) => expect(Number.isFinite(value)).toBe(true));
      expect(result.current.expenseMinor).toBe(0);
      expect(result.categories).toEqual([]);
      expect(result.incomeChangePct).toBeNull();
      expect(result.expenseChangePct).toBeNull();
    }
  });

  it('قاعدة بيانات فارغة: لا NaN ولا قيم مفقودة', () => {
    const result = monthlyCompare(defaultDB(), '2026-06');
    expect(result.current).toEqual({ month: '2026-06', incomeMinor: 0, expenseMinor: 0, netMinor: 0 });
    expect(result.previous).toEqual({ month: '2026-05', incomeMinor: 0, expenseMinor: 0, netMinor: 0 });
    expect(result.categories).toEqual([]);
    expect(result.incomeChangePct).toBeNull();
    expect(result.expenseChangePct).toBeNull();
    expect(result.netChangeMinor).toBe(0);
  });
});

describe('monthlyCompare — فروق التصنيفات', () => {
  it('صف لكل تصنيف في أحد الشهرين، مع الفرق والنسبة', () => {
    const db = dbWith([
      tx({ id: 'a', amount: 300000, date: '2026-03-05', categoryId: 'cat-food' }),
      tx({ id: 'b', amount: 100000, date: '2026-03-06', categoryId: 'cat-transport' }),
      tx({ id: 'c', amount: 200000, date: '2026-02-05', categoryId: 'cat-food' }),
    ]);
    const rows = monthlyCompare(db, '2026-03').categories;

    expect(rows).toHaveLength(2);
    const food = rows.find((row) => row.categoryId === 'cat-food')!;
    expect(food.name).toBe('طعام');
    expect(food.emoji).toBe('🍽️');
    expect(food.currentMinor).toBe(300000);
    expect(food.previousMinor).toBe(200000);
    expect(food.deltaMinor).toBe(100000);
    expect(food.changePct).toBe(50);
  });

  it('تصنيف جديد هذا الشهر: changePct = null والفرق كامل المبلغ', () => {
    const db = dbWith([
      tx({ amount: 100000, date: '2026-03-06', categoryId: 'cat-transport' }),
    ]);
    const [row] = monthlyCompare(db, '2026-03').categories;
    expect(row.categoryId).toBe('cat-transport');
    expect(row.previousMinor).toBe(0);
    expect(row.deltaMinor).toBe(100000);
    expect(row.changePct).toBeNull();
  });

  it('الترتيب: الأكبر حالياً أولاً ثم الأكبر سابقاً عند التساوي', () => {
    const db = dbWith([
      tx({ id: 'a', amount: 100000, date: '2026-03-02', categoryId: 'cat-food' }),
      tx({ id: 'b', amount: 300000, date: '2026-03-03', categoryId: 'cat-bills' }),
      tx({ id: 'c', amount: 200000, date: '2026-03-04', categoryId: 'cat-home' }),
      // تساوٍ في الحالي (١٠٠٠٠٠) والحسم بالسابق
      tx({ id: 'd', amount: 100000, date: '2026-03-05', categoryId: 'cat-health' }),
      tx({ id: 'e', amount: 50000, date: '2026-02-05', categoryId: 'cat-health' }),
    ]);
    const ids = monthlyCompare(db, '2026-03').categories.map((row) => row.categoryId);
    expect(ids).toEqual(['cat-bills', 'cat-home', 'cat-health', 'cat-food']);
  });

  it('يقيّد الجدول بـ ١٢ صفاً كحد أقصى', () => {
    const db = dbWith([], (draft) => {
      for (let i = 0; i < 14; i += 1) {
        draft.categories.push({
          id: `cat-x${i}`,
          name: `فئة ${i}`,
          kind: 'expense',
          color: '#123456',
          emoji: '🔸',
        });
      }
      draft.txs = Array.from({ length: 14 }, (_, i) =>
        tx({
          id: `t${i}`,
          amount: (i + 1) * 1000,
          date: '2026-03-10',
          categoryId: `cat-x${i}`,
        }),
      );
    });
    const rows = monthlyCompare(db, '2026-03').categories;
    expect(rows).toHaveLength(12);
    expect(rows[0].categoryId).toBe('cat-x13');
    expect(rows[11].categoryId).toBe('cat-x2');
  });

  it('الحركة بلا تصنيف تُجمَّع تحت «أخرى» كما في selectors', () => {
    const db = dbWith([tx({ amount: 80000, date: '2026-03-09', categoryId: undefined })]);
    const [row] = monthlyCompare(db, '2026-03').categories;
    expect(row.categoryId).toBe('cat-other');
    expect(row.name).toBe('أخرى');
    expect(row.currentMinor).toBe(80000);
  });

  it('تصنيف محذوف أو مجهول: اسم/لون/رمز احتياطي بلا انفجار', () => {
    const db = dbWith([tx({ amount: 60000, date: '2026-03-11', categoryId: 'cat-gone' })]);
    const [row] = monthlyCompare(db, '2026-03').categories;
    expect(row.categoryId).toBe('cat-gone');
    expect(row.name).toBe('أخرى');
    expect(row.color).toBe('#64748B');
    expect(row.emoji).toBe('📦');
  });

  it('يحوّل العملات الأجنبية إلى الليرة', () => {
    const db = dbWith(
      [tx({ amount: 10000, currency: 'USD', date: '2026-03-03', categoryId: 'cat-food' })],
      (draft) => {
        draft.settings.rates.USD = {
          parallel: { buy: 15000, sell: 15200 },
          official: { buy: 13000, sell: 13200 },
        };
      },
    );
    const result = monthlyCompare(db, '2026-03');
    expect(result.current.expenseMinor).toBe(100 * 15000);
    expect(result.categories[0].currentMinor).toBe(100 * 15000);
  });
});

describe('monthlyCompare — احترام السعر المجمّد (انحدار أساسي)', () => {
  it('حركة USD بلقطة appliedRate تُجمَّع بقيمة اللقطة لا بسعر اليوم', () => {
    const db = dbWith([], (draft) => {
      draft.settings.rates.USD = {
        parallel: { buy: 16000, sell: 16100 },
        official: { buy: 15000, sell: 15100 },
      };
      draft.txs = [
        tx({
          amount: 10000, // 100 دولار
          currency: 'USD',
          date: '2026-03-05',
          categoryId: 'cat-food',
          appliedRate: {
            buy: 15000,
            sell: 15200,
            market: 'parallel',
            at: '2026-03-01T00:00:00.000Z',
          },
        }),
      ];
    });

    // ١٠٠ دولار × ١٥٠٠٠ (المجمّد) = ١٬٥٠٠٬٠٠٠ ليرة — لا ١٦٠٠٠ من الجدول الحالي
    expect(monthlyCompare(db, '2026-03').current.expenseMinor).toBe(1_500_000);

    // تحديث الجدول لاحقاً لا يحرّك أرقام الشهر القديم
    db.settings.rates.USD = {
      parallel: { buy: 20000, sell: 20100 },
      official: { buy: 19000, sell: 19100 },
    };
    expect(monthlyCompare(db, '2026-03').current.expenseMinor).toBe(1_500_000);
    expect(monthlyCompare(db, '2026-03').categories[0].currentMinor).toBe(1_500_000);

    // حركة بلا لقطة تتبع السعر الحالي (١٠٠ × ٢٠٠٠٠)
    db.txs = [tx({ amount: 10000, currency: 'USD', date: '2026-03-06', categoryId: 'cat-food' })];
    expect(monthlyCompare(db, '2026-03').current.expenseMinor).toBe(2_000_000);
  });
});

describe('monthlyCompare — حالات السعر الناقص', () => {
  it('لا يحوّل المصروف الأجنبي غير المسعّر إلى صفر أو نسبة -100%', () => {
    const db = dbWith([
      tx({ id: 'previous', amount: 3000, date: '2026-02-05', categoryId: 'cat-food' }),
      tx({ id: 'missing', currency: 'USD', amount: 1000, date: '2026-03-05', categoryId: 'cat-food' }),
    ]);

    const result = monthlyCompare(db, '2026-03');

    expect(result.current.expenseMinor).toBeNull();
    expect(result.current.expenseStatus).toBe('unavailable');
    expect(result.current.netMinor).toBeNull();
    expect(result.current.netStatus).toBe('unavailable');
    expect(result.expenseChangePct).toBeNull();
    expect(result.netChangeMinor).toBeNull();
    expect(result.categories[0]).toMatchObject({
      currentMinor: null,
      currentStatus: 'unavailable',
      previousMinor: 3000,
      deltaMinor: null,
      changePct: null,
    });
  });

  it('rejects a partial baseline without suppressing fully priced changes or a real drop to zero', () => {
    const db = dbWith([
      tx({ id: 'past', amount: 3000, date: '2026-02-05', categoryId: 'cat-food' }),
      tx({ id: 'split', currency: 'USD', amount: 1000, date: '2026-02-06', categoryId: 'cat-home', splits: [
        { id: 'a', categoryId: 'cat-food', amount: 600 }, { id: 'b', categoryId: 'cat-health', amount: 400 },
      ] }),
      tx({ id: 'now', amount: 4000, categoryId: 'cat-food' }),
      tx({ id: 'old-income', kind: 'income', date: '2026-02-10' }),
      tx({ id: 'old-bills', date: '2026-02-10', categoryId: 'cat-bills' }),
    ]);
    const result = monthlyCompare(db, '2026-03');
    expect(result.previous.expenseStatus).toBe('partial');
    expect(result.expenseChangePct).toBeNull();
    expect(result.netChangeMinor).toBeNull();
    expect(result.incomeChangePct).toBe(-100);
    expect(result.categories).toHaveLength(3);
    expect(result.categories).toEqual(expect.arrayContaining([
      expect.objectContaining({ categoryId: 'cat-food', previousStatus: 'partial', previousMinor: 3000, changePct: null, deltaMinor: null }),
      expect.objectContaining({ categoryId: 'cat-health', previousStatus: 'unavailable', previousMinor: null, changePct: null }),
      expect.objectContaining({ categoryId: 'cat-bills', changePct: -100 }),
    ]));
  });

  it('يحافظ على الإجمالي المعروف ويضع عليه حالة جزئية عند اختلاط العملات', () => {
    const db = dbWith([
      tx({ id: 'known', currency: 'SYP', amount: 2500, date: '2026-03-05', categoryId: 'cat-food' }),
      tx({ id: 'missing', currency: 'USD', amount: 1000, date: '2026-03-06', categoryId: 'cat-food' }),
    ]);

    const result = monthlyCompare(db, '2026-03');

    expect(result.current.expenseMinor).toBe(2500);
    expect(result.current.expenseStatus).toBe('partial');
    expect(result.current.netStatus).toBe('partial');
    expect(result.expenseChangePct).toBeNull();
    expect(result.categories[0]).toMatchObject({ currentMinor: 2500, currentStatus: 'partial', changePct: null });
  });
});
