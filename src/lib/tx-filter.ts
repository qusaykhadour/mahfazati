import type { Account, Category, Currency, Tx } from './types';

/** نوع الحركة المسموح كمِرشِّح (نفس TxKind عمداً) */
export type TxKindFilter = 'expense' | 'income' | 'transfer';

/** كل مِرشِّحات قائمة الحركات — كلها اختيارية، والقيمة الفارغة تعني «بلا تصفية» */
export interface TxFilter {
  /** نص حر — يُبحث في الملاحظة واسم التصنيف واسم الحساب */
  text?: string;
  accountId?: string | null;
  categoryId?: string | null;
  currency?: Currency | null;
  kind?: TxKindFilter | null;
  /** نطاق تاريخ شامل الطرفين بصيغة YYYY-MM-DD */
  from?: string | null;
  to?: string | null;
}

/** ما نحتاجه لترجمة المعرفات إلى أسماء قابلة للبحث */
export interface FilterContext {
  accounts: Account[];
  categories: Category[];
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

/** هل تطابق حركة واحدة النص الحر؟ (كل كلمة في النص مطلوبة — AND) */
export function matchesText(tx: Tx, needle: string, ctx: FilterContext): boolean {
  const normalizedNeedle = normalizeSearch(needle ?? '');
  if (!normalizedNeedle) return true;
  const tokens = normalizedNeedle.split(' ').filter(Boolean);
  if (tokens.length === 0) return true;
  // كومة واحدة: الملاحظة + اسم التصنيف + اسم الحساب (والمستقبل في التحويلات)
  const parts: string[] = [];
  if (tx?.note) parts.push(tx.note);
  parts.push(categoryNameOf(ctx, tx?.categoryId));
  parts.push(accountNameOf(ctx, tx?.accountId));
  parts.push(accountNameOf(ctx, tx?.toAccountId));
  const haystack = normalizeSearch(parts.filter(Boolean).join(' '));
  return tokens.every((token) => tokenFound(token, haystack));
}

/** يوم الحركة كنص YYYY-MM-DD للمقارنة النصية الشاملة */
function dayOf(tx: Tx): string {
  return typeof tx?.date === 'string' ? tx.date.slice(0, 10) : '';
}

/** تطبيق كل المِرشِّحات — يعيد مصفوفة جديدة مرتّبة تنازلياً بالتاريخ */
export function filterTxs(txs: Tx[], filter: TxFilter, ctx: FilterContext): Tx[] {
  const source = Array.isArray(txs) ? txs : [];
  const f = filter ?? EMPTY_FILTER;
  const text = isSet(f.text) ? (f.text as string) : '';
  const from = isSet(f.from) ? (f.from as string).slice(0, 10) : '';
  const to = isSet(f.to) ? (f.to as string).slice(0, 10) : '';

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
