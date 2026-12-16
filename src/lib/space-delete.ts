/**
 * 🗑️ v4.0.0 / Phase 4B-8 — منطق حذف المساحة **الذرّي والنقي**.
 *
 * العطل الميداني (المعاينة الحيّة): مساحتان، إحداهما فرعية («البالا») والأولى
 * («مصروف شخصي»). بعد حذف الفرعية عاد التطبيق إلى `/onboarding` كأنه أول تشغيل
 * وضاعت البيانات من أمام المستخدم.
 *
 * سبب العطل الحقيقي: كانت الخطوات موزّعة على شاشة المساحات (`profiles.tsx`) —
 * تبديل ثم حذف ثم `reloadActiveProfile` — وكلٌّ منها ينشر حالة على المتجر في
 * لحظة مختلفة. وأسوأ لحظة هي التي يقرأ فيها `loadDB()` نطاق مساحة لا مفتاح
 * بيانات لها بعد (مساحة جديدة، أو مفتاح لم يُكتب)، فيرجع مخزوناً افتراضياً
 * `welcomed: false`؛ والشاشة الرئيسية ما زالت مركّبة تحت شاشة المساحات، فيرى
 * أثر التوجيه فيها `bootTarget(db) === '/onboarding'` فيقفز إلى الترحيب.
 *
 * الحلّ (هذا الملف): قرار نقي واحد يُحسب **قبل** أي كتابة، ثم تُنشر الحالة
 * الذرّية **مرة واحدة** في المتجر بعد اكتمال الحذف:
 *  - `planSpaceDelete`: من يبقى؟ ومن يصبح نشِطاً؟ وهل يبقى المستخدم داخل التطبيق؟
 *  - `settleDatabaseAfterDelete`: يفرض `welcomed: true` على المخزون الناتج ما دامت
 *    هناك مساحة واحدة على الأقل — فأي بيانات محلية قديمة (حتى التي تحمل
 *    `welcomed: false`) لا تعيد المستخدم إلى الترحيب بعد حذف مساحة فرعية.
 *  - `onboardingAllowedAfterLoad`: البوابة الوحيدة للتوجيه إلى `/onboarding`: لا
 *    ترحيب إلا إذا **لم تبقَ أي مساحة** **وبعد** اكتمال التحميل (`bootReady`).
 *
 * كل الدوال هنا نقية (بلا تخزين ولا React) — تُختبر مباشرة في `__tests__`.
 */

import type { DB } from './types';
import type { ProfileMeta } from './profiles';

/** نتيجة قرار الحذف: كل ما تحتاجه الشاشة والمتجر لتنفيذ خطوة واحدة ذرّية */
export interface SpaceDeletePlan {
  /** المساحات المتبقية بعد الحذف (بلا المحذوفة، وبنفس ترتيب الفهرس) */
  remaining: ProfileMeta[];
  /** عدد المساحات المتبقية */
  remainingCount: number;
  /** المساحة التي يجب أن تصبح نشِطة — `null` فقط عندما لا تبقى أي مساحة */
  nextActiveId: string | null;
  /** هل يبقى المستخدم داخل التطبيق (لا ترحيب)؟ */
  stayInApp: boolean;
  /**
   * قيمة علم الترحيب التي تُفرض على المخزون الناتج.
   * `true` ما دامت هناك مساحة متبقية: المستخدم غادر الترحيب منذ زمن، وحذف مساحة
   * فرعية ليس أول تشغيل. `false` فقط عندما تصبح القائمة فارغة (ترحيب حقيقي).
   */
  welcomed: boolean;
  /** وجهة ما بعد الحذف — قرار واحد لا يختلف بين شاشة وأخرى */
  target: '/' | '/onboarding';
}

/**
 * يحسب نتيجة حذف مساحة من فهرس المساحات:
 *  - النشِطة تبقى نشِطة إن كانت من المتبقي، وإلا فتصبح **أول** مساحة متبقية.
 *  - القائمة الفارغة وحدها تعني `nextActiveId: null` ووجهة الترحيب.
 * لا يقرأ ولا يكتب أي تخزين، ولا يرمي على مدخلات غير صالحة.
 */
export function planSpaceDelete(
  profiles: readonly ProfileMeta[] | null | undefined,
  activeId: string | null | undefined,
  victimId: string
): SpaceDeletePlan {
  const list = Array.isArray(profiles) ? profiles : [];
  const remaining = list.filter((profile) => profile && profile.id !== victimId);
  if (remaining.length === 0) {
    return {
      remaining: [],
      remainingCount: 0,
      nextActiveId: null,
      stayInApp: false,
      welcomed: false,
      target: '/onboarding',
    };
  }
  const stillThere = !!activeId && remaining.some((profile) => profile.id === activeId);
  return {
    remaining,
    remainingCount: remaining.length,
    nextActiveId: stillThere ? (activeId as string) : remaining[0].id,
    stayInApp: true,
    welcomed: true,
    target: '/',
  };
}

/**
 * يطبّق قرار الحذف على المخزون المحمَّل: يفرض `welcomed` الصحيح **مرة واحدة**
 * داخل كائن جديد (لا تعديل في المكان)، فتُنشر الحالة في المتجر دفعةً واحدة.
 *
 * `db` هنا قد يكون مخزوناً افتراضياً (`welcomed: false`) قرأه `loadDB` لنطاق
 * لحظي — ولهذا يُفرض العلم من القرار لا من المخزون.
 */
export function settleDatabaseAfterDelete(db: DB, plan: SpaceDeletePlan): DB {
  if (!plan.stayInApp) return db;
  if (db.settings.welcomed === true) return db;
  return { ...db, settings: { ...db.settings, welcomed: true } };
}

/**
 * 🚪 البوابة الوحيدة للتوجيه إلى `/onboarding` (تُستعمل في الشاشة الرئيسية):
 *  - `bootReady === false` (تحميل/تبديل مساحة جارٍ) ⇒ **لا توجيه إطلاقاً**.
 *  - مساحة واحدة موجودة ⇒ **لا ترحيب** مهما قال العلم (حماية من بيانات قديمة).
 *  - صفر مساحات وعلم `welcomed` غير مرفوع ⇒ ترحيب.
 */
export function onboardingAllowedAfterLoad(
  settingsWelcomed: boolean,
  profileCount: number,
  bootReady: boolean
): boolean {
  if (!bootReady) return false;
  if (profileCount > 0) return false;
  return settingsWelcomed !== true;
}
