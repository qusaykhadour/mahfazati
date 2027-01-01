import { paginateTxs, runIntegrityCheck, topCategoriesForYear, yearSummaries } from '../analytics';
import { accountBalance } from '../selectors';
import type { Account, Category, DB, Tx } from '../types';

/**
 * اختبار إجهاد لمحرّك التحليل: 100,000 حركة موزّعة على 10 سنوات.
 *
 * لماذا 100 ألف؟ لأن المستخدم الذي يسجّل 30 حركة يومياً يصلها في 9 سنوات، وهذا
 * هو السقف الواقعي للتطبيق (سقف الاستيراد في storage.ts هو 20,000 حركة لكل ملف).
 * الاختبار يقيس الزمن فعلياً ويطبع القياسات، فلا يمكن أن «يمرّ» وهو بطيء بصمت.
 *
 * التنبيهات:
 *  - مُولِّد أرقام شبه عشوائي حتمي (mulberry32) ببذرة ثابتة: نفس البيانات في كل
 *    تشغيل، فلا اختبار عائم (flaky) ولا بيانات عشوائية مختلفة بين CI والجهاز.
 *  - كل المبالغ أعداد صحيحة بوحدات الأصغر (minor units): الليرة السورية بلا كسور،
 *    والدولار بالسنت. ممنوع أي `Math.round(x * 100) / 100` هنا: تلك تدخل أخطاء
 *    الفاصلة العائمة في أرقام مالية، والمبالغ أصلاً ليست بكسور عشرية.
 *  - الحساب المرجعي (hand-computed) يُبنى في الاختبار نفسه بـBigInt مستقلّاً عن
 *    كود المحرّك، حتى يكون دليلاً لا مجرد إعادة للمنطق نفسه.
 *  - تواريخ الحركات في منتصف النهار وبأشهر شباط..تشرين الأول: سنة الحركة المحلية
 *    تساوي سنة UTC في كل المناطق الزمنية، فلا يتغيّر التوقّع حسب توقيت الجهاز.
 */

jest.setTimeout(120000);

const SUITE_START = Date.now();

/** عدد السنوات وعدد الحركات في السنة — 10 × 10,000 = 100,000 */
const YEARS = 10;
const START_YEAR = 2017;
const PER_YEAR = 10000;
const TOTAL_TXS = YEARS * PER_YEAR;

/** سعر صرف الدولار مقابل الليرة (لقطة مجمّدة داخل الحركة): 15000 ليرة للدولار */
const USD_BUY = 15000;
/** كم ليرة لكل سنت واحد — عدد صحيح مقصود (15000 / 100) */
const SYP_PER_USD_CENT = USD_BUY / 100;

/** سقف المبلغ بأصغر وحدة — مطابق لـMAX_AMOUNT_MINOR في storage.ts */
const MAX_AMOUNT_MINOR = 1_000_000_000_000_000;

/** مُولِّد شبه عشوائي حتمي (32-bit) — بذرة ثابتة = بيانات ثابتة */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** حسابات المستخدم: 5 نشطة (4 ليرة + 1 دولار) — بلا مؤرشفة هنا */
const ACCOUNTS: Account[] = [
  { id: 'acc-cash', name: 'نقداً', kind: 'cash', currency: 'SYP', opening: 0 },
  { id: 'acc-bank', name: 'مصرف', kind: 'bank', currency: 'SYP', opening: 1_250_000 },
  { id: 'acc-wallet', name: 'محفظة', kind: 'wallet', currency: 'SYP', opening: 75_000 },
  { id: 'acc-usd', name: 'دولار', kind: 'cash', currency: 'USD', opening: 25_000 },
  { id: 'acc-shop', name: 'المحل', kind: 'bank', currency: 'SYP', opening: 3_000_000 },
];

/** فهارس الحسابات الليرية في ACCOUNTS — التحويلات بينها فقط (عملة واحدة) */
const SYP_INDEXES = [0, 1, 2, 4];

/** 13 تصنيفاً: 9 مصاريف + 4 مداخيل (نفس تصنيفات التطبيق الافتراضية) */
const CATEGORIES: Category[] = [
  { id: 'cat-food', name: 'طعام', kind: 'expense', color: '#F97316', emoji: '🍽️' },
  { id: 'cat-transport', name: 'مواصلات', kind: 'expense', color: '#0EA5E9', emoji: '🚕' },
  { id: 'cat-bills', name: 'فواتير', kind: 'expense', color: '#8B5CF6', emoji: '🧾' },
  { id: 'cat-home', name: 'منزل', kind: 'expense', color: '#14B8A6', emoji: '🏠' },
  { id: 'cat-health', name: 'صحة', kind: 'expense', color: '#EF4444', emoji: '🩺' },
  { id: 'cat-study', name: 'تعليم', kind: 'expense', color: '#6366F1', emoji: '📚' },
  { id: 'cat-shopping', name: 'تسوق', kind: 'expense', color: '#EC4899', emoji: '🛍️' },
  { id: 'cat-fun', name: 'ترفيه', kind: 'expense', color: '#F59E0B', emoji: '🎬' },
  { id: 'cat-other', name: 'أخرى', kind: 'expense', color: '#64748B', emoji: '📦' },
  { id: 'cat-salary', name: 'راتب', kind: 'income', color: '#16A34A', emoji: '💼' },
  { id: 'cat-freelance', name: 'عمل حر', kind: 'income', color: '#10B981', emoji: '🛠️' },
  { id: 'cat-gift', name: 'هدية', kind: 'income', color: '#22C55E', emoji: '🎁' },
  { id: 'cat-other-in', name: 'أخرى', kind: 'income', color: '#0D9488', emoji: '➕' },
];

const EXPENSE_CATEGORY_IDS = CATEGORIES.filter((c) => c.kind === 'expense').map((c) => c.id);
const INCOME_CATEGORY_IDS = CATEGORIES.filter((c) => c.kind === 'income').map((c) => c.id);

/** قاعدة بيانات كاملة بأسعار صرف مضبوطة (فرع USD احتياطي إن غابت اللقطة) */
function buildDB(txs: Tx[]): DB {
  return {
    version: 2,
    accounts: ACCOUNTS,
    txs,
    debts: [],
    goals: [],
    budgets: [],
    recurring: [],
    rateHistory: [],
    categories: CATEGORIES,
    settings: {
      theme: 'dark',
      baseCurrency: 'SYP',
      preferredMarket: 'parallel',
      rates: {
        SYP: {
          parallel: { buy: 1, sell: 1, manual: true },
          official: { buy: 1, sell: 1, manual: true },
        },
        USD: {
          parallel: { buy: USD_BUY, sell: USD_BUY + 300, manual: true },
          official: { buy: 13000, sell: 13200, manual: true },
        },
      },
    },
  };
}

/** صفر بادئ لرقمين — لبناء تاريخ ISO نصياً بلا كائن Date لكل حركة (توليد أسرع) */
function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** يبني 100,000 حركة حتمياً: مختلطة دخل/مصروف + ~5% تحويلات */
function generateTxs(seed = 0x5eed1234): Tx[] {
  const rand = mulberry32(seed);
  const txs: Tx[] = [];
  for (let i = 0; i < TOTAL_TXS; i += 1) {
    const year = START_YEAR + Math.floor(i / PER_YEAR);
    // شباط..تشرين الأول (فهرس 1..9) ومنتصف نهار UTC: سنة الحركة المحلية = سنة UTC
    const month = 1 + Math.floor(rand() * 9);
    const day = 1 + Math.floor(rand() * 10);
    const hour = 9 + Math.floor(rand() * 9);
    // تاريخ ISO 8601 مباشرة (بلا Date.toISOString لكل حركة): نفس القيمة بجزء يسير من الزمن
    const date = `${year}-${pad2(month + 1)}-${pad2(day)}T${pad2(hour)}:00:00.000Z`;
    const id = `tx-${i}`;
    const roll = rand();

    if (roll < 0.05) {
      // تحويل بين حسابين ليريين — مستلم أقل من المُحوَّل (فرق/أجرة صغيرة)
      const fromIndex = SYP_INDEXES[Math.floor(rand() * SYP_INDEXES.length)];
      let toIndex = SYP_INDEXES[Math.floor(rand() * SYP_INDEXES.length)];
      if (toIndex === fromIndex) {
        toIndex = SYP_INDEXES[(SYP_INDEXES.indexOf(fromIndex) + 1) % SYP_INDEXES.length];
      }
      const amount = 1 + Math.floor(rand() * 500_000);
      const fee = 1 + Math.floor(rand() * 2_000);
      txs.push({
        id,
        kind: 'transfer',
        amount,
        currency: 'SYP',
        accountId: ACCOUNTS[fromIndex].id,
        toAccountId: ACCOUNTS[toIndex].id,
        toAmount: Math.max(1, amount - fee),
        date,
      });
      continue;
    }

    const kind: 'income' | 'expense' = roll < 0.53 ? 'income' : 'expense';
    const categoryId =
      kind === 'income'
        ? INCOME_CATEGORY_IDS[Math.floor(rand() * INCOME_CATEGORY_IDS.length)]
        : EXPENSE_CATEGORY_IDS[Math.floor(rand() * EXPENSE_CATEGORY_IDS.length)];

    // ~10% من الحركات بالدولار على حساب الدولار، مع لقطة سعر مجمّدة (سلوك التطبيق)
    if (rand() < 0.1) {
      const amount = 1 + Math.floor(rand() * 120_000); // سنتات: 1..1200 دولار
      txs.push({
        id,
        kind,
        amount,
        currency: 'USD',
        accountId: 'acc-usd',
        categoryId,
        date,
        appliedRate: { buy: USD_BUY, sell: USD_BUY + 300, market: 'parallel', at: date },
      });
      continue;
    }

    const accountIndex = SYP_INDEXES[Math.floor(rand() * SYP_INDEXES.length)];
    txs.push({
      id,
      kind,
      amount: 1 + Math.floor(rand() * 900_000), // 1..9000 ليرة (أصغر وحدة)
      currency: 'SYP',
      accountId: ACCOUNTS[accountIndex].id,
      categoryId,
      date,
    });
  }
  return txs;
}

/**
 * القيمة بالليرة (أصغر وحدة) محسوبة هنا بالكامل ومستقلّةً عن كود المحرّك:
 * ليرة ← المبلغ نفسه، دولار ← السنتات × 150 ليرة (سعر اللقطة 15000 ÷ 100).
 */
function sypOfReference(tx: Tx): bigint {
  if (tx.currency === 'SYP') return BigInt(tx.amount);
  return BigInt(tx.amount) * BigInt(SYP_PER_USD_CENT);
}

function yearOfReference(tx: Tx): number {
  return Number(tx.date.slice(0, 4));
}

// بناء البيانات مرة واحدة للاختبار كله (مع قياس زمن التوليد)
let built!: { db: DB; txs: Tx[] };
let buildMs = 0;

beforeAll(() => {
  const start = Date.now();
  const txs = generateTxs();
  built = { db: buildDB(txs), txs };
  buildMs = Date.now() - start;
  console.log(`[stress] generated ${txs.length} txs / ${YEARS} years in ${buildMs}ms`);
});

describe('stress: 100k transactions across 10 years', () => {
  it('generates the expected shape (100k txs, 10 years, 5 accounts, 13 categories, ~5% transfers)', () => {
    const { db, txs } = built;
    expect(txs).toHaveLength(TOTAL_TXS);
    expect(db.accounts).toHaveLength(5);
    expect(db.categories).toHaveLength(13);
    const yearBuckets = new Set(txs.map(yearOfReference));
    expect(yearBuckets.size).toBe(YEARS);
    const transfers = txs.filter((tx) => tx.kind === 'transfer').length;
    expect(transfers / txs.length).toBeGreaterThan(0.03);
    expect(transfers / txs.length).toBeLessThan(0.07);
    // كل المبالغ أعداد صحيحة بوحدات الأصغر — لا كسور عشرية
    expect(txs.every((tx) => Number.isInteger(tx.amount))).toBe(true);
    expect(buildMs).toBeLessThan(20000);
  });

  it('yearSummaries returns 10 years, newest first, with exact integer sums', () => {
    const { db, txs } = built;

    const start = Date.now();
    const summaries = yearSummaries(db);
    const ms = Date.now() - start;

    // الأحدث أولاً: 2026 … 2017
    const expectedYears = Array.from({ length: YEARS }, (_, i) => START_YEAR + YEARS - 1 - i);
    expect(summaries.map((s) => s.year)).toEqual(expectedYears);
    expect(summaries).toHaveLength(YEARS);

    // الحساب المرجعي المستقل: BigInt من الحركات الخام
    const expected = new Map<number, { income: bigint; expense: bigint; count: number }>();
    for (const tx of txs) {
      const year = yearOfReference(tx);
      let row = expected.get(year);
      if (!row) {
        row = { income: 0n, expense: 0n, count: 0 };
        expected.set(year, row);
      }
      row.count += 1;
      if (tx.kind === 'income') row.income += sypOfReference(tx);
      else if (tx.kind === 'expense') row.expense += sypOfReference(tx);
    }

    let totalIncome = 0n;
    let totalExpense = 0n;
    for (const summary of summaries) {
      const reference = expected.get(summary.year);
      expect(reference).toBeDefined();
      if (summary.incomeSypMinor === null || summary.expenseSypMinor === null || summary.missingCurrencies?.length) {
        throw new Error(`Expected fully priced annual totals for ${summary.year}`);
      }
      expect(BigInt(summary.incomeSypMinor)).toBe(reference!.income);
      expect(BigInt(summary.expenseSypMinor)).toBe(reference!.expense);
      expect(summary.netSypMinor).toBe(summary.incomeSypMinor - summary.expenseSypMinor);
      expect(summary.txCount).toBe(reference!.count);
      expect(summary.txCount).toBe(PER_YEAR);
      // أعداد صحيحة فقط — لا أثر لأخطاء الفاصلة العائمة
      expect(Number.isInteger(summary.incomeSypMinor)).toBe(true);
      expect(Number.isInteger(summary.expenseSypMinor)).toBe(true);
      totalIncome += BigInt(summary.incomeSypMinor);
      totalExpense += BigInt(summary.expenseSypMinor);
    }

    // إجمالي العشر سنوات = جمع الحركات الخام، وإجمالي العدد 100,000
    const referenceTotal = [...expected.values()].reduce(
      (acc, row) => ({ income: acc.income + row.income, expense: acc.expense + row.expense }),
      { income: 0n, expense: 0n }
    );
    expect(totalIncome).toBe(referenceTotal.income);
    expect(totalExpense).toBe(referenceTotal.expense);
    expect(summaries.reduce((sum, s) => sum + s.txCount, 0)).toBe(TOTAL_TXS);

    // حدّ السنوات: الافتراضي 10، و3 يعطي الأحدث ثلاثاً فقط
    expect(yearSummaries(db, 3).map((s) => s.year)).toEqual([2026, 2025, 2024]);
    expect(yearSummaries(db, 0)).toEqual([]);

    console.log(`[stress] yearSummaries over ${txs.length} txs: ${ms}ms`);
    expect(ms).toBeLessThan(5000);
  });

  it('topCategoriesForYear is correct and fast (2024, top 5)', () => {
    const { db, txs } = built;
    const year = 2024;

    const start = Date.now();
    const top = topCategoriesForYear(db, year, 5);
    const ms = Date.now() - start;

    // الحساب المرجعي: مجموع مصاريف 2024 لكل تصنيف، بالليرة
    const expected = new Map<string, bigint>();
    for (const tx of txs) {
      if (tx.kind !== 'expense' || yearOfReference(tx) !== year) continue;
      const id = tx.categoryId ?? 'cat-other';
      expected.set(id, (expected.get(id) ?? 0n) + sypOfReference(tx));
    }
    const ranked = [...expected.entries()]
      .sort((a, b) => (a[1] > b[1] ? -1 : a[1] < b[1] ? 1 : a[0] < b[0] ? -1 : 1))
      .slice(0, 5);

    expect(top).toHaveLength(5);
    expect(top.map((row) => row.id)).toEqual(ranked.map(([id]) => id));
    for (let i = 0; i < top.length; i += 1) {
      expect(BigInt(top[i].totalSypMinor)).toBe(ranked[i][1]);
      const category = CATEGORIES.find((c) => c.id === top[i].id);
      expect(top[i].name).toBe(category?.name);
      expect(top[i].color).toBe(category?.color);
    }
    // تنازلي فعلاً (ترتيب صحيح لا مجرد مجموعة)
    for (let i = 1; i < top.length; i += 1) {
      expect(top[i - 1].totalSypMinor).toBeGreaterThanOrEqual(top[i].totalSypMinor);
    }
    // السنة بلا حركات ونوع السنة غير الصحيح
    expect(topCategoriesForYear(db, 1990)).toEqual([]);
    expect(topCategoriesForYear(db, Number.NaN)).toEqual([]);

    console.log(`[stress] topCategoriesForYear(${year}) over ${txs.length} txs: ${ms}ms`);
    expect(ms).toBeLessThan(5000);
  });

  it('paginateTxs covers every one of the 100k items exactly once in 50-item batches', () => {
    const { txs } = built;
    const collected: string[] = [];
    let offset = 0;
    let pages = 0;
    let pageMs = 0;

    for (;;) {
      const pageStart = Date.now();
      const page = paginateTxs(txs, offset, 50);
      pageMs += Date.now() - pageStart;

      if (pages === 0) expect(page.total).toBe(TOTAL_TXS);
      if (page.items.length === 0) {
        expect(page.hasMore).toBe(false);
        break;
      }
      expect(page.items.length).toBeLessThanOrEqual(50);
      for (const tx of page.items) collected.push(tx.id);
      pages += 1;
      offset = page.nextOffset;
      if (!page.hasMore) break;
    }

    /**
     * التحقق نفسه خارج حلقة القياس: مقارنة 100 معرّف بـ`expect` لكل عنصر تجعل
     * زمن «الترقيم» يبدو ثوانيَ وهو في الحقيقة زمن أداة الاختبار لا زمن المحرّك.
     */
    expect(pages).toBe(TOTAL_TXS / 50); // 2000 صفحة
    expect(collected).toHaveLength(TOTAL_TXS); // لا نقص ولا زيادة
    expect(new Set(collected).size).toBe(TOTAL_TXS); // لا تكرار
    expect(collected).toEqual(txs.map((tx) => tx.id)); // نفس الترتيب بلا إسقاط
    expect(offset).toBe(TOTAL_TXS);

    // حدود الصفحات: ما بعد النهاية، الأوفست السالب، والحد الأدنى للحدّ
    const past = paginateTxs(txs, TOTAL_TXS + 500, 50);
    expect(past).toMatchObject({ items: [], total: TOTAL_TXS, nextOffset: TOTAL_TXS, hasMore: false });

    const negative = paginateTxs(txs, -10, 50);
    expect(negative.items[0].id).toBe('tx-0');
    expect(negative.nextOffset).toBe(50);

    const zeroLimit = paginateTxs(txs, 0, 0);
    expect(zeroLimit.items).toHaveLength(1); // الحدّ الأدنى 1 — لا حلقة لا نهائية

    const defaultLimit = paginateTxs(txs, 0);
    expect(defaultLimit.items).toHaveLength(50); // الافتراضي 50

    const empty = paginateTxs([], 0);
    expect(empty).toMatchObject({ items: [], total: 0, nextOffset: 0, hasMore: false });

    console.log(
      `[stress] paginateTxs: ${pages} pages over ${TOTAL_TXS} items — engine ${pageMs}ms`
    );
    expect(pageMs).toBeLessThan(3000);
  });

  it('runIntegrityCheck returns ok on the generated DB (and flags a corrupted balance)', () => {
    const { db, txs } = built;

    const start = Date.now();
    const report = runIntegrityCheck(db);
    const ms = Date.now() - start;

    expect(report.issues).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.accountsChecked).toBe(5);
    expect(report.txCount).toBe(TOTAL_TXS);

    // الفحص قراءة فقط: لا تعديل ولا حذف في البيانات الممرَّرة
    expect(db.txs).toHaveLength(TOTAL_TXS);
    expect(db.txs).toBe(txs);
    expect(db.accounts.map((a) => a.opening)).toEqual(ACCOUNTS.map((a) => a.opening));

    // تلف مقصود: حركة بمبلغ كسري (لا أصغر وحدة) — الرصيد المعروض سينحرف
    const corruptedTx: Tx = {
      id: 'tx-corrupt',
      kind: 'expense',
      amount: 1234.5,
      currency: 'SYP',
      accountId: 'acc-cash',
      categoryId: 'cat-food',
      date: '2024-05-05T10:00:00.000Z',
    };
    const corrupted: DB = { ...db, txs: [...db.txs, corruptedTx] };
    const bad = runIntegrityCheck(corrupted);
    expect(bad.ok).toBe(false);
    expect(bad.txCount).toBe(TOTAL_TXS + 1);
    const issueText = bad.issues.join('\n');
    expect(issueText).toContain('tx.tx-corrupt.amount: not a valid integer minor amount');
    expect(issueText).toMatch(/account\.acc-cash\.balance: mismatch/);

    console.log(`[stress] runIntegrityCheck over ${TOTAL_TXS} txs: ${ms}ms`);
    expect(ms).toBeLessThan(5000);
  });

  it('runIntegrityCheck flags every broken invariant without mutating data', () => {
    const { db } = built;
    const date = '2024-03-03T10:00:00.000Z';
    const tampered: DB = {
      ...db,
      txs: [
        { id: 'tx-orphan', kind: 'expense', amount: 500, currency: 'SYP', accountId: 'acc-missing', date },
        { id: 'tx-negative', kind: 'expense', amount: -500, currency: 'SYP', accountId: 'acc-cash', date },
        {
          id: 'tx-over-cap',
          kind: 'income',
          amount: MAX_AMOUNT_MINOR + 1,
          currency: 'SYP',
          accountId: 'acc-cash',
          date,
        },
        {
          id: 'tx-self-transfer',
          kind: 'transfer',
          amount: 1000,
          currency: 'SYP',
          accountId: 'acc-cash',
          toAccountId: 'acc-cash',
          toAmount: 1000,
          date,
        },
        {
          id: 'tx-no-target',
          kind: 'transfer',
          amount: 1000,
          currency: 'SYP',
          accountId: 'acc-cash',
          toAccountId: 'acc-ghost',
          toAmount: 900,
          date,
        },
        { id: 'tx-duplicate', kind: 'expense', amount: 100, currency: 'SYP', accountId: 'acc-cash', date },
        { id: 'tx-duplicate', kind: 'expense', amount: 200, currency: 'SYP', accountId: 'acc-cash', date },
      ],
    };

    const report = runIntegrityCheck(tampered);
    const issueText = report.issues.join('\n');
    expect(report.ok).toBe(false);
    expect(issueText).toContain('tx.tx-orphan.accountId: unknown account "acc-missing"');
    expect(issueText).toContain('tx.tx-negative.amount: not a valid integer minor amount (-500)');
    expect(issueText).toContain('tx.tx-over-cap.amount: not a valid integer minor amount');
    expect(issueText).toContain('tx.tx-self-transfer: transfer to the same account');
    expect(issueText).toContain('tx.tx-no-target.toAccountId: unknown account "acc-ghost"');
    expect(issueText).toContain('tx.tx-duplicate: duplicate transaction id');

    // التقرير محدود الطول: قاعدة تالفة تماماً لا تُفجّر الذاكرة
    const hopeless: DB = { ...db, accounts: [], txs: Array.from({ length: 5000 }, (_, i) => ({
      id: `tx-bad-${i}`,
      kind: 'expense' as const,
      amount: 10.5,
      currency: 'SYP' as const,
      accountId: 'nowhere',
      date,
    })) };
    const capped = runIntegrityCheck(hopeless);
    expect(capped.ok).toBe(false);
    expect(capped.issues.length).toBeLessThanOrEqual(200);
    expect(capped.accountsChecked).toBe(0);
  });

  it('accountBalance for all accounts stays well under 5s and matches an independent simulation', () => {
    const { db, txs } = built;

    const start = Date.now();
    const balances = db.accounts.map((account) => accountBalance(db, account.id));
    const ms = Date.now() - start;

    // محاكاة مرجعية مستقلة بـBigInt — نفس قواعد الأرصدة تماماً
    const expected = new Map<string, bigint>();
    for (const account of db.accounts) {
      expected.set(account.id, BigInt(Number.isInteger(account.opening) ? account.opening : 0));
    }
    for (const tx of txs) {
      if (tx.kind === 'income') {
        expected.set(tx.accountId, (expected.get(tx.accountId) ?? 0n) + BigInt(tx.amount));
      } else if (tx.kind === 'expense') {
        expected.set(tx.accountId, (expected.get(tx.accountId) ?? 0n) - BigInt(tx.amount));
      } else if (tx.kind === 'transfer') {
        expected.set(tx.accountId, (expected.get(tx.accountId) ?? 0n) - BigInt(tx.amount));
        if (tx.toAccountId) {
          expected.set(tx.toAccountId, (expected.get(tx.toAccountId) ?? 0n) + BigInt(tx.toAmount ?? 0));
        }
      }
    }

    expect(balances).toHaveLength(5);
    for (let i = 0; i < db.accounts.length; i += 1) {
      expect(balances[i]).toBe(Number(expected.get(db.accounts[i].id)));
      expect(Number.isInteger(balances[i])).toBe(true);
    }

    console.log(
      `[stress] accountBalance for 5 accounts over ${txs.length} txs: ${ms}ms`
    );
    // ميزانية واسعة جداً (5 ثوان) — الفعلي عادة عشرات الميلي ثانية
    expect(ms).toBeLessThan(5000);
  });

  it('keeps the whole suite under ~30s', () => {
    const elapsed = Date.now() - SUITE_START;
    console.log(`[stress] total suite time (incl. generation): ${elapsed}ms`);
    expect(elapsed).toBeLessThan(30000);
  });
});
