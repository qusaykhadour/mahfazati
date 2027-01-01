import type { Category, DB } from './types';
import { localMonthKey } from './date-time';
import { PricedTotal } from './money';
import { categoryById, type MonthPoint, PricedFlow, shiftMonth, totalStatus, type TotalStatus } from './selectors';

/** صف تصنيف واحد في المقارنة الشهرية — كل المبالغ بالليرة (أصغر وحدة) */
export interface CategoryDelta {
  categoryId: string;
  name: string;
  color: string;
  emoji: string;
  currentMinor: number | null;
  previousMinor: number | null;
  currentStatus: TotalStatus;
  previousStatus: TotalStatus;
  deltaMinor: number | null;
  /** No percentage for incomplete comparisons or a zero baseline. */
  changePct: number | null;
}

/** إجماليات شهر واحد */
export interface MonthSnapshot extends MonthPoint {
  netMinor: number | null;
}

export interface MonthlyCompare {
  current: MonthSnapshot;
  previous: MonthSnapshot;
  /** تصنيفات المصروف مرتبة حسب الحجم الحالي تنازلياً */
  categories: CategoryDelta[];
  incomeChangePct: number | null;
  expenseChangePct: number | null;
  netChangeMinor: number | null;
}

/** تصنيف احتياطي عندما يكون المعرّف مفقوداً أو غير معروف (نفس ألوان selectors) */
const FALLBACK_CATEGORY: Pick<Category, 'name' | 'color' | 'emoji'> = {
  name: 'أخرى',
  color: '#64748B',
  emoji: '📦',
};

/** أقصى عدد صفوف في جدول المقارنة */
const MAX_ROWS = 12;

/** شكل صالح للشهر: YYYY-MM بأشهر 01..12 */
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** A known subtotal is displayable, but not a valid operand for a change. */
function change(current: PricedTotal, previous: PricedTotal) {
  const a = current.value;
  const b = previous.value;
  if (a === null || b === null || current.isPartialTotal || previous.isPartialTotal) {
    return { deltaMinor: null, changePct: null };
  }
  const delta = a - b;
  return {
    deltaMinor: Number.isSafeInteger(delta) ? delta : null,
    changePct: b > 0 ? Math.round(((delta / b) * 100) * 10) / 10 : null,
  };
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

  const current = new PricedFlow();
  const previous = new PricedFlow();
  const currentByCategory = new Map<string, PricedTotal>();
  const previousByCategory = new Map<string, PricedTotal>();

  const txs = valid && Array.isArray(db?.txs) ? db.txs : [];
  for (const tx of txs) {
    if (!tx || tx.kind === 'transfer') continue;
    const key = localMonthKey(tx.date);
    if (key === safeMonth) current.add(tx, db.settings, currentByCategory);
    else if (key === previousMonth) previous.add(tx, db.settings, previousByCategory);
  }

  // اتحاد تصنيفات المصروف الحاضرة في أحد الشهرين
  const ids = new Set<string>([...currentByCategory.keys(), ...previousByCategory.keys()]);
  const empty = new PricedTotal();
  const categories: CategoryDelta[] = [...ids]
    .map((categoryId) => {
      const now = currentByCategory.get(categoryId) ?? empty;
      const before = previousByCategory.get(categoryId) ?? empty;
      const category = Array.isArray(db?.categories) ? categoryById(db, categoryId) : undefined;
      return {
        categoryId,
        name: category?.name ?? FALLBACK_CATEGORY.name,
        color: category?.color ?? FALLBACK_CATEGORY.color,
        emoji: category?.emoji ?? FALLBACK_CATEGORY.emoji,
        currentMinor: now.value,
        previousMinor: before.value,
        currentStatus: totalStatus(now),
        previousStatus: totalStatus(before),
        ...change(now, before),
      };
    })
    // الأكبر حالياً أولاً، ثم الأكبر سابقاً عند التساوي
    .sort((a, b) => (b.currentMinor ?? -1) - (a.currentMinor ?? -1) || (b.previousMinor ?? -1) - (a.previousMinor ?? -1))
    .slice(0, MAX_ROWS);

  return {
    current: { ...current.point(safeMonth), netMinor: current.net.value },
    previous: { ...previous.point(previousMonth), netMinor: previous.net.value },
    categories,
    incomeChangePct: change(current.income, previous.income).changePct,
    expenseChangePct: change(current.expense, previous.expense).changePct,
    netChangeMinor: change(current.net, previous.net).deltaMinor,
  };
}
