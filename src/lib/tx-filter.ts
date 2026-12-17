import { formatMoney } from './money';
import type { Account, Category, Currency, Tx } from './types';

/** نوع الحركة المسموح كمِرشِّح (نفس TxKind عمداً) */
export type TxKindFilter = 'expense' | 'income' | 'transfer';

/**
 * النطاق الزمني الجاهز في شاشة الحركات (v4.0.0 / Phase 4A-2):
 * `today` اليوم، `week` آخر ٧ أيام، `month` الشهر الجاري، `all` بلا حدّ.
 */
export type TxRange = 'today' | 'week' | 'month' | 'all';

/** كل النطاقات بترتيب العرض في الواجهة — مصدر واحد للاختبار والشاشة */
export const TX_RANGES: readonly TxRange[] = ['today', 'week', 'month', 'all'] as const;

/** كل مِرشِّحات قائمة الحركات — كلها اختيارية، والقيمة الفارغة تعني «بلا تصفية» */
export interface TxFilter {
  /** نص حر — يُبحث في الملاحظة واسم التصنيف واسم الحساب */
  text?: string;
  accountId?: string | null;
  categoryId?: string | null;
  currency?: Currency | null;
  kind?: TxKindFilter | null;
  /** نطاق زمني جاهز (يُدمج مع from/to بالتقاطع) */
  range?: TxRange | null;
  /** نطاق تاريخ شامل الطرفين بصيغة YYYY-MM-DD */
  from?: string | null;
  to?: string | null;
}

/** ما نحتاجه لترجمة المعرفات إلى أسماء قابلة للبحث */
export interface FilterContext {
  accounts: Account[];
  categories: Category[];
  /**
   * 👁️ وضع إخفاء المبالغ: عندما يكون مفعّلاً **لا تُضمّن الأرقام في كومة البحث**
   * — فلا يستطيع أحد «بحث» يخمّن به مبلغاً مخفياً على الشاشة.
   */
  hideAmounts?: boolean;
  searchText?: (tx:Tx, includeAmount:boolean, build:()=>string)=>string;
}

/**
 * مِرشِّح فارغ مشترك (مجمّد) — للاستخدام كقيمة ابتدائية بلا تخصيص كائن جديد.
 * لا تعدّله: استعمل emptyFilter() لأي تعديل.
 */
export const EMPTY_FILTER: TxFilter = Object.freeze({});

/** مِرشِّح فارغ جديد قابل للتعديل */
export function emptyFilter(): TxFilter {
  return {};
}

/** هل القيمة نص غير فراغي؟ (المسافات وحدها لا تُعدّ مِرشِّحاً) */
function isSet(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

/** كم مِرشِّحاً فعّالاً الآن (لشارة العدّ) */
export function activeFilterCount(filter: TxFilter): number {
  if (!filter) return 0;
  let count = 0;
  if (isSet(filter.text)) count += 1;
  if (isSet(filter.accountId)) count += 1;
  if (isSet(filter.categoryId)) count += 1;
  if (filter.currency) count += 1;
  if (filter.kind) count += 1;
  if (filter.range && filter.range !== 'all') count += 1;
  if (isSet(filter.from)) count += 1;
  if (isSet(filter.to)) count += 1;
  return count;
}

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/**
 * تطبيع عربي للبحث: حذف التشكيل والتطويل، توحيد الألف/الهمزة/الياء/التاء المربوطة،
 * وتحويل الأرقام العربية/الفارسية إلى لاتينية، وتصغير الحروف اللاتينية.
 * الغرض: «إيصال» و«ايصال» و«الإيصَال» تصير كلها قابلة للمطابقة.
 */
export function normalizeSearch(input: string): string {
  if (typeof input !== 'string' || input.length === 0) return '';
  return input
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    // التشكيل والتنوين والشدّة والتطويل (ـ)
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    // توحيد الألف بكل أشكال الهمزة
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
    // الألف المقصورة → ياء
    .replace(/\u0649/g, '\u064A')
    // التاء المربوطة → هاء
    .replace(/\u0629/g, '\u0647')
    // الواو والياء المهموزتان
    .replace(/\u0624/g, '\u0648')
    .replace(/\u0626/g, '\u064A')
    // توحيد المسافات ثم قصّ الأطراف وتصغير اللاتيني
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** اسم تصنيف من المعرّف (بلا انفجار إن كان مفقوداً أو غير معروف) */
function categoryNameOf(ctx: FilterContext, id?: string): string {
  if (!id) return '';
  const list = Array.isArray(ctx?.categories) ? ctx.categories : [];
  const category = list.find((c) => c.id === id);
  return category?.name ?? '';
}

/** اسم حساب من المعرّف (بلا انفجار إن كان مفقوداً أو غير معروف) */
function accountNameOf(ctx: FilterContext, id?: string): string {
  if (!id) return '';
  const list = Array.isArray(ctx?.accounts) ? ctx.accounts : [];
  const account = list.find((a) => a.id === id);
  return account?.name ?? '';
}

/**
 * هل الكلمة موجودة في كومة النص؟ مع تسامح مع أداة التعريف «ال»:
 * البحث «الإيصَال» يُطبَّع إلى «الايصال»، والملاحظة مكتوبة «إيصال» — فيجب أن يطابقا.
 */
function tokenFound(token: string, haystack: string): boolean {
  if (haystack.includes(token)) return true;
  if (token.length > 2 && token.startsWith('ال')) return haystack.includes(token.slice(2));
  return false;
}

/** تاريخ محلي بصيغة YYYY-MM-DD (لا UTC حتى لا يزحف اليوم عند حدود منتصف الليل) */
function isoDay(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * حدود النطاق الزمني الجاهز بصيغة YYYY-MM-DD (شاملة الطرفين):
 *  - `today`: اليوم وحده.
 *  - `week`: آخر ٧ أيام **بما فيها اليوم** (٦ أيام للخلف) — «أسبوع متحرّك».
 *  - `month`: الشهر الجاري كاملاً (من أول يوم لآخر يوم) — فلا تختفي حركة
 *    سُجّلت بتاريخ قادم داخل الشهر نفسه.
 *  - `all`: بلا حدود (`null`).
 * الوقت المرجعي يُمرَّر من الخارج ليصير الاختبار حتمياً (لا `Date.now` مخفي).
 */
export function rangeBounds(
  range: TxRange | null | undefined,
  now: Date = new Date()
): { from: string | null; to: string | null } {
  if (!range || range === 'all') return { from: null, to: null };
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === 'today') {
    const day = isoDay(today);
    return { from: day, to: day };
  }
  if (range === 'week') {
    const start = new Date(today);
    start.setDate(today.getDate() - 6);
    return { from: isoDay(start), to: isoDay(today) };
  }
  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  // اليوم رقم 0 من الشهر التالي = آخر يوم في الشهر الحالي (بلا حسابات كبس)
  const last = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  return { from: isoDay(first), to: isoDay(last) };
}

/** الأحدث (الأكبر نصياً) من تاريخين، مع تجاهل الفراغ */
function laterDay(a: string, b: string | null): string {
  if (!a) return b ?? '';
  if (!b) return a;
  return a > b ? a : b;
}

/** الأقدم (الأصغر نصياً) من تاريخين، مع تجاهل الفراغ */
function earlierDay(a: string, b: string | null): string {
  if (!a) return b ?? '';
  if (!b) return a;
  return a < b ? a : b;
}

/**
 * أرقام المبلغ كنص بحث (بلا فواصل ولا رمز عملة): 125000 يصير «125000»،
 * فيجد البحث «1250» الحركة. تُحسب من صيغة العرض نفسها حتى يبحث المستخدم
 * بما يراه على الشاشة (بلا آلاف الفواصل).
 */
function amountDigits(tx: Tx): string {
  const amount = typeof tx?.amount === 'number' ? Math.abs(tx.amount) : 0;
  return formatMoney(amount, tx?.currency ?? 'SYP').replace(/[^0-9]/g, '');
}

/** هل تطابق حركة واحدة النص الحر؟ (كل كلمة في النص مطلوبة — AND) */
export function matchesText(tx: Tx, needle: string, ctx: FilterContext): boolean {
  const normalizedNeedle = normalizeSearch(needle ?? '');
  if (!normalizedNeedle) return true;
  const tokens = normalizedNeedle.split(' ').filter(Boolean);
  if (tokens.length === 0) return true;
  // كومة واحدة: الملاحظة + اسم التصنيف + اسم الحساب (والمستقبل في التحويلات)
  const wantsAmount = ctx?.hideAmounts !== true && /[0-9]/.test(normalizedNeedle);
  const build = () => {
  const parts: string[] = [];
  if (tx?.note) parts.push(tx.note);
  parts.push(categoryNameOf(ctx, tx?.categoryId));
  parts.push(accountNameOf(ctx, tx?.accountId));
  parts.push(accountNameOf(ctx, tx?.toAccountId));
  // التاريخ (YYYY-MM-DD) جزء من كومة البحث: «2026-12» يجد حركات كانون الأول
  if (typeof tx?.date === 'string' && tx.date.length >= 10) parts.push(tx.date.slice(0, 10));
  // 👁️ المبلغ داخل كومة البحث فقط عندما لا تكون المبالغ مخفية وعندما يكتب
  // المستخدم رقماً فعلاً — فلا «بحث» يكشف مبلغاً مخفياً ولا ضجيج بلا سبب.
  if (wantsAmount) parts.push(amountDigits(tx));
  return normalizeSearch(parts.filter(Boolean).join(' '));
  };
  const haystack = ctx.searchText ? ctx.searchText(tx,wantsAmount,build) : build();
  return tokens.every((token) => tokenFound(token, haystack));
}

/** يوم الحركة كنص YYYY-MM-DD للمقارنة النصية الشاملة */
function dayOf(tx: Tx): string {
  return typeof tx?.date === 'string' ? tx.date.slice(0, 10) : '';
}

/**
 * تطبيق كل المِرشِّحات — يعيد مصفوفة جديدة مرتّبة تنازلياً بالتاريخ.
 * `now` يُمرَّر للاختبار الحتمي لنطاق «اليوم/الأسبوع/الشهر»؛ وفي التطبيق يأخذ
 * الوقت الحالي افتراضياً.
 */
export function filterTxs(
  txs: Tx[],
  filter: TxFilter,
  ctx: FilterContext,
  now: Date = new Date()
): Tx[] {
  const source = Array.isArray(txs) ? txs : [];
  const f = filter ?? EMPTY_FILTER;
  const text = isSet(f.text) ? (f.text as string) : '';
  const bounds = rangeBounds(f.range, now);
  // التقاطع: النطاق الجاهز و«من/إلى» اليدويان يضيّقان معاً (لا يوسّع أحدهما الآخر)
  const from = laterDay(isSet(f.from) ? (f.from as string).slice(0, 10) : '', bounds.from);
  const to = earlierDay(isSet(f.to) ? (f.to as string).slice(0, 10) : '', bounds.to);

  // filter() ينشئ مصفوفة جديدة دائماً — الأصل لا يُلمس ولا يُرتَّب
  const result = source.filter((tx) => {
    if (!tx) return false;
    if (f.kind && tx.kind !== f.kind) return false;
    // التحويل يظهر تحت أي من طرفيه
    if (isSet(f.accountId)) {
      const id = f.accountId as string;
      if (tx.accountId !== id && tx.toAccountId !== id) return false;
    }
    // التصنيف صارم: الحركة بلا تصنيف لا تطابق تصنيفاً مطلوباً
    if (isSet(f.categoryId) && tx.categoryId !== f.categoryId) return false;
    if (f.currency && tx.currency !== f.currency) return false;
    if (from || to) {
      const day = dayOf(tx);
      if (!day) return false;
      // مقارنة نصية شاملة الطرفين
      if (from && day < from) return false;
      if (to && day > to) return false;
    }
    if (text && !matchesText(tx, text, ctx)) return false;
    return true;
  });

  // ISO 8601 يُقارَن نصياً بشكل صحيح دائماً
  return result.sort((a, b) => {
    const da = typeof a.date === 'string' ? a.date : '';
    const db = typeof b.date === 'string' ? b.date : '';
    if (da === db) return 0;
    return da < db ? 1 : -1;
  });
}
