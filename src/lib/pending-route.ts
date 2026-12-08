// src/lib/pending-route.ts
// ============================================================
// وجهة اختصار أندرويد المعلّقة — التنفيذ الحقيقي (v3.6.0).
//
// الغرض: التقاط Deep Link القادم من اختصار مطوّل الضغط على أيقونة التطبيق
// (`mahfazati://tx-new?kind=expense&source=shortcut` أو
//  `mahfazati://transactions?focus=search&source=shortcut`)
// وتأجيل تنفيذه حتى ينجح `LockGate` (رمز/بصمة/منتقي مستخدمين) — فلا تُفتح
// وجهة حساسة على جهاز مقفل، ولا تُستهلك الوجهة قبل القفل.
//
// قواعد التصميم الملزمة:
//  ١) **الذاكرة فقط**: لا AsyncStorage ولا SecureStore. اختصار المشغّل ليس
//     جلسة محفوظة، ولا يجوز أن يتحوّل إلى «آخر وجهة» تُعاد بعد إقلاع بارد.
//  ٢) **قائمة بيضاء صريحة**: `mahfazati://` حصراً، ومساران فقط (`tx-new` مع
//     `kind` من ثلاثة، و`transactions` مع `focus=search`). أي شيء آخر — بما فيه
//     `http(s)://`، مضيف مجهول، `kind=delete`، أو أي مفتاح `amount`/`save`/`note`
//     — يُرفض ويعيد `null`. لا مبلغ ولا حفظ داخل الرابط إطلاقاً.
//  ٣) **مرة واحدة لكل التقاط**: التنقّل بـ`router.push` (لا `replace`) كي يعمل
//     زر الرجوع، ثم تُمسح الوجهة فوراً فلا تتكرّر.
//  ٤) **حاجز سباق الإقلاع**: لا استئناف قبل أن يستقرّ قرار الإقلاع، ولا يُستأنف
//     إلا إذا كان `bootTarget(...)` يقود إلى الرئيسية `'/'` — وإلا دهس توجيه
//     الإقلاع وجهةَ الاختصار (أو قاد إلى منتقي المستخدمين/الترحيب).
//  ٥) **لا تكرار للشاشة**: راوتر إكسبو ينفّذ الرابط الدافئ بنفسه متى كان
//     التطبيق مرئياً؛ لذلك لا نخزّن ذلك الالتقاط (وإلا ظهرت شاشتان متطابقتان)،
//     ويُلتقط رابط الإقلاع الأول دائماً لأنه قد يُدهس بتوجيه الإقلاع.
//  ٦) **لا يرمي أبداً**: كل فشل يعيد `false` ويُبقي الوجهة معلّقة أو يُسقطها بهدوء.
//
// الربط:
//  · `src/app/_layout.tsx` يلتقط الرابط الأول (`captureShortcutUrl(url, { initial: true })`)
//    وأحداث `Linking` الدافئة، ويعلن انتهاء توجيه الإقلاع بـ`markBootNavigationSettled`.
//  · `src/components/LockGate.tsx` بعد تثبيت حالة الفتح فقط: `markAppUnlocked()`
//    ثم `resumePendingShortcutRoute()`، وعند عودة الغطاء `markAppLocked()`.
// ============================================================

import { router } from 'expo-router';
import type { DB } from './types';

export type ShortcutKind = 'expense' | 'income' | 'transfer';

export interface PendingShortcutRoute {
  /** مسار داخلي جاهز لـrouter، مثال: `/tx-new?kind=expense&source=shortcut` */
  href: string;
  /** نوع الحركة إن كان الاختصار معصوماً عليه */
  kind?: ShortcutKind;
  /** طلب تركيز الحقل: بحث الحركات */
  focusSearch?: boolean;
  /** مصدر الوجهة — يبقى `shortcut` دائماً (لا نقبل مصدراً آخر) */
  source: 'shortcut';
  /** وقت الالتقاط (ms) — للتشخيص فقط، لا يُعرض */
  capturedAt: number;
}

/** المخطط الوحيد المقبول — أي مخطط آخر (http/https/…) مرفوض بلا استثناء */
const SCHEME_PREFIX = 'mahfazati://';

/** المساران المسموحان فقط داخل التطبيق */
const ROUTE_TX_NEW = 'tx-new';
const ROUTE_TRANSACTIONS = 'transactions';

/** أنواع الحركة المسموحة في اختصار الإضافة */
const SHORTCUT_KINDS: readonly ShortcutKind[] = ['expense', 'income', 'transfer'];

/** المفاتيح المسموحة في كل مسار — أي مفتاح زائد = رفض الرابط */
const TX_NEW_KEYS: readonly string[] = ['kind', 'source'];
const TX_SEARCH_KEYS: readonly string[] = ['focus', 'source'];

/**
 * مفاتيح ممنوعة صراحةً حتى لو تسلّلت إلى قائمة بيضاء لاحقاً:
 * لا مبلغ ولا «حفظ» ولا ملاحظة في رابط مشغّل — التسجيل يبقى فعلاً صريحاً
 * داخل النموذج، والاختصار يفتح الحقل فقط.
 */
const FORBIDDEN_KEYS: readonly string[] = ['amount', 'save', 'note'];

/** المصدر الوحيد المقبول في أي مفتاح `source` */
const SOURCE_VALUE = 'shortcut';

/* ------------------------------------------------------------------ */
/* الحالة (ذاكرة الوحدة فقط — لا تُكتب على القرص أبداً)              */
/* ------------------------------------------------------------------ */

/** الوجهة المعلّقة الحالية */
let pending: PendingShortcutRoute | null = null;
/** هل التطبيق مفتوح فعلاً (يضبطه `LockGate` بعد تثبيت حالة الفتح) */
let appUnlocked = false;
/** هل استقرّ توجيه الإقلاع (يعلنه `_layout` بعد `router.replace`) */
let bootSettled = false;
/** حارس تزامن: لا استئنافان متوازيان */
let resuming = false;
/** مستمعو التغيير (التقاط جديد / استقرار الإقلاع) */
let listeners: Array<() => void> = [];

/** سياق الإقلاع الذي يوفّره الغلاف (DB + عدد المستخدمين + الجاهزية) */
export interface ShortcutBootContext {
  db: DB;
  profileCount: number;
  ready: boolean;
}

type BootContextProvider = () => ShortcutBootContext | null;

let bootContextProvider: BootContextProvider | null = null;

/* ------------------------------------------------------------------ */
/* تحليل الرابط                                                        */
/* ------------------------------------------------------------------ */

interface ParsedShortcutUrl {
  route: string;
  params: Record<string, string>;
}

/**
 * تحليل يدوي حتمي لرابط الاختصار — بلا `URL` وبلا أي اعتماد خارجي.
 * يعيد `null` لأي شكل غير متوقّع: مخطط آخر، مسار فارغ، أكثر من مقطع،
 * مفتاح مكرّر، أو نسبة ترميز تالفة.
 */
function parseShortcutUrl(url: string | null | undefined): ParsedShortcutUrl | null {
  if (typeof url !== 'string') return null;
  const raw = url.trim();
  if (raw === '') return null;
  // المخطط حصراً (حالة الأحرف في المخطط نفسه لا تهمّ)
  if (raw.slice(0, SCHEME_PREFIX.length).toLowerCase() !== SCHEME_PREFIX) return null;

  let rest = raw.slice(SCHEME_PREFIX.length);
  const hashAt = rest.indexOf('#');
  if (hashAt !== -1) rest = rest.slice(0, hashAt);
  // بعض المنصّات تُسلّم `mahfazati:///tx-new` — الشرطة الزائدة ليست مضيفاً
  rest = rest.replace(/^\/+/, '');
  if (rest === '') return null;

  const queryAt = rest.indexOf('?');
  const pathPart = queryAt === -1 ? rest : rest.slice(0, queryAt);
  const queryPart = queryAt === -1 ? '' : rest.slice(queryAt + 1);

  // مقطع واحد بالضبط: المضيف نفسه هو المسار (لا `evil.com/tx-new`)
  const segments = pathPart.split('/').filter((segment) => segment !== '');
  if (segments.length !== 1) return null;

  const route = segments[0].toLowerCase();
  if (route !== ROUTE_TX_NEW && route !== ROUTE_TRANSACTIONS) return null;

  const params: Record<string, string> = {};
  if (queryPart !== '') {
    for (const pair of queryPart.split('&')) {
      if (pair === '') continue;
      const eqAt = pair.indexOf('=');
      const key = (eqAt === -1 ? pair : pair.slice(0, eqAt)).toLowerCase();
      if (key === '') return null;
      if (Object.prototype.hasOwnProperty.call(params, key)) return null; // مفتاح مكرّر ⇒ رفض
      let value = eqAt === -1 ? '' : pair.slice(eqAt + 1);
      try {
        value = decodeURIComponent(value);
      } catch {
        return null; // نسبة ترميز تالفة
      }
      params[key] = value;
    }
  }

  return { route, params };
}

/** النواة: تحويل رابط مقبول إلى وجهة (`capturedAt` يضيفه الالتقاط) */
function resolveShortcut(
  url: string | null | undefined
): Omit<PendingShortcutRoute, 'capturedAt'> | null {
  const parsed = parseShortcutUrl(url);
  if (!parsed) return null;

  const keys = Object.keys(parsed.params);

  // لا مبلغ ولا حفظ ولا ملاحظة — ممنوعة في أي رابط اختصار
  for (const key of keys) {
    if (FORBIDDEN_KEYS.indexOf(key) !== -1) return null;
  }

  const source = parsed.params.source;
  if (source !== undefined && source !== SOURCE_VALUE) return null;

  if (parsed.route === ROUTE_TX_NEW) {
    if (!keys.every((key) => TX_NEW_KEYS.indexOf(key) !== -1)) return null;
    const kind = parsed.params.kind as ShortcutKind | undefined;
    if (kind === undefined) return null;
    if (SHORTCUT_KINDS.indexOf(kind) === -1) return null;
    return {
      href: `/${ROUTE_TX_NEW}?kind=${kind}&source=${SOURCE_VALUE}`,
      kind,
      source: 'shortcut',
    };
  }

  // transactions: التركيز على البحث فقط
  if (!keys.every((key) => TX_SEARCH_KEYS.indexOf(key) !== -1)) return null;
  if (parsed.params.focus !== 'search') return null;
  return {
    href: `/${ROUTE_TRANSACTIONS}?focus=search&source=${SOURCE_VALUE}`,
    focusSearch: true,
    source: 'shortcut',
  };
}

/* ------------------------------------------------------------------ */
/* الاشتراك (يستهلكه `LockGate` بعد الفتح)                             */
/* ------------------------------------------------------------------ */

/**
 * مستمع تغيير: يُنادى عند التقاط وجهة جديدة أو عند استقرار توجيه الإقلاع.
 * يعيد دالة إلغاء. لا يرمي أبداً.
 */
export function subscribePendingShortcutRoute(listener: () => void): () => void {
  if (typeof listener !== 'function') return () => undefined;
  listeners = [...listeners, listener];
  return () => {
    listeners = listeners.filter((item) => item !== listener);
  };
}

function notifyListeners(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      // مستمع معطوب لا يعطّل البقية ولا يُسقط الالتقاط
    }
  }
}

/* ------------------------------------------------------------------ */
/* واجهة الالتقاط                                                      */
/* ------------------------------------------------------------------ */

/** true إن كان الرابط ينتمي إلى مخطط التطبيق ومسار معروف للاختصارات */
export function isShortcutUrl(url: string | null | undefined): boolean {
  return resolveShortcut(url) !== null;
}

/** خيارات الالتقاط — `initial` تعني «الرابط الأول عند إقلاع بارد» */
export interface CaptureShortcutOptions {
  /**
   * الرابط الأول الذي يقرأه `_layout` عبر `Linking.getInitialURL`.
   * يُحفظ دائماً: راوتر إكسبو قد يكون بدأ تنقّله ثم دهسه `router.replace`
   * الخاص بالإقلاع، والوجهة الحقيقية تبقى هنا فقط.
   */
  initial?: boolean;
}

/**
 * يلتقط رابط الاختصار ويخزّنه مؤقتاً في الذاكرة. يعيد الوجهة أو null.
 *
 * قاعدة مهمّة ضد تكرار الشاشات: إن كان التطبيق **مفتوحاً ومرئياً** وتوجيه
 * الإقلاع مستقراً، فراوتر إكسبو ينفّذ الرابط الدافئ بنفسه (مستمع `Linking`
 * الداخلي) — فلا نخزّنه كي لا يُدفع مرّة ثانية بعد لحظات فتظهر شاشتان
 * متطابقتان في المكدّس. الوجهة تُحفظ فقط إن كان هناك قفل/غطاء أو قبل استقرار
 * الإقلاع (وهي الحالة التي يعتمد فيها الاستئناف على `LockGate`).
 */
export function captureShortcutUrl(
  url: string | null | undefined,
  options?: CaptureShortcutOptions
): PendingShortcutRoute | null {
  const resolved = resolveShortcut(url);
  // رابط غير معروف: لا نمسّ وجهة معلّقة قائمة (لا نُسقطها بسبب رابط غريب)
  if (!resolved) return null;

  const route: PendingShortcutRoute = { ...resolved, capturedAt: Date.now() };
  const initial = options?.initial === true;
  if (!initial && appUnlocked && bootSettled) {
    // التطبيق مرئي: الراوتر هو من ينقّل هذا الرابط، ولا شيء معلّق عندنا
    return route;
  }

  pending = route;
  notifyListeners();
  return route;
}

/** الوجهة المعلّقة الحالية (أو null) — لا تستهلكها. */
export function getPendingShortcutRoute(): PendingShortcutRoute | null {
  return pending ? { ...pending } : null;
}

/** يُسقط الوجهة المعلّقة (بعد الاستهلاك أو عند الفشل). */
export function clearPendingShortcutRoute(): void {
  pending = null;
}

/* ------------------------------------------------------------------ */
/* حالة الفتح وتوجيه الإقلاع                                           */
/* ------------------------------------------------------------------ */

/**
 * يُعلن الغلاف أن التطبيق صار مفتوحاً فعلاً (بعد تثبيت حالة الفتح).
 * لا يفتح شيئاً بنفسه؛ مجرد بوابة للحاجز في `resumePendingShortcutRoute`.
 */
export function markAppUnlocked(): void {
  appUnlocked = true;
}

/** يُعيد تصفير حالة الفتح عند عودة القفل/الغطاء. */
export function markAppLocked(): void {
  appUnlocked = false;
}

/** هل التطبيق مفتوح الآن؟ (تشخيص/اختبار) */
export function isAppUnlocked(): boolean {
  return appUnlocked;
}

/**
 * يُسجّل مزوّد سياق الإقلاع (DB + عدد المستخدمين + الجاهزية) من الغلاف.
 * لا يُستدعى من شاشة؛ سببه أن `resumePendingShortcutRoute` بلا وسائط في العقد.
 */
export function registerShortcutBootContext(provider: BootContextProvider | null): void {
  bootContextProvider = typeof provider === 'function' ? provider : null;
}

/**
 * يُعلن أن توجيه الإقلاع (`router.replace(bootTarget(...))`) صدر فعلاً.
 * يُنادى من `src/app/_layout.tsx` بعد الاستدعاء مباشرةً، فيكون أي `push`
 * لاحق متأخراً عنه بالضرورة — وهذا هو جوهر حاجز السباق.
 */
export function markBootNavigationSettled(): void {
  bootSettled = true;
  notifyListeners();
}

/* ------------------------------------------------------------------ */
/* الاستئناف                                                          */
/* ------------------------------------------------------------------ */

/**
 * يُنفّذ الوجهة المعلّقة **بعد** نجاح القفل فقط.
 * ترتيب الشروط مقصود: مفتوح ← وجهة موجودة ← توجيه الإقلاع مستقر ← الوجهة
 * هي الرئيسية. يعيد true إن تنقّل فعلاً. لا يرمي أبداً.
 */
export async function resumePendingShortcutRoute(): Promise<boolean> {
  if (resuming) return false; // لا استئنافان متوازيان
  if (!appUnlocked) return false; // الجهاز مقفل: تبقى الوجهة معلّقة
  if (!bootSettled) return false; // لم يصدر توجيه الإقلاع بعد
  const route = pending;
  if (!route) return false; // لا شيء معلّق

  const context = bootContextProvider ? bootContextProvider() : null;
  if (!context || context.ready !== true) return false; // المتجر لم يجهز بعد

  resuming = true;
  try {
    // استيراد كسول مقصود: `boot` يجرّ طبقة التخزين، فلا نُدخلها في مسار
    // الالتقاط البارد ولا نُنشئ حلقة استيراد مع `_layout`.
    const { bootTarget } = await import('./boot');
    // حاجز السباق: لا نستأنف إلا إذا كان قرار الإقلاع نفسه هو الرئيسية
    if (bootTarget(context.db, context.profileCount) !== '/') return false;

    const href = route.href;
    // تُمسح قبل التنقّل: أي فشل لاحق لا يُنتج محاولة مكرّرة على نفس الرابط
    pending = null;
    try {
      router.push(href);
    } catch {
      // فشل التنقّل المتزامن: نُعيد الوجهة كي لا تضيع (ولا نرمي أبداً)
      pending = route;
      return false;
    }
    return true;
  } catch {
    return false;
  } finally {
    resuming = false;
  }
}

/** للاختبارات فقط: تصفير الحالة الداخلية بالكامل. */
export function __resetPendingShortcutForTests(): void {
  pending = null;
  appUnlocked = false;
  bootSettled = false;
  resuming = false;
  listeners = [];
  bootContextProvider = null;
}
