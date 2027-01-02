import type { Account, DB, Tx } from './types';
import { localDate } from './date-time';
import { accountBalance, accountSummaries, type FlowPricing, PricedFlow, txCategoryShares } from './selectors';
import { addMinor } from './money';

/**
 * محرّك التحليل طويل المدى — طبقة «قراءة» خالصة فوق قاعدة البيانات المشفّرة.
 *
 * ⚠️ معمارية المشروع (اقرأها قبل التعديل):
 * التطبيق يخزّن **قاعدة JSON مشفّرة واحدة لكل مساحة** في AsyncStorage — لا يوجد
 * SQLite ولا فهرسة على القرص. لذلك «محرّك طويل المدى» هنا يعني:
 *  - تجميعات سنوية/تصنيفية تُحسب في مرور واحد على `db.txs` (بلا نسخ ولا تحويلات زائدة)،
 *  - صفحة واحدة (`paginateTxs`) لعرض عشرات آلاف الحركات بلا شاشة تتجمّد،
 *  - فحص سلامة يعيد بناء الأرصدة من الحركات ويقارنها بأرصدة الشاشات.
 * لا تُكتب أي بيانات هنا: كل الدوال **لا تعدّل** كائن `DB` الممرَّر إطلاقاً.
 *
 * ⚠️ الحساب كله بوحدات الأصغر (minor units) الصحيحة:
 * كل مبلغ في `Tx.amount` / `Account.opening` هو **عدد صحيح** بوحدة العملة الدنيا
 * (ليرة سورية بلا كسور = الرقم نفسه؛ دولار = سنت). فالقسمة على 100 ثم الضرب
 * والتدوير `Math.round(amount * 100) / 100` **غير لازمة هنا إطلاقاً** — بل هي
 * خطأ يفسد المساواة الحرفية: المبلغ ليس بكسور عشرية أصلاً، والقسمة/الضرب
 * يُدخلان أخطاء الفاصلة العائمة (0.1+0.2 ≠ 0.3) في أرقام مالية.
 * لذلك: نجمع أعداداً صحيحة فقط، ونعتبر أي قيمة غير صحيحة (كسور، NaN، ∞)
 * «بيانات تالفة» نتجاهلها في التجميعات ونبلّغ عنها في فحص السلامة.
 */

/**
 * سقف المبلغ بأصغر وحدة — مطابق تماماً لـ`MAX_AMOUNT_MINOR` في `storage.ts`.
 * مكرَّر هنا بقيمة صريحة لأن `analytics` لا تستورد `storage` (دورة استيراد:
 * ‏`storage` يستورد `analytics` لفحص الإقلاع).
 */
const MAX_AMOUNT_MINOR = 1_000_000_000_000_000;

/** سقف عدد المشاكل المُبلَّغ عنها — قاعدة تالفة جداً لا تُفجّر الذاكرة بتقرير ضخم */
const MAX_REPORTED_ISSUES = 200;

/** هل القيمة مبلغ صحيح ضمن السقف؟ (أعداد صحيحة فقط — لا NaN ولا كسور) */
function isIntegerMinor(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

/** هل القيمة مبلغ صحيح غير سالب ضمن السقف؟ */
function isValidAmount(value: unknown): value is number {
  return isIntegerMinor(value) && value >= 0 && value <= MAX_AMOUNT_MINOR;
}

/**
 * يجمع مبلغاً صحيحاً فقط. القيمة التالفة (كسر/NaN/∞) تُتجاهل ولا تلوّث المجموع،
 * و`runIntegrityCheck` هي المكان الذي يبلّغ عنها — التجميع لا يرمي أبداً.
 */
function integerAdd(sum: number, value: number): number {
  return isIntegerMinor(value) ? addMinor(sum, value) : sum;
}

/** سنة الحركة بالتوقيت المحلي (نفس منطق `monthKey` في selectors ليتبقّى التجميع متسقاً) */
function yearOf(date: string): number | null {
  if (typeof date !== 'string') return null;
  const d = localDate(date);
  const time = d.getTime();
  if (!Number.isFinite(time)) return null;
  return d.getFullYear();
}

/** يقرّب عدداً معطى لسقف/حدّ صحيح آمن — لقيم `limit`/`offset` القادمة من الواجهة */
function toBound(value: number, fallback: number, min: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.trunc(value));
}

/* ============================ الملخّص السنوي ============================ */

export interface YearSummary extends FlowPricing {
  year: number;
  incomeSypMinor: number | null;
  expenseSypMinor: number | null;
  netSypMinor: number | null;
  txCount: number;
}

/**
 * ملخّص سنة واحدة لكل سنة موجودة في السجل — **الأحدث أولاً**.
 *
 * - كل المبالغ بالليرة السورية بأصغر وحدة (التحويل عبر `txSypMinor` يحترم لقطة
 *   سعر الصرف المجمّدة مع الحركة، فلا تتغير أرقام السنوات القديمة).
 * - `netSypMinor = income − expense` (التحويلات ليست دخلاً ولا مصروفاً).
 * - `txCount` = عدد الحركات المسجَّلة تلك السنة (بما فيها التحويلات).
 * - السنوات الفارغة لا تُعاد (لا حشو أصفار).
 * - `limit` الافتراضي 10 سنوات.
 */
export function yearSummaries(db: DB, limit = 10): YearSummary[] {
  const rows = new Map<number, { flow: PricedFlow; txCount: number }>();
  const txs: Tx[] = Array.isArray(db.txs) ? db.txs : [];
  for (const tx of txs) {
    const year = yearOf(tx.date);
    if (year === null) continue;
    let row = rows.get(year);
    if (!row) {
      row = { flow: new PricedFlow(), txCount: 0 };
      rows.set(year, row);
    }
    row.txCount += 1;
    row.flow.add(tx, db.settings);
  }
  const summaries: YearSummary[] = [];
  for (const [year, { flow, txCount }] of rows) {
    summaries.push({ year, txCount, incomeSypMinor: flow.income.value, expenseSypMinor: flow.expense.value,
      netSypMinor: flow.net.value, ...flow.pricing });
  }
  summaries.sort((a, b) => b.year - a.year);
  return summaries.slice(0, toBound(limit, 10, 0));
}

/* ============================ أعلى التصنيفات ============================ */

export interface TopCategoryRow {
  id: string;
  name: string;
  color: string;
  totalSypMinor: number;
}

/** تصنيف احتياطي لحركة بلا `categoryId` أو بتصنيف محذوف — نفس سلوك selectors */
const FALLBACK_CATEGORY = { id: 'cat-other', name: 'أخرى', color: '#64748B' };

/**
 * أعلى تصنيفات المصروف في سنة معيّنة (بالليرة، أصغر وحدة) — تنازلياً بالمجموع.
 *
 * الحركة بلا تصنيف تُنسب إلى «أخرى» (`cat-other`)، وتصنيف محذوف يُعرض ببياناته
 * الاحتياطية بدل إسقاط المبلغ (لا نُفقد قرشاً من التقارير).
 * الترتيب حتمي: عند تساوي المجموع نفصل بالمعرّف أبجدياً — فيبقى الرسم البياني
 * ثابتاً بين تشغيلين.
 */
export function topCategoriesForYear(db: DB, year: number, limit = 10): TopCategoryRow[] {
  if (!Number.isInteger(year)) return [];
  const sums = new Map<string, number>();
  const txs: Tx[] = Array.isArray(db.txs) ? db.txs : [];
  for (const tx of txs) {
    if (tx.kind !== 'expense') continue;
    if (yearOf(tx.date) !== year) continue;
    for (const { categoryId, sypMinor } of txCategoryShares(tx, db.settings)) {
      sums.set(categoryId, integerAdd(sums.get(categoryId) ?? 0, sypMinor));
    }
  }
  const categories = Array.isArray(db.categories) ? db.categories : [];
  const byId = new Map<string, { name: string; color: string }>();
  for (const category of categories) {
    if (category && typeof category.id === 'string') {
      byId.set(category.id, { name: category.name, color: category.color });
    }
  }
  const rows: TopCategoryRow[] = [];
  for (const [id, total] of sums) {
    const known = byId.get(id);
    rows.push({
      id,
      name: known?.name ?? (id === FALLBACK_CATEGORY.id ? FALLBACK_CATEGORY.name : id),
      color: known?.color ?? FALLBACK_CATEGORY.color,
      totalSypMinor: total,
    });
  }
  rows.sort((a, b) => b.totalSypMinor - a.totalSypMinor || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return rows.slice(0, toBound(limit, 10, 0));
}

/* ============================ الترقيم (paging) ============================ */

export interface Page<T> {
  items: T[];
  total: number;
  nextOffset: number;
  hasMore: boolean;
}

/**
 * صفحة واحدة من قائمة طويلة — الأساس لعرض عشرات آلاف الحركات بلا تجميد.
 *
 * - `offset` سالب أو غير صحيح يُصحَّح إلى 0، وما بعد النهاية يعطي صفحة فارغة.
 * - `limit` الافتراضي 50، وأدنى قيمة 1 (صفر يسبب حلقة لا نهائية في المستدعي).
 * - `nextOffset` هو موضع بداية الصفحة التالية، و`hasMore` مغلق عندما تصل النهاية.
 * - لا نسخ للقائمة كلها: `slice` فقط، فالتكلفة بحجم الصفحة لا بحجم السجل.
 */
export function paginateTxs<T>(
  items: T[],
  offset: number,
  limit = 50
): { items: T[]; total: number; nextOffset: number; hasMore: boolean } {
  const all: T[] = Array.isArray(items) ? items : [];
  const total = all.length;
  const take = toBound(limit, 50, 1);
  const start = Math.min(total, toBound(offset, 0, 0));
  const end = Math.min(total, start + take);
  return { items: all.slice(start, end), total, nextOffset: end, hasMore: end < total };
}

/* ============================ فحص السلامة ============================ */

export interface IntegrityReport {
  ok: boolean;
  issues: string[];
  accountsChecked: number;
  txCount: number;
}

/**
 * فحص سلامة قاعدة البيانات — **قراءة فقط، لا يعدّل ولا يحذف شيئاً**.
 *
 * ما يفحصه:
 *  1) لكل حساب غير مؤرشف: يعيد بناء الرصيد من الحركات (افتتاحي + دخل − مصروف
 *     + تحويلات داخلة/خارجة) في مرور واحد، ويقارنه بـ`accountBalance` المستخدمة
 *     في الشاشات. أي فرق = انحراف بين ما يراه المستخدم وما تقوله الحركات.
 *  2) مبالغ غير صحيحة: كسور (لا أصغر وحدة)، NaN/∞، سالبة، أو فوق السقف.
 *  3) `accountId` / `toAccountId` يشير لحساب غير موجود (مراجع يتيمة).
 *  4) تحويل لنفس الحساب، أو تحويل بلا `toAmount` صالح.
 *  5) معرّفات حركات/حسابات مكرّرة.
 *
 * ⚠️ البناء القانوني (canonical) يتجاهل المبلغ التالف بينما `accountBalance`
 * تُضيفه كما هو — فيظهر الفرق تلقائياً كـ«انحراف رصيد»، وهو المقصود: الرصيد
 * المعروض لم يبقَ مطابقاً لما يمكن الوثوق به من الحركات.
 *
 * كل المشاكل نصوص مفيدة للوحة التشخيص، محدودة بـ`MAX_REPORTED_ISSUES` كي لا
 * يتضخّم التقرير على قاعدة تالفة تماماً. `ok` صحيح فقط حين لا مشكلة واحدة.
 */
export function runIntegrityCheck(db: DB): IntegrityReport {
  const issues: string[] = [];
  const push = (issue: string): void => {
    if (issues.length < MAX_REPORTED_ISSUES) issues.push(issue);
  };

  const accounts: Account[] = Array.isArray(db.accounts) ? db.accounts : [];
  const txs: Tx[] = Array.isArray(db.txs) ? db.txs : [];

  /** فهرس الحسابات + كشف تكرار المعرّف */
  const byId = new Map<string, Account>();
  for (const account of accounts) {
    const id = typeof account?.id === 'string' ? account.id : '';
    if (!id) {
      push('account: entry without a valid id');
      continue;
    }
    if (byId.has(id)) push(`account.${id}: duplicate account id`);
    else byId.set(id, account);
    if (!isValidAmount(account.opening)) {
      push(`account.${id}.opening: not a valid integer minor amount (${String(account.opening)})`);
    }
  }

  /**
   * البناء القانوني لأرصدة الحسابات غير المؤرشفة في مرور واحد:
   * الافتتاحي الصالح فقط، ثم الحركات الصالحة فقط.
   */
  const recomputed = new Map<string, number>();
  for (const account of byId.values()) {
    if (account.archived) continue;
    recomputed.set(account.id, isValidAmount(account.opening) ? account.opening : 0);
  }
  const apply = (accountId: string | undefined, delta: number): void => {
    if (!accountId) return;
    const current = recomputed.get(accountId);
    if (current === undefined) return; // مؤرشف أو غير موجود — لا يُبلَّغ عنه هنا
    recomputed.set(accountId, current + delta);
  };

  const seenTxIds = new Set<string>();
  for (const tx of txs) {
    const rawId = typeof tx?.id === 'string' && tx.id ? tx.id : '';
    const label = rawId ? `tx.${rawId}` : 'tx: entry without a valid id';
    if (!rawId) push('tx: entry without a valid id');
    else if (seenTxIds.has(rawId)) push(`${label}: duplicate transaction id`);
    else seenTxIds.add(rawId);

    const amountOk = isValidAmount(tx.amount);
    const affectsBalance = tx.affectsBalance !== false;
    if (!amountOk) {
      push(`${label}.amount: not a valid integer minor amount (${String(tx.amount)})`);
    }

    const source = tx.accountId ? byId.get(tx.accountId) : undefined;
    if (!tx.accountId) push(`${label}.accountId: missing`);
    else if (!source) push(`${label}.accountId: unknown account "${tx.accountId}"`);

    if (tx.kind === 'income') {
      if (amountOk && affectsBalance) apply(tx.accountId, tx.amount);
    } else if (tx.kind === 'expense') {
      if (amountOk && affectsBalance) apply(tx.accountId, -tx.amount);
    } else if (tx.kind === 'transfer') {
      if (!tx.toAccountId) push(`${label}.toAccountId: missing on a transfer`);
      else if (tx.toAccountId === tx.accountId) push(`${label}: transfer to the same account`);
      else if (!byId.has(tx.toAccountId)) {
        push(`${label}.toAccountId: unknown account "${tx.toAccountId}"`);
      }
      const toAmountOk = isIntegerMinor(tx.toAmount) && tx.toAmount > 0 && tx.toAmount <= MAX_AMOUNT_MINOR;
      if (!toAmountOk) {
        push(`${label}.toAmount: not a valid positive integer minor amount (${String(tx.toAmount)})`);
      }
      if (affectsBalance && amountOk) apply(tx.accountId, -tx.amount);
      if (affectsBalance && toAmountOk) apply(tx.toAccountId, tx.toAmount as number);
    } else {
      push(`${label}.kind: unknown transaction kind (${String(tx.kind)})`);
    }
  }

  // Preserve per-account diagnostics on corrupt or overflowing input.
  let summaries: ReturnType<typeof accountSummaries> | undefined;
  try {
    summaries = accountSummaries([...byId.values()].filter(a => !a.archived), txs);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  let accountsChecked = 0;
  for (const account of byId.values()) {
    if (account.archived) continue;
    accountsChecked += 1;
    const expected = recomputed.get(account.id) ?? 0;
    let actual: number;
    try {
      actual = summaries?.get(account.id)?.balance ?? accountBalance(db, account.id);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      push(`account.${account.id}.balance: mismatch (unsafe minor-unit value, recomputed=${expected})`);
      continue;
    }
    if (!Number.isFinite(actual)) {
      push(`account.${account.id}.balance: not a finite number (${String(actual)})`);
    } else if (actual !== expected) {
      push(
        `account.${account.id}.balance: mismatch (accountBalance=${actual}, recomputed=${expected})`
      );
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    accountsChecked,
    txCount: txs.length,
  };
}
