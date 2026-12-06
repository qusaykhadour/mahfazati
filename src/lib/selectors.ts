import type { Account, Budget, Category, Currency, DB, Settings, Tx } from './types';
import { fromSypMinor, minorAtRate, toSypMinor } from './money';

/**
 * قيمة الحركة بالليرة (أصغر وحدة) مع احترام اللقطة المجمّدة.
 * إن وُجدت appliedRate استُعملت قيمتها التاريخية؛ وإلا السعر الحالي من الإعدادات.
 * هذا ما يمنع تغيّر أرقام التقارير القديمة بأثر رجعي بعد تحديث أسعار الصرف.
 */
export function txSypMinor(tx: Tx, settings: Settings): number {
  if (tx.currency === 'SYP') return tx.amount;
  if (tx.appliedRate && tx.appliedRate.buy > 0) return minorAtRate(tx.amount, tx.currency, tx.appliedRate);
  return toSypMinor(tx.amount, tx.currency, settings);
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
    if (tx.kind === 'income') point.incomeMinor += txSypMinor(tx, db.settings);
    else if (tx.kind === 'expense') point.expenseMinor += txSypMinor(tx, db.settings);
  }
  return months.map((m) => map.get(m)!);
}


/** مصروف تصنيف واحد خلال شهر YYYY-MM بأصغر وحدة بعملته */
export function categorySpendInMonth(db: DB, categoryId: string, month: string): number {
  return db.txs
    .filter((tx) => tx.kind === 'expense' && tx.categoryId === categoryId && monthKey(tx.date) === month)
    .reduce((sum, tx) => sum + tx.amount, 0);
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
  for (const budget of db.budgets) {
    if (budget.month !== month) continue;
    let spentMinor = 0;
    for (const tx of db.txs) {
      if (tx.kind !== 'expense' || tx.categoryId !== budget.categoryId) continue;
      if (monthKey(tx.date) !== month) continue;
      spentMinor += txSypMinor(tx, db.settings);
    }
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
  return db.categories.find((c) => c.id === id);
}

/** رصيد الحساب: افتتاحي + دخل − مصروف + التحويلات */
export function accountBalance(db: DB, accountId: string): number {
  let balance = accountById(db, accountId)?.opening ?? 0;
  for (const tx of db.txs) {
    if (tx.kind === 'income' && tx.accountId === accountId) balance += tx.amount;
    else if (tx.kind === 'expense' && tx.accountId === accountId) balance -= tx.amount;
    else if (tx.kind === 'transfer') {
      if (tx.accountId === accountId) balance -= tx.amount;
      if (tx.toAccountId === accountId) balance += tx.toAmount ?? 0;
    }
  }
  return balance;
}

/** مجموع كل الحسابات محوّلاً إلى عملة واحدة (بالسوق المعتد) */
export function sumAccountsIn(db: DB, currency: Currency): number {
  const syp = db.accounts.reduce(
    (sum, a) => sum + (a.archived ? 0 : toSypMinor(accountBalance(db, a.id), a.currency, db.settings)),
    0
  );
  return fromSypMinor(syp, currency, db.settings);
}

/** إجمالي الثروة: كل العملات محوّلة للليرة، وما يعادلها بالدولار */
export function totalWealth(db: DB): { syp: number; usd: number } {
  const syp = db.accounts.reduce(
    (sum, a) => sum + (a.archived ? 0 : toSypMinor(accountBalance(db, a.id), a.currency, db.settings)),
    0
  );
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

export function monthTotals(db: DB, key: string): MonthTotals {
  let income = 0;
  let expense = 0;
  for (const tx of db.txs) {
    if (!inMonth(tx.date, key)) continue;
    if (tx.kind === 'income') income += txSypMinor(tx, db.settings);
    else if (tx.kind === 'expense') expense += txSypMinor(tx, db.settings);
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

/** توزيع فئة على الشهر — كل العملات محوّلة للليرة (العملة الأساس) */
export function categoryBreakdown(db: DB, kind: 'expense' | 'income', month: string): CategorySlice[] {
  const sums = new Map<string, number>();
  let total = 0;
  for (const tx of db.txs) {
    if (tx.kind !== kind || !inMonth(tx.date, month)) continue;
    const id = tx.categoryId ?? 'cat-other';
    const syp = txSypMinor(tx, db.settings);
    sums.set(id, (sums.get(id) ?? 0) + syp);
    total += syp;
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

export function debtRemaining(paid: number, amount: number): number {
  return Math.max(0, amount - paid);
}

export function todayISO(): string {
  return new Date().toISOString();
}
