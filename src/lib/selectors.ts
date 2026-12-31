import { linkedCategory } from './transfer-group';
import type { Account, Budget, Category, Currency, DB, Settings, Tx, TxSplit } from './types';
import { addMinor, convertBigMinor, CURRENCY_ORDER, rateQuote, safeMinor } from './money';
import { withWholePercentages } from './whole-percentages';

/**
 * قيمة الحركة بالليرة (أصغر وحدة) مع احترام اللقطة المجمّدة.
 * إن وُجدت appliedRate استُعملت قيمتها التاريخية؛ وإلا السعر الحالي من الإعدادات.
 * هذا ما يمنع تغيّر أرقام التقارير القديمة بأثر رجعي بعد تحديث أسعار الصرف.
 */
export function txSypMinor(tx: Tx, settings: Settings): number {
  return pricedTxSypMinor(tx, settings) ?? 0;
}

function pricedTxSypMinor(tx: Tx, settings: Settings): number | null {
  const buy = tx.appliedRate?.buy;
  const pricing = buy !== undefined && Number.isFinite(buy) && buy > 0 ? { sourceBuy: buy, targetBuy: 1 } : settings;
  const amount = BigInt(safeMinor(tx.amount));
  if (amount === 0n) return 0;
  const converted = convertBigMinor(amount, tx.currency, 'SYP', pricing);
  return converted === null ? null : safeMinor(Number(converted));
}

/* ==================== تقسيم الحركة (splits) — حساب دقيق بـBigInt ==================== */

/**
 * كل المبالغ في التطبيق «أصغر وحدة» أعداد صحيحة (بلا كسور عائمة)، لذا تُجمع هنا
 * بـBigInt لا بـNumber: جمع أعداد صحيحة كبيرة بكسور عائمة قد ينتج 0.30000000000000004
 * أو يفقد دقة فوق 2^53، فيبدو التقسيم «مطابقاً» وهو ليس كذلك.
 * القيمة العائدة number للعرض فقط؛ أي قيمة خارج النطاق الآمن تُشبع على الحد الآمن
 * بدل أن تُقرَّب بصمت.
 */
const MAX_SAFE_MINOR = Number.MAX_SAFE_INTEGER;

/** مبلغ بأصغر وحدة → BigInt (تدوير آمن؛ أي قيمة غير رقمية تُحتسب صفراً فلا ترمي أبداً) */
function toMinorBigInt(value: unknown): bigint {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0n;
  return BigInt(Math.round(value));
}

/** BigInt → number مع تشبيع على النطاق الآمن (لا NaN ولا كسور) */
function bigToSafeNumber(value: bigint): number {
  if (value > BigInt(MAX_SAFE_MINOR)) return MAX_SAFE_MINOR;
  if (value < BigInt(-MAX_SAFE_MINOR)) return -MAX_SAFE_MINOR;
  return Number(value);
}

function splitsSumBigInt(splits?: TxSplit[] | null): bigint {
  if (!Array.isArray(splits)) return 0n;
  let sum = 0n;
  for (const split of splits) sum += toMinorBigInt(split?.amount);
  return sum;
}

/**
 * مجموع أجزاء التقسيم بأصغر وحدة بعملة الحركة الأم.
 * مجموع رياضي خام: قد يكون سالباً أو صفراً أو أكبر من مبلغ الحركة — الفحص
 * (`splitsBalanced`) هو من يقرر الصلاحية، وواجهة الحفظ تمنع الحفظ عند عدم التطابق.
 */
export function splitsTotal(splits?: TxSplit[] | null): number {
  return bigToSafeNumber(splitsSumBigInt(splits));
}

/** المتبقي للتوزيع = مبلغ الحركة − مجموع الأجزاء (سالب = توزيع زائد) */
export function splitRemaining(total: number, splits?: TxSplit[] | null): number {
  return bigToSafeNumber(toMinorBigInt(total) - splitsSumBigInt(splits));
}

/**
 * شرط صلاحية التقسيم للحفظ: جزء واحد على الأقل، كل جزء موجب، والمجموع مطابق للمبلغ تماماً.
 * المقارنة بـBigInt فلا تُقبل «مطابقة» ناتجة عن تقريب عائم.
 */
export function splitsBalanced(total: number, splits?: TxSplit[] | null): boolean {
  if (!Array.isArray(splits) || splits.length === 0) return false;
  const totalBig = toMinorBigInt(total);
  if (totalBig <= 0n) return false;
  let sum = 0n;
  for (const split of splits) {
    const part = toMinorBigInt(split?.amount);
    if (part <= 0n) return false;
    sum += part;
  }
  return sum === totalBig;
}

/** معرّف التصنيف البديل للحركات بلا تصنيف — مطابق لسلوك `categoryBreakdown` */
const UNCATEGORIZED_ID = 'cat-other';

/** جزء صالح للاحتساب: تصنيف غير فارغ ومبلغ موجب */
function splitIsUsable(split: TxSplit | undefined | null): split is TxSplit {
  if (!split || typeof split !== 'object') return false;
  if (typeof split.categoryId !== 'string' || split.categoryId.length === 0) return false;
  return toMinorBigInt(split.amount) > 0n;
}

export interface TxCategoryShare {
  categoryId: string;
  /** بالليرة (العملة الأساس) بأصغر وحدة */
  sypMinor: number;
}

/** Convert once, then allocate by largest remainder with stable input-order ties. */
export function txCategoryShares(tx: Tx, settings: Settings): TxCategoryShare[] {
  const splits = Array.isArray(tx.splits) ? tx.splits.filter(splitIsUsable) : [];
  if (splits.length === 0) {
    return [{ categoryId: tx.categoryId || UNCATEGORIZED_ID, sypMinor: txSypMinor(tx, settings) }];
  }
  const converted = txSypMinor(tx, settings);
  const total = BigInt(Math.abs(converted));
  const weights = splits.map((split) => toMinorBigInt(split.amount));
  const sum = weights.reduce((a, b) => a + b, 0n);
  let remaining = total;
  const shares = splits.map(({ categoryId }, index) => {
    const product = total * weights[index];
    const units = product / sum;
    remaining -= units;
    return { categoryId, sypMinor: Number(units), index, remainder: product % sum };
  });
  const ranked = [...shares].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1
  );
  for (let i = 0; i < Number(remaining); i++) ranked[i].sypMinor++;
  return shares.map(({ categoryId, sypMinor }) => ({
    categoryId, sypMinor: converted < 0 && sypMinor ? -sypMinor : sypMinor,
  }));
}

/** شهر اليوم بصيغة YYYY-MM (توقيت محلي) */
export function todayMonthKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** أرشفة/استرجاع حساب (بدون حذف سجلاته) */
export function setAccountArchived(db: DB, id: string, archived: boolean): DB {
  return { ...db, accounts: db.accounts.map((a) => (a.id === id ? { ...a, archived } : a)) };
}

/** أرشفة/استرجاع دين منتهٍ */
export function setDebtArchived(db: DB, id: string, archived: boolean): DB {
  return { ...db, debts: db.debts.map((d) => (d.id === id ? { ...d, archived } : d)) };
}

export interface MonthPoint {
  month: string;
  incomeMinor: number;
  expenseMinor: number;
}

/** دخل ومصروف آخر n شهر محوّلاً إلى الليرة السورية */
export function monthlySeries(db: DB, n = 6, now = new Date()): MonthPoint[] {
  const months: string[] = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const map = new Map(months.map((m) => [m, { month: m, incomeMinor: 0, expenseMinor: 0 }]));
  for (const tx of db.txs) {
    const key = tx.date.slice(0, 7);
    const point = map.get(key);
    if (!point) continue;
    if (tx.kind === 'income') point.incomeMinor = addMinor(point.incomeMinor, txSypMinor(tx, db.settings));
    else if (tx.kind === 'expense') point.expenseMinor = addMinor(point.expenseMinor, txSypMinor(tx, db.settings));
  }
  return months.map((m) => map.get(m)!);
}


/**
 * مصروف تصنيف واحد خلال شهر YYYY-MM بالليرة (أصغر وحدة) — واعٍ للتقسيم:
 * يُحتسب نصيب التصنيف من كل حركة (جزء من splits أو المبلغ كله عند غيابها)،
 * فلا تُحتسب الحركة المقسومة كاملةً لتصنيفها الأول ولا تتكرر في تصنيفين.
 */
export function categorySpendInMonth(db: DB, categoryId: string, month: string): number {
  let total = 0;
  for (const tx of db.txs) {
    if (tx.kind !== 'expense' || monthKey(tx.date) !== month) continue;
    for (const share of txCategoryShares(tx, db.settings)) {
      if (share.categoryId === categoryId) total = addMinor(total, share.sypMinor);
    }
  }
  return total;
}

export interface BudgetRow {
  budget: Budget;
  spentMinor: number;
  /** 0..1، قد يتجاوز 1 عند التجاوز */
  ratio: number;
  remainingMinor: number;
  overMinor: number;
  level: 'safe' | 'warn' | 'over';
}

/** صفوف الموازنات لشهر ما — spent يُجمَّع للعملة الأساس (ليرة) حسب سعر السوق المختار */
export function budgetRows(db: DB, month = todayMonthKey()): BudgetRow[] {
  const rows: BudgetRow[] = [];
  const budgets = db.budgets.filter(budget => budget.month === month);
  if (!budgets.length) return rows;
  const spent = new Map(budgets.map(budget => [budget.categoryId, 0]));
  for (const tx of db.txs) {
    if (tx.kind !== 'expense' || monthKey(tx.date) !== month) continue;
    for (const share of txCategoryShares(tx, db.settings)) {
      const current = spent.get(share.categoryId);
      if (current !== undefined) spent.set(share.categoryId, addMinor(current, share.sypMinor));
    }
  }
  for (const budget of budgets) {
    const spentMinor = spent.get(budget.categoryId)!;
    const ratio = budget.capMinor > 0 ? spentMinor / budget.capMinor : spentMinor > 0 ? 1 : 0;
    const remainingMinor = Math.max(0, budget.capMinor - spentMinor);
    const overMinor = Math.max(0, spentMinor - budget.capMinor);
    const level = ratio >= 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'safe';
    rows.push({ budget, spentMinor, ratio, remainingMinor, overMinor, level });
  }
  return rows;
}

export function accountById(db: DB, id?: string): Account | undefined {
  return db.accounts.find((a) => a.id === id);
}

export function accountName(db: DB, id?: string): string {
  return accountById(db, id)?.name ?? '—';
}

export function categoryById(db: DB, id?: string): Category | undefined {
  return linkedCategory(id) ?? db.categories.find((c) => c.id === id);
}

/** One ordered pass, including both legs of transfers. Keep counts independent of balance effects. */
export function accountSummaries(accounts: readonly Pick<Account, 'id' | 'opening'>[], txs: readonly Tx[]) {
  const summaries = new Map<string, { balance: number; count: number }>();
  for (const a of accounts) {
    if (!summaries.has(a.id)) summaries.set(a.id, { balance: safeMinor(a.opening), count: 0 });
  }
  for (const tx of txs) {
    const source = summaries.get(tx.accountId);
    const target = tx.toAccountId === undefined ? undefined : summaries.get(tx.toAccountId);
    if (source) source.count++;
    if (target && target !== source) target.count++;
    if (tx.affectsBalance === false) continue;
    if (source && tx.kind === 'income') source.balance = addMinor(source.balance, tx.amount);
    if (source && (tx.kind === 'expense' || tx.kind === 'transfer')) {
      source.balance = addMinor(source.balance, -tx.amount);
    }
    if (target && tx.kind === 'transfer') target.balance = addMinor(target.balance, tx.toAmount ?? 0);
  }
  return summaries;
}

/** Aggregate active balances in native minor units, without reading movements again. */
export function accountBalancesByCurrency(accounts: readonly Account[], summaries: ReturnType<typeof accountSummaries>) {
  const buckets = new Map<Currency, bigint>();
  for (const { id, currency, archived } of accounts) {
    if (archived) continue;
    const balance = summaries.get(id)?.balance;
    if (balance !== undefined) buckets.set(currency, (buckets.get(currency) ?? 0n) + BigInt(balance));
  }
  return buckets;
}

type BalanceDB = Pick<DB, 'accounts' | 'txs' | 'settings'>;

interface PricingStatus {
  missingCurrencies: Currency[];
  isPartialTotal: boolean;
}

export interface WealthRow {
  code: Currency;
  nativeMinor: number;
  sypMinor: number | null;
  sharePct: number | null;
}

export interface WealthSummary extends PricingStatus {
  primaryMinor: number | null;
  secondaryMinor: number | null;
  primaryCurrency: Currency;
  secondaryCurrency: Currency;
  /** Compatibility alias for the original home-card selector. */
  unpriced: Currency[];
  rows: WealthRow[];
}

export function balancePair(settings: Settings): [Currency, Currency] {
  const primary = CURRENCY_ORDER.find(c => c === (settings.balancePrimary ?? settings.baseCurrency)) ?? 'SYP';
  const secondary = CURRENCY_ORDER.find(c => c === settings.balanceSecondary && c !== primary);
  return [primary, secondary ?? (primary === 'USD' ? 'SYP' : 'USD')];
}

/** Round each native currency bucket directly to the requested currency, then sum in BigInt. */
function valueBalanceBuckets(buckets: ReadonlyMap<Currency, bigint>, currency: Currency, settings: Settings) {
  let total = 0n;
  let hasPricedBalance = false;
  const missing = new Set<Currency>();
  const rows = Array.from(buckets, ([code, nativeMinor]) => {
    const converted = nativeMinor === 0n ? 0n : convertBigMinor(nativeMinor, code, currency, settings);
    if (converted === null) missing.add(code);
    else {
      total += converted;
      if (nativeMinor !== 0n) hasPricedBalance = true;
    }
    return { code, nativeMinor, converted };
  });
  const missingCurrencies = CURRENCY_ORDER.filter(code => missing.has(code));
  return { total: missing.size > 0 && !hasPricedBalance ? null : total, missingCurrencies, rows };
}

function checkedTotal(total: bigint | null): number | null {
  return total === null ? null : safeMinor(Number(total));
}

/** Current-space balance used by both the home and accounts headers. */
export function summarizeWealth(db: BalanceDB,
  summaries = accountSummaries(db.accounts.filter(account => !account.archived), db.txs)): WealthSummary {
  const { settings } = db;
  const buckets = accountBalancesByCurrency(db.accounts, summaries);
  const { total, missingCurrencies, rows } = valueBalanceBuckets(buckets, 'SYP', settings);
  const [primaryCurrency, secondaryCurrency] = balancePair(settings);
  const amountIn = (currency: Currency): number | null => {
    if (currency === 'SYP') return checkedTotal(total);
    if (rateQuote(settings, currency).buy <= 0) return null;
    return checkedTotal(valueBalanceBuckets(buckets, currency, settings).total);
  };
  const absoluteTotal = Math.abs(Number(total ?? 0n));
  return {
    primaryCurrency, secondaryCurrency,
    primaryMinor: amountIn(primaryCurrency),
    secondaryMinor: amountIn(secondaryCurrency),
    missingCurrencies, isPartialTotal: missingCurrencies.length > 0, unpriced: missingCurrencies,
    rows: rows.map(({ code, nativeMinor, converted: syp }) => ({
      code, nativeMinor: safeMinor(Number(nativeMinor)),
      sypMinor: syp === null ? null : safeMinor(Number(syp)),
      sharePct: syp === null || absoluteTotal === 0 ? null : Math.round(Math.abs(Number(syp)) * 100 / absoluteTotal),
    })).sort((a, b) => {
      if (a.sypMinor === null) return b.sypMinor === null ? 0 : 1;
      if (b.sypMinor === null) return -1;
      return Math.abs(b.sypMinor) - Math.abs(a.sypMinor);
    }),
  };
}

export function accountBalance(db: DB, accountId: string): number {
  const account = accountById(db, accountId) ?? { id: accountId, opening: 0 };
  return accountSummaries([account], db.txs).get(accountId)!.balance;
}

/** Numeric compatibility for callers that do not display pricing status. */
export function sumAccountsIn(db: DB, currency: Currency,
  summaries = accountSummaries(db.accounts.filter(a => !a.archived), db.txs)): number {
  const buckets = accountBalancesByCurrency(db.accounts, summaries);
  return checkedTotal(valueBalanceBuckets(buckets, currency, db.settings).total) ?? 0;
}

/** إجمالي الثروة: كل العملات محوّلة للليرة، وما يعادلها بالدولار */
export function totalWealth(db: DB): { syp: number; usd: number } {
  const summaries = accountSummaries(db.accounts.filter(a => !a.archived), db.txs);
  const buckets = accountBalancesByCurrency(db.accounts, summaries);
  const totalIn = (currency: Currency) => checkedTotal(valueBalanceBuckets(buckets, currency, db.settings).total) ?? 0;
  return { syp: totalIn('SYP'), usd: totalIn('USD') };
}

export function monthKey(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function inMonth(date: string | Date, key: string): boolean {
  return monthKey(date) === key;
}

export interface MonthTotals {
  /** كل العملات محوّلة للليرة (العملة الأساس) */
  income: number;
  expense: number;
}

/** Aggregate the full filtered period, independent of pagination. Transfers are internal. */
export function periodTotals(txs: readonly Tx[], settings: Settings): { income: number; expense: number; net: number } | null {
  let income = 0;
  let expense = 0;
  for (const tx of txs) {
    if (tx.kind === 'income') income += txSypMinor(tx, settings);
    else if (tx.kind === 'expense') expense += txSypMinor(tx, settings);
    if (!Number.isSafeInteger(income) || !Number.isSafeInteger(expense)) return null;
  }
  const net = income - expense;
  return Number.isSafeInteger(net) ? { income, expense, net } : null;
}

export function monthTotals(db: DB, key: string): MonthTotals {
  const { income, expense } = monthTotalsWithPricing(db, key);
  return { income, expense };
}

export function monthTotalsWithPricing(db: DB, key: string): MonthTotals & PricingStatus & {
  available: Record<'income' | 'expense' | 'net', boolean>;
} {
  const totals = { income: 0, expense: 0 };
  const priced = { income: false, expense: false };
  const unpriced = { income: false, expense: false };
  const missing = new Set<Currency>();
  for (const tx of db.txs) {
    if (tx.kind !== 'income' && tx.kind !== 'expense') continue;
    if (!inMonth(tx.date, key)) continue;
    const amount = pricedTxSypMinor(tx, db.settings);
    if (amount === null) {
      unpriced[tx.kind] = true;
      missing.add(tx.currency);
    } else {
      totals[tx.kind] = addMinor(totals[tx.kind], amount);
      if (tx.amount !== 0) priced[tx.kind] = true;
    }
  }
  return {
    ...totals, missingCurrencies: CURRENCY_ORDER.filter(code => missing.has(code)), isPartialTotal: missing.size > 0,
    available: {
      income: !unpriced.income || priced.income,
      expense: !unpriced.expense || priced.expense,
      net: missing.size === 0 || priced.income || priced.expense,
    },
  };
}

export interface DayGroup {
  day: string;
  label: string;
  txs: Tx[];
}

const AR_MONTHS = [
  'كانون الثاني',
  'شباط',
  'آذار',
  'نيسان',
  'أيار',
  'حزيران',
  'تموز',
  'آب',
  'أيلول',
  'تشرين الأول',
  'تشرين الثاني',
  'كانون الأول',
];

const EN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const AR_WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const EN_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function dayKey(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function dayLabel(date: string | Date, locale: 'ar' | 'en' = 'ar'): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const months = locale === 'en' ? EN_MONTHS : AR_MONTHS;
  const weekdays = locale === 'en' ? EN_WEEKDAYS : AR_WEEKDAYS;
  if (dayKey(d) === dayKey(today)) return locale === 'en' ? 'Today' : 'اليوم';
  if (dayKey(d) === dayKey(yesterday)) return locale === 'en' ? 'Yesterday' : 'أمس';
  return `${weekdays[d.getDay()]} ${d.getDate()} ${months[d.getMonth()]}`;
}

export function groupByDay(txs: Tx[], locale: 'ar' | 'en' = 'ar'): DayGroup[] {
  const map = new Map<string, Tx[]>();
  for (const tx of txs) {
    const key = dayKey(tx.date);
    const list = map.get(key);
    if (list) list.push(tx);
    else map.set(key, [tx]);
  }
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([day, group]) => ({
      day,
      label: dayLabel(group[0].date, locale),
      txs: group.sort((a, b) => (a.date < b.date ? 1 : -1)),
    }));
}

export function monthLabel(key: string, locale: 'ar' | 'en' = 'ar'): string {
  const [year, month] = key.split('-').map(Number);
  const months = locale === 'en' ? EN_MONTHS : AR_MONTHS;
  return `${months[(month ?? 1) - 1]} ${year}`;
}

export function shiftMonth(key: string, delta: number): string {
  const [year, month] = key.split('-').map(Number);
  const d = new Date(year, (month ?? 1) - 1 + delta, 1);
  return monthKey(d);
}

export interface CategorySlice {
  categoryId: string;
  name: string;
  color: string;
  emoji: string;
  total: number;
  share: number;
}

/** توزيع فئة على الشهر — كل العملات محوّلة للليرة (العملة الأساس) وواعٍ لتقسيم الحركة */
export function categoryBreakdown(db: DB, kind: 'expense' | 'income', month: string): CategorySlice[] {
  const sums = new Map<string, number>();
  let total = 0;
  for (const tx of db.txs) {
    if (tx.kind !== kind || !inMonth(tx.date, month)) continue;
    // حركة واحدة = مجموعة أنصبة: إمّا تصنيف واحد، أو جزء لكل تصنيف — بلا جمع مزدوج
    for (const share of txCategoryShares(tx, db.settings)) {
      sums.set(share.categoryId, addMinor(sums.get(share.categoryId) ?? 0, share.sypMinor));
      total = addMinor(total, share.sypMinor);
    }
  }
  return [...sums.entries()]
    .map(([categoryId, sum]) => {
      const category = categoryById(db, categoryId);
      return {
        categoryId,
        name: category?.name ?? 'أخرى',
        color: category?.color ?? '#64748B',
        emoji: category?.emoji ?? '📦',
        total: sum,
        share: total > 0 ? sum / total : 0,
      };
    })
    .sort((a, b) => b.total - a.total);
}

/**
 * شرائح دائرة المصروف: أعلى سبعة تصنيفات مسمّاة ثم «أخرى» لكل ما تبقى.
 * يُعزل معرّف cat-other قبل الترتيب ويُضم مرة واحدة؛ مجموع الناتج يساوي المصدر.
 */
export function expensePieSlices(db: DB, month: string) {
  const all = categoryBreakdown(db, 'expense', month);
  const otherId = 'cat-other';
  const existingOther = all.find((slice) => slice.categoryId === otherId);
  const named = all.filter((slice) => slice.categoryId !== otherId && slice.total > 0);
  named.sort((a, b) => b.total - a.total || (a.categoryId < b.categoryId ? -1 : a.categoryId > b.categoryId ? 1 : 0));
  const top = named.slice(0, 7);
  const remainder = named.slice(7);
  const otherTotal = (existingOther?.total ?? 0) + remainder.reduce((sum, slice) => sum + slice.total, 0);
  const sourceTotal = all.reduce((sum, slice) => sum + slice.total, 0);
  const output = [...top];
  if (otherTotal > 0) {
    const fallback = existingOther ?? {
      categoryId: otherId,
      name: 'أخرى',
      color: '#64748B',
      emoji: '📦',
      total: 0,
      share: 0,
    };
    output.push({ ...fallback, total: otherTotal, share: sourceTotal > 0 ? otherTotal / sourceTotal : 0 });
  }
  return output.map((slice) => ({ ...slice, share: sourceTotal > 0 ? slice.total / sourceTotal : 0 }));
}

export function expensePieBreakdown(db: DB, month: string) {
  return withWholePercentages(expensePieSlices(db, month));
}

export function debtRemaining(paid: number, amount: number): number {
  return Math.max(0, amount - paid);
}

export function todayISO(): string {
  return new Date().toISOString();
}
