import {
  EMPTY_FILTER,
  activeFilterCount,
  emptyFilter,
  filterTxs,
  matchesText,
  normalizeSearch,
} from '../tx-filter';
import type { Account, Category, Tx } from '../types';

const accounts: Account[] = [
  { id: 'acc-cash', name: 'نقداً', kind: 'cash', currency: 'SYP', opening: 0 },
  { id: 'acc-usd', name: 'نقداً دولار', kind: 'cash', currency: 'USD', opening: 0 },
  { id: 'acc-bank', name: 'المصرف التجاري', kind: 'bank', currency: 'SYP', opening: 0 },
];

const categories: Category[] = [
  { id: 'cat-food', name: 'طعام', kind: 'expense', color: '#F97316', emoji: '🍽️' },
  { id: 'cat-bills', name: 'فواتير', kind: 'expense', color: '#8B5CF6', emoji: '🧾' },
  { id: 'cat-salary', name: 'راتب', kind: 'income', color: '#16A34A', emoji: '💼' },
];

const ctx = { accounts, categories };

function tx(partial: Partial<Tx>): Tx {
  return {
    id: 'tx-1',
    kind: 'expense',
    amount: 100000,
    currency: 'SYP',
    accountId: 'acc-cash',
    date: '2026-11-10',
    ...partial,
  } as Tx;
}

describe('normalizeSearch — تطبيع عربي للبحث', () => {
  it('يحذف التشكيل والتطويل', () => {
    expect(normalizeSearch('كِتَابٌ')).toBe('كتاب');
    expect(normalizeSearch('كتـــاب')).toBe('كتاب');
    expect(normalizeSearch('الإيصَال')).toBe('الايصال');
  });

  it('يوحّد الهمزات والألف والياء والتاء المربوطة', () => {
    expect(normalizeSearch('أحمد')).toBe('احمد');
    expect(normalizeSearch('إسلام')).toBe('اسلام');
    expect(normalizeSearch('آمن')).toBe('امن');
    expect(normalizeSearch('مصطفى')).toBe('مصطفي');
    expect(normalizeSearch('قهوة')).toBe('قهوه');
    expect(normalizeSearch('مؤمن')).toBe('مومن');
    expect(normalizeSearch('سائل')).toBe('سايل');
  });

  it('يحوّل الأرقام العربية والفارسية ويصغّر اللاتيني ويوحّد المسافات', () => {
    expect(normalizeSearch('فاتورة ١٢٣')).toBe('فاتوره 123');
    expect(normalizeSearch('۴۵۶')).toBe('456');
    expect(normalizeSearch('Coffee   SHOP')).toBe('coffee shop');
    expect(normalizeSearch('   ')).toBe('');
    expect(normalizeSearch('')).toBe('');
  });
});

describe('matchesText — مطابقة النص الحر', () => {
  const bill = tx({ id: 'bill', categoryId: 'cat-bills', note: 'إيصال كهرباء' });

  it('«إيصال» و«ايصال» و«الإيصَال» كلها تطابق نفس الحركة', () => {
    expect(matchesText(bill, 'إيصال', ctx)).toBe(true);
    expect(matchesText(bill, 'ايصال', ctx)).toBe(true);
    expect(matchesText(bill, 'الإيصَال', ctx)).toBe(true);
  });

  it('النص الفارغ أو المسافات تطابق كل شيء', () => {
    expect(matchesText(bill, '', ctx)).toBe(true);
    expect(matchesText(bill, '   ', ctx)).toBe(true);
  });

  it('كل كلمة مطلوبة (AND) وليس أي كلمة (OR)', () => {
    const home = tx({ id: 'home', note: 'فاتورة كهرباء المنزل' });
    expect(matchesText(home, 'فاتورة كهرباء', ctx)).toBe(true);
    expect(matchesText(home, 'فاتورة منزل', ctx)).toBe(true);
    expect(matchesText(home, 'فاتورة غاز', ctx)).toBe(false);
    expect(matchesText(home, 'كهرباء', ctx)).toBe(true);
  });

  it('يبحث في اسم التصنيف واسم الحساب والمستقبل أيضاً', () => {
    expect(matchesText(tx({ categoryId: 'cat-food', note: undefined }), 'طعام', ctx)).toBe(true);
    expect(matchesText(tx({ accountId: 'acc-bank', note: undefined }), 'المصرف', ctx)).toBe(true);
    expect(matchesText(tx({ accountId: 'acc-bank', note: undefined }), 'نقدا', ctx)).toBe(false);
    const transfer = tx({ kind: 'transfer', accountId: 'acc-cash', toAccountId: 'acc-bank', note: undefined });
    expect(matchesText(transfer, 'المصرف', ctx)).toBe(true);
  });

  it('لا ينفجر إن كان التصنيف أو الحساب محذوفاً', () => {
    expect(() => matchesText(tx({ categoryId: 'cat-gone', accountId: 'acc-gone' }), 'قهوة', ctx)).not.toThrow();
    expect(matchesText(tx({ categoryId: 'cat-gone', accountId: 'acc-gone', note: 'قهوة' }), 'قهوة', ctx)).toBe(true);
  });
});

describe('activeFilterCount — شارة العدّ', () => {
  it('المِرشِّح الفارغ صفر', () => {
    expect(activeFilterCount(EMPTY_FILTER)).toBe(0);
    expect(activeFilterCount(emptyFilter())).toBe(0);
    expect(Object.isFrozen(EMPTY_FILTER)).toBe(true);
  });

  it('النص ذو المسافات وحدها لا يُحتسب', () => {
    expect(activeFilterCount({ text: '   ' })).toBe(0);
    expect(activeFilterCount({ text: 'قهوة' })).toBe(1);
  });

  it('القيم الفارغة (null أو سلسلة فارغة) لا تُحتسب', () => {
    expect(
      activeFilterCount({ accountId: null, categoryId: '', currency: null, kind: null, from: '', to: null }),
    ).toBe(0);
  });

  it('يعدّ كل مِرشِّح فعّال', () => {
    const count = activeFilterCount({
      text: 'قهوة',
      accountId: 'acc-cash',
      categoryId: 'cat-food',
      currency: 'USD',
      kind: 'expense',
      from: '2026-01-01',
      to: '2026-12-31',
    });
    expect(count).toBe(7);
  });
});

describe('filterTxs — تطبيق المِرشِّحات', () => {
  const list = [
    tx({ id: 'a', date: '2026-11-01', kind: 'expense', amount: 1000, categoryId: 'cat-food' }),
    tx({ id: 'b', date: '2026-11-20', kind: 'income', amount: 5000, categoryId: 'cat-salary', accountId: 'acc-bank' }),
    tx({ id: 'c', date: '2026-11-10', kind: 'expense', amount: 2000, currency: 'USD', accountId: 'acc-usd', note: 'قهوة' }),
    tx({
      id: 'd',
      date: '2026-10-05',
      kind: 'transfer',
      amount: 3000,
      accountId: 'acc-cash',
      toAccountId: 'acc-bank',
    }),
    tx({ id: 'e', date: '2026-11-15', kind: 'expense', amount: 4000 }),
  ];

  it('بلا مِرشِّحات: يرتّب تنازلياً بالتاريخ ويعيد مصفوفة جديدة دون لمس الأصل', () => {
    const before = list.map((item) => item.id);
    const result = filterTxs(list, emptyFilter(), ctx);
    expect(result).not.toBe(list);
    expect(result.map((item) => item.id)).toEqual(['b', 'e', 'c', 'a', 'd']);
    // الأصل بترتيبه الأصلي
    expect(list.map((item) => item.id)).toEqual(before);
  });

  it('لا يلمس المصفوفة الأصلية حتى عند ترتيبها مسبقاً', () => {
    const copy = [...list];
    filterTxs(list, EMPTY_FILTER, ctx);
    expect(list).toEqual(copy);
  });

  it('يُرشِّح بالنوع', () => {
    expect(filterTxs(list, { kind: 'income' }, ctx).map((item) => item.id)).toEqual(['b']);
    expect(filterTxs(list, { kind: 'transfer' }, ctx).map((item) => item.id)).toEqual(['d']);
    expect(filterTxs(list, { kind: 'expense' }, ctx).map((item) => item.id)).toEqual(['e', 'c', 'a']);
  });

  it('التحويل يظهر تحت أي من طرفي الحساب', () => {
    const ids = filterTxs(list, { accountId: 'acc-bank' }, ctx).map((item) => item.id);
    expect(ids).toContain('d'); // المستقبل
    expect(ids).toContain('b'); // الحساب
    expect(filterTxs(list, { accountId: 'acc-cash' }, ctx).map((item) => item.id)).toContain('d');
  });

  it('التصنيف صارم: الحركة بلا تصنيف لا تطابق تصنيفاً مطلوباً', () => {
    expect(filterTxs(list, { categoryId: 'cat-food' }, ctx).map((item) => item.id)).toEqual(['a']);
    expect(filterTxs(list, { categoryId: 'cat-gone' }, ctx)).toEqual([]);
    // القيمة الفارغة تعني «بلا تصفية»
    expect(filterTxs(list, { categoryId: '' }, ctx)).toHaveLength(list.length);
  });

  it('يُرشِّح بالعملة', () => {
    expect(filterTxs(list, { currency: 'USD' }, ctx).map((item) => item.id)).toEqual(['c']);
    expect(filterTxs(list, { currency: 'EUR' }, ctx)).toEqual([]);
  });

  it('نطاق التاريخ شامل الطرفين', () => {
    expect(filterTxs(list, { from: '2026-11-10', to: '2026-11-15' }, ctx).map((item) => item.id)).toEqual([
      'e',
      'c',
    ]);
    // حدّ واحد يوم واحد
    expect(filterTxs(list, { from: '2026-11-10', to: '2026-11-10' }, ctx).map((item) => item.id)).toEqual(['c']);
    expect(filterTxs(list, { to: '2026-10-05' }, ctx).map((item) => item.id)).toEqual(['d']);
    expect(filterTxs(list, { from: '2026-11-16' }, ctx).map((item) => item.id)).toEqual(['b']);
  });

  it('نطاق التاريخ يعمل حتى مع تاريخ يحمل وقتاً', () => {
    const timed = tx({ id: 'timed', date: new Date(2026, 10, 10, 22, 45).toISOString() });
    expect(filterTxs([timed], { from: '2026-11-10', to: '2026-11-10' }, ctx)).toHaveLength(1);
    expect(filterTxs([timed], { from: '2026-11-11' }, ctx)).toHaveLength(0);
  });

  it('يدمج المِرشِّحات معاً', () => {
    const result = filterTxs(
      list,
      { kind: 'expense', currency: 'SYP', accountId: 'acc-cash', from: '2026-11-01', to: '2026-11-30', text: 'قهوة' },
      ctx,
    );
    // «قهوة» ملاحظة الحركة c لكن عملتها USD ⇒ لا تطابق هذا الدمج
    expect(result).toEqual([]);
    const withUsd = filterTxs(list, { kind: 'expense', currency: 'USD', text: 'قهوة' }, ctx);
    expect(withUsd.map((item) => item.id)).toEqual(['c']);
  });

  it('البحث النصي يمر عبر filterTxs بالعربية المطبَّعة', () => {
    expect(filterTxs(list, { text: 'القَهْوَة' }, ctx).map((item) => item.id)).toEqual(['c']);
    expect(filterTxs(list, { text: 'راتب' }, ctx).map((item) => item.id)).toEqual(['b']);
  });

  it('المصفوفة الفارغة أو المدخل الفارغ لا ينفجر', () => {
    expect(filterTxs([], emptyFilter(), ctx)).toEqual([]);
    expect(filterTxs([], { text: 'قهوة' }, ctx)).toEqual([]);
  });
});
