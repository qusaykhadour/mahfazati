/**
 * 🔷 v4.0.0 / Phase 4A-2 — عقود التنقّل الخمسة، مركز الحركات، والمدخرات داخل الحسابات.
 *
 * البوابة تحرس ما بُني في هذه المرحلة:
 *  ١) ترتيب التبويبات الرسمي: الرئيسية · الحركات · الحسابات · الديون · التقارير،
 *     وهدف لمس ≥ 48dp في الشريط السفلي والـRail، وغياب «المدخرات» من الشريط.
 *  ٢) تصفية الحركات: النوع، النطاق الزمني (اليوم/الأسبوع/الشهر/الكل)، البحث العربي
 *     المُطبَّع في الملاحظة/التصنيف/الحساب/المبلغ/التاريخ، وإخفاء المبالغ.
 *  ٣) عرض الحركات الزمني: «حركات اليوم» ثم «الأمس» ثم التاريخ، الأحدث أولاً.
 *  ٤) قسم المدخرات داخل شاشة الحسابات + بقاء المسار `/savings` عاملاً + رياضيات
 *     الإيداع/السحب.
 *  ٥) إشعار القفل الذي يُفرّغ نص البحث (`lock-signal`).
 */
jest.mock('react-native', () => ({
  PixelRatio: { getFontScale: jest.fn(() => 1) },
  Platform: { OS: 'android', select: (options: Record<string, unknown>) => options.android ?? options.default },
}));

import fs from 'fs';
import path from 'path';
import { TAB_ITEMS } from '../tabs';
import { touch } from '../../theme/design-tokens';
import {
  EMPTY_FILTER,
  TX_RANGES,
  activeFilterCount,
  filterTxs,
  normalizeSearch,
  rangeBounds,
  type FilterContext,
  type TxFilter,
} from '../tx-filter';
import { groupTxsByDay, txDayHeading } from '../tx-groups';
import {
  goalCompleted,
  goalRatio,
  moveGoalSaved,
} from '../savings-goals';
import {
  appLockedListenerCount,
  notifyAppLocked,
  resetAppLockedListeners,
  subscribeAppLocked,
} from '../lock-signal';
import type { Account, Category, Tx } from '../types';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const ar = JSON.parse(read('src/lib/i18n/ar.json')) as Record<string, string>;
const en = JSON.parse(read('src/lib/i18n/en.json')) as Record<string, string>;

// ────────────────────────────────────────────────────────────
// ١) التنقّل — التبويبات الخمس وترتيبها
// ────────────────────────────────────────────────────────────

describe('شريط التنقّل — التبويبات الخمس الرسمية', () => {
  it('الترتيب الدقيق: الرئيسية · الحركات · الحسابات · الديون · التقارير', () => {
    expect(TAB_ITEMS.map((item) => item.route)).toEqual([
      '/',
      '/transactions',
      '/accounts',
      '/debts',
      '/reports',
    ]);
    expect(TAB_ITEMS.map((item) => item.key)).toEqual([
      'tab.home',
      'tab.transactions',
      'tab.accounts',
      'tab.debts',
      'tab.reports',
    ]);
  });

  it('التسميات العربية/الإنجليزية موجودة ومطابقة للمطلوب', () => {
    expect(TAB_ITEMS.map((item) => ar[item.key])).toEqual([
      'الرئيسية',
      'الحركات',
      'الحسابات',
      'الديون',
      'التقارير',
    ]);
    expect(TAB_ITEMS.map((item) => en[item.key])).toEqual([
      'Home',
      'Transactions',
      'Accounts',
      'Debts',
      'Reports',
    ]);
    // لا تسمية فارغة في أي كتالوغ
    for (const item of TAB_ITEMS) {
      expect({ key: item.key, ar: ar[item.key].trim().length > 0, en: en[item.key].trim().length > 0 }).toEqual({
        key: item.key,
        ar: true,
        en: true,
      });
    }
  });

  it('«المدخرات» خرجت من الشريط وبقي مفتاح ترجمتها للمسار الاحتياطي', () => {
    expect(TAB_ITEMS.some((item) => item.route === '/savings')).toBe(false);
    // المفتاح يبقى في الكتالوغين حتى لا ينكسر `/savings` إن عرض عنواناً
    expect(typeof ar['tab.savings']).toBe('string');
    expect(typeof en['tab.savings']).toBe('string');
  });

  it('كل تبويب هدفه ≥ 48dp في الشريط السفلي وفي الـRail', () => {
    expect(touch.min).toBeGreaterThanOrEqual(48);
    expect(touch.comfortable).toBeGreaterThanOrEqual(48);
    const tabBar = read('src/components/TabBar.tsx');
    const rail = read('src/components/ResponsiveNavigation.tsx');
    const tabHeight = Number(tabBar.match(/minHeight: (\d+)/)?.[1]);
    expect(tabHeight).toBeGreaterThanOrEqual(touch.min);
    expect(tabBar).toContain('minWidth: touch.min');
    expect(rail).toContain('minHeight: 56');
    expect(56).toBeGreaterThanOrEqual(touch.min);
    // المصدر الوحيد للتبويبات هو `TAB_ITEMS` في المكوّنين
    expect(tabBar.includes('TAB_ITEMS.map')).toBe(true);
    expect(rail.includes('TAB_ITEMS.map')).toBe(true);
  });

  it('التسميات محمية من القصّ عند تكبير خط النظام', () => {
    expect(read('src/components/TabBar.tsx').includes('maxFontSizeMultiplier')).toBe(true);
    expect(read('src/components/ResponsiveNavigation.tsx').includes('maxFontSizeMultiplier')).toBe(true);
  });
});

// ────────────────────────────────────────────────────────────
// بيانات اختبار الحركات
// ────────────────────────────────────────────────────────────

const NOW = new Date(2026, 11, 15, 12, 0, 0); // 2026-12-15 الثلاثاء، الظهر المحلي

const accounts: Account[] = [
  { id: 'acc-cash', name: 'نقداً', kind: 'cash', currency: 'SYP', opening: 0 },
  { id: 'acc-bank', name: 'بنك سوريا', kind: 'bank', currency: 'USD', opening: 0 },
];

const categories: Category[] = [
  { id: 'cat-food', name: 'طعام', kind: 'expense', color: '#317058', emoji: '🍽️' },
  { id: 'cat-salary', name: 'راتب', kind: 'income', color: '#317058', emoji: '💼' },
];

const txs: Tx[] = [
  {
    id: 't-today',
    kind: 'expense',
    amount: 500000,
    currency: 'SYP',
    accountId: 'acc-cash',
    categoryId: 'cat-food',
    note: 'فاتورة إيصال الماء',
    date: '2026-12-15T18:00:00.000Z',
  },
  {
    id: 't-yesterday',
    kind: 'income',
    amount: 125000,
    currency: 'USD',
    accountId: 'acc-bank',
    categoryId: 'cat-salary',
    note: 'راتب كانون الأول',
    date: '2026-12-14T09:00:00.000Z',
  },
  {
    id: 't-week',
    kind: 'expense',
    amount: 25000,
    currency: 'SYP',
    accountId: 'acc-cash',
    categoryId: 'cat-food',
    note: 'خضار',
    date: '2026-12-09T07:00:00.000Z',
  },
  {
    id: 't-month',
    kind: 'transfer',
    amount: 100000,
    currency: 'SYP',
    accountId: 'acc-cash',
    toAccountId: 'acc-bank',
    toAmount: 800,
    note: 'تحويل شهري',
    date: '2026-12-03T11:00:00.000Z',
  },
  {
    id: 't-old',
    kind: 'expense',
    amount: 75000,
    currency: 'SYP',
    accountId: 'acc-cash',
    categoryId: 'cat-food',
    note: 'إيصال الكهرباء',
    date: '2026-11-20T10:00:00.000Z',
  },
];

const ctx: FilterContext = { accounts, categories };
const ids = (list: Tx[]): string[] => list.map((tx) => tx.id);

// ────────────────────────────────────────────────────────────
// ٢) تصفية النوع
// ────────────────────────────────────────────────────────────

describe('تصفية النوع — الكل · صرف · دخل · تحويل', () => {
  it('بلا نوع = كل الحركات مرتّبة من الأحدث للأقدم', () => {
    expect(ids(filterTxs(txs, EMPTY_FILTER, ctx, NOW))).toEqual([
      't-today',
      't-yesterday',
      't-week',
      't-month',
      't-old',
    ]);
  });

  it('كل نوع يعيد حركاته فقط', () => {
    expect(ids(filterTxs(txs, { kind: 'expense' }, ctx, NOW))).toEqual([
      't-today',
      't-week',
      't-old',
    ]);
    expect(ids(filterTxs(txs, { kind: 'income' }, ctx, NOW))).toEqual(['t-yesterday']);
    expect(ids(filterTxs(txs, { kind: 'transfer' }, ctx, NOW))).toEqual(['t-month']);
  });

  it('النوع الفارغ لا يصفّي شيئاً (كل الخيارات = بلا مرشِّح)', () => {
    expect(ids(filterTxs(txs, { kind: null }, ctx, NOW))).toHaveLength(txs.length);
  });
});

// ────────────────────────────────────────────────────────────
// ٣) النطاق الزمني
// ────────────────────────────────────────────────────────────

describe('النطاق الزمني — اليوم · الأسبوع · الشهر · الكل', () => {
  it('حدود كل نطاق بصيغة YYYY-MM-DD (وقت مرجعي حتمي)', () => {
    expect(TX_RANGES).toEqual(['today', 'week', 'month', 'all']);
    expect(rangeBounds('today', NOW)).toEqual({ from: '2026-12-15', to: '2026-12-15' });
    // أسبوع متحرّك: آخر ٧ أيام بما فيها اليوم
    expect(rangeBounds('week', NOW)).toEqual({ from: '2026-12-09', to: '2026-12-15' });
    // الشهر الجاري كاملاً — حركة بتاريخ قادم داخل الشهر تبقى ظاهرة
    expect(rangeBounds('month', NOW)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(rangeBounds('all', NOW)).toEqual({ from: null, to: null });
    expect(rangeBounds(null, NOW)).toEqual({ from: null, to: null });
  });

  it('كل نطاق يصفّي بقائمة النتائج المتوقعة', () => {
    expect(ids(filterTxs(txs, { range: 'today' }, ctx, NOW))).toEqual(['t-today']);
    expect(ids(filterTxs(txs, { range: 'week' }, ctx, NOW))).toEqual([
      't-today',
      't-yesterday',
      't-week',
    ]);
    expect(ids(filterTxs(txs, { range: 'month' }, ctx, NOW))).toEqual([
      't-today',
      't-yesterday',
      't-week',
      't-month',
    ]);
    expect(ids(filterTxs(txs, { range: 'all' }, ctx, NOW))).toHaveLength(txs.length);
  });

  it('النطاق + «من/إلى» يتقاطعان معاً (لا يوسّع أحدهما الآخر)', () => {
    // شهر كانون الأول + من 14 ⇒ اليوم والبارحة فقط
    expect(ids(filterTxs(txs, { range: 'month', from: '2026-12-14' }, ctx, NOW))).toEqual([
      't-today',
      't-yesterday',
    ]);
    // شهر + إلى 9 ⇒ حركة 9 والـ3 فقط
    expect(ids(filterTxs(txs, { range: 'month', to: '2026-12-09' }, ctx, NOW))).toEqual([
      't-week',
      't-month',
    ]);
  });

  it('عدّاد المرشِّحات يحسب النطاق الفعّال فقط (ليس «الكل»)', () => {
    expect(activeFilterCount({ range: 'month' })).toBe(1);
    expect(activeFilterCount({ range: 'all' })).toBe(0);
    expect(activeFilterCount({ kind: 'expense', range: 'week', text: 'ماء' })).toBe(3);
  });
});

// ────────────────────────────────────────────────────────────
// ٤) البحث العربي المُطبَّع
// ────────────────────────────────────────────────────────────

describe('البحث الفوري — تطبيع عربي في الملاحظة/التصنيف/الحساب/المبلغ/التاريخ', () => {
  it('التطبيع يوحّد الهمزات والتاء المربوطة والتشكيل والأرقام العربية', () => {
    expect(normalizeSearch('الإيصَال')).toBe('الايصال');
    expect(normalizeSearch('ايصال')).toBe('ايصال');
    expect(normalizeSearch('مصروفـات')).toBe('مصروفات');
    expect(normalizeSearch('١٢٣٤٥')).toBe('12345');
    // التاء المربوطة تصير هاءً أيضاً: «فاتورة» ⇒ «فاتوره»
    expect(normalizeSearch('  فاتورة   الماء  ')).toBe('فاتوره الماء');
  });

  it('الملاحظة: البحث بلا همزة/بهمزة/بالتعريف يجد «إيصال»', () => {
    for (const needle of ['ايصال', 'إيصال', 'الإيصَال', 'فاتورة', 'ماء']) {
      expect({ needle, found: ids(filterTxs(txs, { text: needle }, ctx, NOW)) }).toEqual({
        needle,
        found: expect.arrayContaining(['t-today']),
      });
    }
  });

  it('اسم الحساب واسم التصنيف داخل كومة البحث', () => {
    // «بنك»: حساب الحركة أو الحساب المستقبل في التحويل — كلاهما داخل الكومة
    expect(ids(filterTxs(txs, { text: 'بنك' }, ctx, NOW))).toEqual(['t-yesterday', 't-month']);
    expect(ids(filterTxs(txs, { text: 'طعام' }, ctx, NOW))).toEqual([
      't-today',
      't-week',
      't-old',
    ]);
  });

  it('المبلغ: البحث برقم يجد الحركة (1250 ⇒ 1,250.00 دولار)', () => {
    expect(ids(filterTxs(txs, { text: '1250' }, ctx, NOW))).toEqual(['t-yesterday']);
    expect(ids(filterTxs(txs, { text: '500000' }, ctx, NOW))).toEqual(['t-today']);
  });

  it('👁️ إخفاء المبالغ يمنع البحث بالأرقام وليس البحث في الملاحظة', () => {
    const hiddenCtx: FilterContext = { ...ctx, hideAmounts: true };
    expect(ids(filterTxs(txs, { text: '1250' }, hiddenCtx, NOW))).toEqual([]);
    expect(ids(filterTxs(txs, { text: 'راتب' }, hiddenCtx, NOW))).toEqual(['t-yesterday']);
  });

  it('التاريخ داخل كومة البحث (2026-12 يجد حركات كانون الأول)', () => {
    expect(ids(filterTxs(txs, { text: '2026-12' }, ctx, NOW))).toEqual([
      't-today',
      't-yesterday',
      't-week',
      't-month',
    ]);
    expect(ids(filterTxs(txs, { text: '2026-11' }, ctx, NOW))).toEqual(['t-old']);
  });

  it('كل الكلمات مطلوبة (AND) والمسافات وحدها بلا تصفية', () => {
    expect(ids(filterTxs(txs, { text: 'فاتورة ماء' }, ctx, NOW))).toEqual(['t-today']);
    expect(ids(filterTxs(txs, { text: 'فاتورة راتب' }, ctx, NOW))).toEqual([]);
    expect(ids(filterTxs(txs, { text: '   ' }, ctx, NOW))).toHaveLength(txs.length);
  });

  it('النوع + النطاق + البحث تعمل معاً على نفس القائمة', () => {
    const combined: TxFilter = { kind: 'expense', range: 'month', text: 'ماء' };
    expect(ids(filterTxs(txs, combined, ctx, NOW))).toEqual(['t-today']);
  });

  it('التصفية لا تعدّل المصفوفة الأصلية ولا ترتيبها', () => {
    const before = ids(txs);
    filterTxs(txs, { kind: 'income', text: 'راتب', range: 'week' }, ctx, NOW);
    expect(ids(txs)).toEqual(before);
  });
});

// ────────────────────────────────────────────────────────────
// ٥) العرض الزمني المجمّع
// ────────────────────────────────────────────────────────────

describe('تجميع الحركات باليوم — عناوين عربية منسّقة', () => {
  it('عنوان اليوم والأمس ثم التاريخ المنسّق', () => {
    expect(txDayHeading('2026-12-15T10:00:00.000Z', 'ar', NOW)).toBe('حركات اليوم');
    expect(txDayHeading('2026-12-14T10:00:00.000Z', 'ar', NOW)).toBe('الأمس');
    const older = txDayHeading('2026-12-09T10:00:00.000Z', 'ar', NOW);
    expect(older).not.toBe('حركات اليوم');
    expect(older).not.toBe('الأمس');
    expect(older).toContain('كانون الأول');
    // الإنجليزية
    expect(txDayHeading('2026-12-15T10:00:00.000Z', 'en', NOW)).toBe("Today's transactions");
    expect(txDayHeading('2026-12-14T10:00:00.000Z', 'en', NOW)).toBe('Yesterday');
  });

  it('المجموعات من الأحدث للأقدم، وداخل اليوم من الأحدث للأقدم', () => {
    const groups = groupTxsByDay(txs, 'ar', NOW);
    expect(groups.map((group) => group.day)).toEqual([
      '2026-12-15',
      '2026-12-14',
      '2026-12-09',
      '2026-12-03',
      '2026-11-20',
    ]);
    expect(groups.map((group) => group.label)).toEqual([
      'حركات اليوم',
      'الأمس',
      txDayHeading('2026-12-09T10:00:00.000Z', 'ar', NOW),
      txDayHeading('2026-12-03T10:00:00.000Z', 'ar', NOW),
      txDayHeading('2026-11-20T10:00:00.000Z', 'ar', NOW),
    ]);
    // كل الحركات موجودة مرة واحدة بلا فقدان
    expect(groups.flatMap((group) => ids(group.txs)).sort()).toEqual([...ids(txs)].sort());
  });

  it('لا يعدّل المصفوفة الأصلية', () => {
    const before = ids(txs);
    groupTxsByDay(txs, 'ar', NOW);
    expect(ids(txs)).toEqual(before);
  });
});

// ────────────────────────────────────────────────────────────
// ٦) المدخرات داخل «الحسابات» والمسار الاحتياطي
// ────────────────────────────────────────────────────────────

describe('المدخرات والأهداف — مدمجة في الحسابات وبقاء /savings', () => {
  it('شاشة الحسابات تعرض قسم المدخرات', () => {
    const accountsScreen = read('src/app/accounts.tsx');
    expect(accountsScreen.includes("from '../components/SavingsSection'")).toBe(true);
    expect(accountsScreen.includes('<SavingsSection')).toBe(true);
    // A single savings subtree survives phone/tablet layout changes.
    expect(accountsScreen.split('<SavingsSection').length - 1).toBe(1);
    expect(accountsScreen.split('{savingsBlock}').length - 1).toBe(1);
    expect(accountsScreen).toContain('<MasterDetailView');
    expect(accountsScreen).not.toMatch(/if\s*\(isMasterDetail\)\s*\{\s*return/);
  });

  it('المسار /savings باقٍ ويعرض نفس المكوّن بلا زر إضافة مكرّر', () => {
    expect(fs.existsSync(path.join(ROOT, 'src/app/savings.tsx'))).toBe(true);
    const savingsScreen = read('src/app/savings.tsx');
    expect(savingsScreen.includes("from '../components/SavingsSection'")).toBe(true);
    expect(savingsScreen.includes('showAddButton={false}')).toBe(true);
  });

  it('قسم المدخرات فيه ملخّص وأهداف وإيداع/سحب وإنشاء هدف واحد', () => {
    const section = read('src/components/SavingsSection.tsx');
    expect(section.includes("t('savings.total')")).toBe(true);
    expect(section.includes("t('savings.sectionTitle')")).toBe(true);
    expect(section.includes("t('savings.deposit')")).toBe(true);
    expect(section.includes("t('savings.withdraw')")).toBe(true);
    expect(section.split("t('savings.add')").length - 1).toBe(1);
    expect(section.includes('moveGoalSaved')).toBe(true);
  });

  it('مفاتيح قسم المدخرات موجودة في الكتالوغين', () => {
    for (const key of [
      'savings.sectionTitle',
      'savings.deposit',
      'savings.withdraw',
      'savings.depositTo',
      'savings.withdrawFrom',
      'savings.amount',
      'savings.errAmount',
    ]) {
      expect({ key, ar: typeof ar[key], en: typeof en[key] }).toEqual({
        key,
        ar: 'string',
        en: 'string',
      });
    }
  });
});

// ────────────────────────────────────────────────────────────
// ٧) رياضيات إيداع/سحب الهدف
// ────────────────────────────────────────────────────────────

describe('moveGoalSaved — إيداع/سحب بلا كسر أي حدّ', () => {
  it('الإيداع يزيد، والسحب ينقص', () => {
    expect(moveGoalSaved(1000, 500, 'deposit')).toEqual({ saved: 1500, changed: true, capped: false });
    expect(moveGoalSaved(1000, 300, 'withdraw')).toEqual({ saved: 700, changed: true, capped: false });
  });

  it('السحب لا ينزل تحت الصفر ويعلن القصّ', () => {
    expect(moveGoalSaved(200, 500, 'withdraw')).toEqual({ saved: 0, changed: true, capped: true });
    expect(moveGoalSaved(0, 500, 'withdraw')).toEqual({ saved: 0, changed: false, capped: true });
  });

  it('المبلغ صفر/سالب/غير رقمي لا يغيّر شيئاً', () => {
    for (const amount of [0, -50, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect({ amount, result: moveGoalSaved(1000, amount, 'deposit') }).toEqual({
        amount,
        result: { saved: 1000, changed: false, capped: false },
      });
    }
  });

  it('الحساب لا يخرج عن السقف المالي (تجميع كبير آمن)', () => {
    const huge = Number.MAX_SAFE_INTEGER;
    const result = moveGoalSaved(huge, huge, 'deposit');
    expect(Number.isFinite(result.saved)).toBe(true);
    expect(result.saved).toBeLessThanOrEqual(1_000_000_000_000_000);
    expect(result.changed).toBe(true);
  });

  it('نسبة الإنجاز والاكتمال محصورتان بلا قسمة على صفر', () => {
    expect(goalRatio(500, 1000)).toBe(0.5);
    expect(goalRatio(2000, 1000)).toBe(1);
    expect(goalRatio(500, 0)).toBe(0);
    expect(goalCompleted(1000, 1000)).toBe(true);
    expect(goalCompleted(999, 1000)).toBe(false);
    expect(goalCompleted(1000, 0)).toBe(false);
  });
});

// ────────────────────────────────────────────────────────────
// ٨) شاشة الحركات تستخدم ما بُني
// ────────────────────────────────────────────────────────────

describe('شاشة الحركات — البحث والنطاق والنوع والتجميع', () => {
  const screen = read('src/app/transactions.tsx');

  it('تستهلك المِرشِّح المُطبَّع والتجميع اليومي', () => {
    expect(screen.includes('filterTxs')).toBe(true);
    expect(screen.includes('groupTxsByDay')).toBe(true);
    expect(screen.includes('TX_RANGES')).toBe(true);
    expect(screen.includes('txList.range')).toBe(true);
    expect(screen.includes('txList.kind')).toBe(true);
  });

  it('تحترم إخفاء المبالغ في البحث وتُفرّغ البحث عند القفل', () => {
    expect(screen.includes('hideAmounts')).toBe(true);
    expect(screen.includes('subscribeAppLocked')).toBe(true);
    expect(screen.includes("text: ''")).toBe(true);
  });

  it('تستعمل أقراصًا بحد أدنى 48dp لكل خيارات التصفية', () => {
    // كل خيارات النوع والنطاق عبر `Chip` (minHeight 48dp في ui.tsx)
    const ui = read('src/components/ui.tsx');
    expect(ui.includes('minHeight: 48')).toBe(true);
    expect(screen.includes('<Chip')).toBe(true);
  });
});

// ────────────────────────────────────────────────────────────
// ٩) قناة إشعار القفل
// ────────────────────────────────────────────────────────────

describe('lock-signal — إشعار واحد يصل لكل مستمع', () => {
  beforeEach(() => {
    resetAppLockedListeners();
  });

  it('الاشتراك يستقبل الإشعار وإلغاؤه يوقفه', () => {
    const seen: string[] = [];
    const off = subscribeAppLocked(() => seen.push('a'));
    const offB = subscribeAppLocked(() => seen.push('b'));
    expect(appLockedListenerCount()).toBe(2);
    notifyAppLocked();
    expect(seen).toEqual(['a', 'b']);
    off();
    notifyAppLocked();
    expect(seen).toEqual(['a', 'b', 'b']);
    expect(appLockedListenerCount()).toBe(1);
    offB();
    expect(appLockedListenerCount()).toBe(0);
  });

  it('مستمع يرمي لا يمنع بقية المستمعين (القفل لا ينكسر)', () => {
    const seen: string[] = [];
    subscribeAppLocked(() => {
      throw new Error('boom');
    });
    subscribeAppLocked(() => seen.push('ok'));
    expect(() => notifyAppLocked()).not.toThrow();
    expect(seen).toEqual(['ok']);
  });

  it('LockGate يُطلق الإشعار عند انتقال القفل', () => {
    const gate = read('src/components/LockGate.tsx');
    expect(gate.includes('notifyAppLocked')).toBe(true);
    expect(gate.includes('}, [locked]);')).toBe(true);
  });
});
