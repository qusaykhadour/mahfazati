import { linkedCategory } from './transfer-group';
import type { Account, Budget, Category, Currency, DB, Settings, Tx, TxSplit } from './types';
import { addMinor, safeMinor, fromSypMinor, minorAtRate, toSypMinor } from './money';

/**
 * قيمة الحركة بالليرة (أصغر وحدة) مع احترام اللقطة المجمّدة.
 * إن وُجدت appliedRate استُعملت قيمتها التاريخية؛ وإلا السعر الحالي من الإعدادات.
 * هذا ما يمنع تغيّر أرقام التقارير القديمة بأثر رجعي بعد تحديث أسعار الصرف.
 */
export function txSypMinor(tx: Tx, settings: Settings): number {
  if (tx.currency === 'SYP') return safeMinor(tx.amount);
  if (tx.appliedRate && tx.appliedRate.buy > 0) return minorAtRate(tx.amount, tx.currency, tx.appliedRate);
  return toSypMinor(tx.amount, tx.currency, settings);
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

export function accountBalance(db: DB, accountId: string): number {
  const account = accountById(db, accountId) ?? { id: accountId, opening: 0 };
  return accountSummaries([account], db.txs).get(accountId)!.balance;
}

/** مجموع كل الحسابات محوّلاً إلى عملة واحدة (بالسوق المعتد) */
export function sumAccountsIn(db: DB, currency: Currency,
  summaries = accountSummaries(db.accounts.filter(a => !a.archived), db.txs)): number {
  const syp = db.accounts.reduce(
    (sum, a) => addMinor(sum, a.archived ? 0 : toSypMinor(summaries.get(a.id)!.balance, a.currency, db.settings)),
    0
  );
  return fromSypMinor(syp, currency, db.settings);
}

/** إجمالي الثروة: كل العملات محوّلة للليرة، وما يعادلها بالدولار */
export function totalWealth(db: DB): { syp: number; usd: number } {
  const syp = sumAccountsIn(db, 'SYP');
  const usd = fromSypMinor(syp, 'USD', db.settings);
  return { syp, usd };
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
  let income = 0;
  let expense = 0;
  for (const tx of db.txs) {
    if (!inMonth(tx.date, key)) continue;
    if (tx.kind === 'income') income = addMinor(income, txSypMinor(tx, db.settings));
    else if (tx.kind === 'expense') expense = addMinor(expense, txSypMinor(tx, db.settings));
  }
  return { income, expense };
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
export function expensePieBreakdown(db: DB, month: string): CategorySlice[] {
  const all = categoryBreakdown(db, 'expense', month);
  const otherId = 'cat-other';
  const existingOther = all.find((slice) => slice.categoryId === otherId);
  const named = all.filter((slice) => slice.categoryId !== otherId && slice.total > 0);
  named.sort((a, b) => b.total - a.total || a.categoryId.localeCompare(b.categoryId));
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

export function debtRemaining(paid: number, amount: number): number {
  return Math.max(0, amount - paid);
}

export function todayISO(): string {
  return new Date().toISOString();
}
