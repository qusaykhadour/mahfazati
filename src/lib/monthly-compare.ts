import type { Category, DB, Tx } from './types';
import { categoryById, shiftMonth, txSypMinor } from './selectors';

/** صف تصنيف واحد في المقارنة الشهرية — كل المبالغ بالليرة (أصغر وحدة) */
export interface CategoryDelta {
  categoryId: string;
  name: string;
  color: string;
  emoji: string;
  currentMinor: number; // بالليرة (أصغر وحدة)
  previousMinor: number;
  deltaMinor: number; // current - previous
  /** نسبة التغير % مقرّبة لخانة عشرية واحدة؛ null إذا كان السابق صفراً */
  changePct: number | null;
}

/** إجماليات شهر واحد */
export interface MonthSnapshot {
  month: string;
  incomeMinor: number;
  expenseMinor: number;
  netMinor: number;
}

export interface MonthlyCompare {
  current: MonthSnapshot;
  previous: MonthSnapshot;
  /** تصنيفات المصروف مرتبة حسب الحجم الحالي تنازلياً */
  categories: CategoryDelta[];
  incomeChangePct: number | null;
  expenseChangePct: number | null;
  netChangeMinor: number;
}

/** تصنيف احتياطي عندما يكون المعرّف مفقوداً أو غير معروف (نفس ألوان selectors) */
const FALLBACK_CATEGORY: Pick<Category, 'name' | 'color' | 'emoji'> = {
  name: 'أخرى',
  color: '#64748B',
  emoji: '📦',
};

/** معرّف تصنيف الحركات بلا تصنيف — مطابق لما تفعله selectors.categoryBreakdown */
const UNCATEGORIZED_ID = 'cat-other';

/** أقصى عدد صفوف في جدول المقارنة */
const MAX_ROWS = 12;

/** شكل صالح للشهر: YYYY-MM بأشهر 01..12 */
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** يحوّل أي قيمة غير رقمية إلى صفر — حتى لا يتسرب NaN إلى الواجهة */
function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/** نسبة التغير مقرّبة لخانة عشرية واحدة، أو null إذا كان الأساس صفراً */
function pctChange(current: number, previous: number): number | null {
  if (!(previous > 0)) return null;
  const raw = ((current - previous) / previous) * 100;
  if (!Number.isFinite(raw)) return null;
  return Math.round(raw * 10) / 10;
}

/** شهر الحركة من نص تاريخها مباشرة — بلا منطقة زمنية حتى لا ينزاح الشهر على الحدود */
function monthOf(tx: Tx): string {
  return typeof tx?.date === 'string' ? tx.date.slice(0, 7) : '';
}

/**
 * مقارنة التدفق النقدي لشهر مع الشهر السابق، إجمالاً ولكل تصنيف مصروف.
 * كل المبالغ تُحوَّل إلى الليرة عبر txSypMinor — أي بلقطة السعر المجمّدة إن وُجدت،
 * فلا تتغير أرقام التقارير القديمة عند تحديث جدول الأسعار.
 * التحويلات مستثناة (ليست دخلاً ولا مصروفاً).
 */
export function monthlyCompare(db: DB, month: string): MonthlyCompare {
  const safeMonth = typeof month === 'string' ? month.trim() : '';
  const valid = MONTH_RE.test(safeMonth);
  const previousMonth = valid ? shiftMonth(safeMonth, -1) : '';

  const current: MonthSnapshot = { month: safeMonth, incomeMinor: 0, expenseMinor: 0, netMinor: 0 };
  const previous: MonthSnapshot = { month: previousMonth, incomeMinor: 0, expenseMinor: 0, netMinor: 0 };
  const currentByCategory = new Map<string, number>();
  const previousByCategory = new Map<string, number>();

  const txs = Array.isArray(db?.txs) ? db.txs : [];
  const settings = db?.settings;

  for (const tx of txs) {
    if (!tx || typeof tx.kind !== 'string') continue;
    const key = monthOf(tx);
    const isCurrent = safeMonth !== '' && key === safeMonth;
    const isPrevious = valid && key === previousMonth;
    if (!isCurrent && !isPrevious) continue;
    // التحويلات لا تدخل الدخل ولا المصروف
    if (tx.kind !== 'income' && tx.kind !== 'expense') continue;

    const syp = finite(txSypMinor(tx, settings));
    const snapshot = isCurrent ? current : previous;
    if (tx.kind === 'income') {
      snapshot.incomeMinor += syp;
    } else {
      snapshot.expenseMinor += syp;
      const categoryId = tx.categoryId ?? UNCATEGORIZED_ID;
      const bucket = isCurrent ? currentByCategory : previousByCategory;
      bucket.set(categoryId, (bucket.get(categoryId) ?? 0) + syp);
    }
  }

  current.netMinor = current.incomeMinor - current.expenseMinor;
  previous.netMinor = previous.incomeMinor - previous.expenseMinor;

  // اتحاد تصنيفات المصروف الحاضرة في أحد الشهرين
  const ids = new Set<string>([...currentByCategory.keys(), ...previousByCategory.keys()]);
  const categories: CategoryDelta[] = [...ids]
    .map((categoryId) => {
      const currentMinor = currentByCategory.get(categoryId) ?? 0;
      const previousMinor = previousByCategory.get(categoryId) ?? 0;
      const category = Array.isArray(db?.categories) ? categoryById(db, categoryId) : undefined;
      return {
        categoryId,
        name: category?.name ?? FALLBACK_CATEGORY.name,
        color: category?.color ?? FALLBACK_CATEGORY.color,
        emoji: category?.emoji ?? FALLBACK_CATEGORY.emoji,
        currentMinor,
        previousMinor,
        deltaMinor: currentMinor - previousMinor,
        changePct: pctChange(currentMinor, previousMinor),
      };
    })
    // الأكبر حالياً أولاً، ثم الأكبر سابقاً عند التساوي
    .sort((a, b) => b.currentMinor - a.currentMinor || b.previousMinor - a.previousMinor)
    .slice(0, MAX_ROWS);

  return {
    current,
    previous,
    categories,
    incomeChangePct: pctChange(current.incomeMinor, previous.incomeMinor),
    expenseChangePct: pctChange(current.expenseMinor, previous.expenseMinor),
    netChangeMinor: current.netMinor - previous.netMinor,
  };
}
