/**
 * أسماء البيانات الافتراضية مترجمةً بحسب المعرّف — عربي/إنجليزي.
 *
 * المشكلة التي يحلّها هذا الملف: `src/lib/storage.ts` تُنشئ الحسابات والتصنيفات
 * الافتراضية بأسماء عربية صُلبة (`نقداً`، `طعام`، …) لأن `defaultDB()` و
 * `DEFAULT_CATEGORIES` تعملان قبل معرفة لغة المستخدم، والقيمة تُخزَّن كما هي.
 * فبدون ترجمة وقت العرض كان مستخدم الواجهة الإنجليزية يرى نصاً عربياً.
 *
 * القرار: **لا تُعدَّل البيانات المخزّنة** ولا معرّفاتها ولا أسماؤها — الترجمة
 * تحدث وقت العرض فقط، عبر الدالتين هنا. لذلك:
 *  - بيانات المستخدم القائم تبقى كما هي حرفياً (صفر ترحيل، صفر فقد).
 *  - اسم عدّله المستخدم (أو أنشأه) لا يُترجم أبداً: `isUntouchedDefault` تحكم أولاً.
 *  - `defaultDB()` تبقى عربية كما هي — لا تغيير في التخزين.
 *
 * تُستهلك من الشاشات فقط (مثال: `src/app/index.tsx`)، وتحقّق البوابة يعتمد على
 * التوقيعين الحرفيين أدناه، فلا تُغيَّر أسماؤهما ولا معاملاتهما.
 */

/** زوج الترجمة لاسم افتراضي واحد */
interface DefaultNamePair {
  /** الاسم العربي المخزَّن فعلاً في `storage.ts` */
  ar: string;
  /** الترجمة الإنجليزية المعروضة في الواجهة الإنجليزية */
  en: string;
}

/**
 * خريطة كاملة لكل حساب وتصنيف افتراضي موجود فعلاً في `src/lib/storage.ts`.
 * أي معرّف يُضاف هناك يجب أن يُضاف هنا، وإلا عرضت الواجهة الإنجليزية اسمه العربي.
 * (المصدر: `defaultDB()` للحسابات، و`DEFAULT_CATEGORIES` للتصنيفات.)
 */
const DEFAULT_NAMES: Readonly<Record<string, DefaultNamePair>> = {
  // ── الحسابات الافتراضية (defaultDB) ──────────────────────────
  'acc-cash': { ar: 'نقداً', en: 'Cash' },
  'acc-cash-usd': { ar: 'نقداً دولار', en: 'Cash USD' },

  // ── تصنيفات المصروف (DEFAULT_CATEGORIES) ─────────────────────
  'cat-food': { ar: 'طعام', en: 'Food' },
  'cat-transport': { ar: 'مواصلات', en: 'Transport' },
  'cat-bills': { ar: 'فواتير', en: 'Bills' },
  'cat-home': { ar: 'منزل', en: 'Home' },
  'cat-health': { ar: 'صحة', en: 'Health' },
  'cat-study': { ar: 'تعليم', en: 'Education' },
  'cat-shopping': { ar: 'تسوق', en: 'Shopping' },
  'cat-fun': { ar: 'ترفيه', en: 'Entertainment' },
  'cat-other': { ar: 'أخرى', en: 'Other' },

  // ── تصنيفات الدخل (DEFAULT_CATEGORIES) ───────────────────────
  'cat-salary': { ar: 'راتب', en: 'Salary' },
  'cat-freelance': { ar: 'عمل حر', en: 'Freelance' },
  'cat-gift': { ar: 'هدية', en: 'Gift' },
  'cat-other-in': { ar: 'أخرى', en: 'Other' },
};

/**
 * توحيد الاسم للمقارنة: بلا حساسية لحالة الأحرف ولا للمسافات الزائدة.
 * يُطبَّع كذلك الشكل اليونيكودي (ألف مركّبة/مفككة) إن كان `normalize` متاحاً،
 * فـ«نقداً» المكتوبة بشكلين مختلفين تُعدّان الاسم الافتراضي نفسه.
 */
function normalizeName(value: string): string {
  let text = typeof value === 'string' ? value : '';
  if (typeof text.normalize === 'function') {
    try {
      text = text.normalize('NFC');
    } catch {
      // منصّة بلا دعم يونيكود كامل: نكمل بالمقارنة النصية العادية
    }
  }
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * قراءة آمنة من الخريطة: `hasOwnProperty` تمنع مفاتيح `Object.prototype`
 * (مثل `constructor`/`toString`) أن تُعامَل كمعرّف افتراضي معروف.
 */
function lookupPair(id: string): DefaultNamePair | undefined {
  if (typeof id !== 'string') return undefined;
  return Object.prototype.hasOwnProperty.call(DEFAULT_NAMES, id) ? DEFAULT_NAMES[id] : undefined;
}

/**
 * الاسم المعروض لمعرّف افتراضي.
 *
 * - معرّف مجهول (اسم اختاره المستخدم أو تصنيف مخصّص) ⇒ `fallback` كما هو.
 * - اسم عدّله المستخدم عن الافتراضي ⇒ `fallback` كما هو (لا نفقد اسمه أبداً).
 * - غير ذلك ⇒ الترجمة: الإنجليزية عند `locale === 'en'`، والعربية لبقية اللغات.
 */
export function localizeDefaultName(id: string, fallback: string, locale: string): string {
  const names = lookupPair(id);
  if (!names) return fallback;
  if (!isUntouchedDefault(id, fallback)) return fallback;
  return locale === 'en' ? names.en : names.ar;
}

/**
 * هل هذا اسم افتراضي لم يعدّله المستخدم؟ (حتى لا نُترجم اسماً اختاره المستخدم)
 *
 * `true` فقط إذا كان `name` يساوي أحد الاسمين المعروفين للمعرّف نفسه (عربي أو
 * إنجليزي)، بلا حساسية لحالة الأحرف أو المسافات الزائدة. اسم فارغ أو معرّف مجهول
 * أو اسم معدَّل ⇒ `false`.
 */
export function isUntouchedDefault(id: string, name: string): boolean {
  const names = lookupPair(id);
  if (!names) return false;
  const target = normalizeName(name);
  if (!target) return false;
  return target === normalizeName(names.ar) || target === normalizeName(names.en);
}

/**
 * 🔷 Phase 4B-8 — أسماء افتراضية **إنجليزية قديمة** في طبقة المستخدم/المساحة.
 *
 * المستخدم/المساحة ليسا في `defaultDB()` بل في فهرس `profiles.ts`، ولهذا لم
 * تشملهما خريطة `DEFAULT_NAMES`. الترحيل القديم كان يكتب «User» و«User 1»
 * و«Personal spending»، فتظهر لاتينية في واجهة عربية (عطل لقطة المساحات).
 *
 * القرار: لا نُعدّل التخزين (صفر هجرة وصفر فقد)، بل نطوّع **العرض** فقط:
 *  - `User` / `User 1`  ⇒ «المستخدم الرئيسي» (و`My account` بالإنجليزية)
 *  - `Personal spending` ⇒ «مصروف شخصي» (`Personal spending` بالإنجليزية)
 *  - `Space` / `Space 1` ⇒ «مصروف شخصي» (`Space` بالإنجليزية)
 * أي اسم عدّله المستخدم (ليس واحداً من هذه) يُعاد كما هو حرفياً.
 */
const LEGACY_DEFAULT_NAMES: Readonly<Record<string, DefaultNamePair>> = {
  'my account': { ar: 'المستخدم الرئيسي', en: 'My account' },
  user: { ar: 'المستخدم الرئيسي', en: 'My account' },
  'user 1': { ar: 'المستخدم الرئيسي', en: 'My account' },
  'personal spending': { ar: 'مصروف شخصي', en: 'Personal spending' },
  space: { ar: 'مصروف شخصي', en: 'Space' },
  'space 1': { ar: 'مصروف شخصي', en: 'Space' },
};

/** الاسم الوحيد المعروض لمستخدم/مساحة بعد تطويع الأسماء الافتراضية الإنجليزية القديمة */
export function localizeLegacyName(name: string, locale: string): string {
  if (typeof name !== 'string' || !name.trim()) return name;
  const pair = LEGACY_DEFAULT_NAMES[normalizeName(name)];
  if (!pair) return name;
  return locale === 'en' ? pair.en : pair.ar;
}
