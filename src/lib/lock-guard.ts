import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * حارس بوابة القفل — منطق نقي بلا React (قابل للاختبار في Node).
 *
 * العطل الميداني المتكرر (أندرويد / MIUI / HyperOS):
 * نافذة البصمة النظامية `LocalAuthentication.authenticateAsync()` تُطلق أحداث `AppState`
 * انتقالية (`active → inactive → active`) عند فتحها وإغلاقها — وبعض أجهزة MIUI تُوصلها
 * **متأخرة** (٢–٣ ثوانٍ بعد نجاح التحقق). أي مستمع يعتبر هذه الأحداث "غياباً" ثم يرى
 * مدة خمول تنتهي بقفل جديد يعيد طلب البصمة → حلقة لا نهائية بلا فتح.
 *
 * الحل هنا ثلاث طبقات مستقلة، كل واحدة وحدها تكفي لكسر الحلقة:
 *  ١) فترة سماح `AUTH_GRACE_MS` = ٤ ثوانٍ تبدأ من **انتهاء** `authenticateAsync` (لا من
 *     بدايته)، وتُهمل خلالها كل أحداث `AppState` — لا إعادة قفل ولا تسجيل خمول.
 *  ٢) قاطع تيار (Circuit Breaker): لا تُشغَّل مصادقة تلقائية أكثر من مرة خلال
 *     `AUTO_TRIGGER_COOLDOWN_MS` = ١٠ ثوانٍ (يُحرَّر مبكراً فقط بخروج حقيقي تتجاوز
 *     مدته `AUTO_LOCK_MS`). فأي قفل غير متوقع داخل النافذة يعرض زر الفتح اليدوي فقط.
 *  ٣) جلسة على مستوى الوحدة (Singleton): نجاح الفتح يُسجَّل هنا خارج دورة حياة المكوّن،
 *     فلو أعاد MIUI تركيب `LockGate` (أو رمى خطأً في الشجرة) بعد النجاح، لن يُقفل التطبيق
 *     ولن تُطلب البصمة من جديد. تُصفَّر الجلسة فقط بقفل حقيقي بعد خمول فعلي أو تعطيل القفل.
 *
 * النتيجة: تكرار الحلقة مستحيل بنيوياً — لا يوجد مسار يُطلق أكثر من نافذة بصمة واحدة
 * كل ١٠ ثوانٍ مهما تكررت أحداث `AppState`.
 */

/** فترة السماح بعد انتهاء المصادقة — تُهمل خلالها أحداث AppState الانتقالية */
export const AUTH_GRACE_MS = 4000;

/** الحد الأدنى بين محاولتين تلقائيتين — قاطع التيار ضد أي حلقة */
export const AUTO_TRIGGER_COOLDOWN_MS = 10_000;

export interface AppStateEventInput {
  /** حالة التطبيق كما تصل من مستمع AppState */
  state: string;
  /** طابع زمني بالمللي ثانية (Date.now()) */
  now: number;
  /** هل القفل مفعّل أصلاً؟ (بلا تفعيل لا نراقب شيئاً) */
  enabled: boolean;
  /** مدة الخمول التي تستوجب القفل التلقائي */
  autoLockMs: number;
  /** هل هناك مصادقة جارية الآن؟ (isAuthenticatingRef.current) */
  authenticating: boolean;
  /** لحظة انتهاء آخر `authenticateAsync` (0 = لم تحدث) — تبدأ منها فترة السماح */
  authEndedAt: number;
  /** وقت آخر خروج حقيقي من التطبيق، أو null */
  backgroundedAt: number | null;
}

export interface AppStateEventDecision {
  /** true = تُهمل الحادثة كلياً (أثناء المصادقة أو في فترة السماح بعدها) */
  ignored: boolean;
  /** القيمة الجديدة لوقت الخروج (تبقى كما هي عند الإهمال) */
  backgroundedAt: number | null;
  /** true = يجب قفل التطبيق الآن (عودة بعد خمول فعلي طويل) */
  relock: boolean;
  /** true = قفل حقيقي بعد خمول فعلي ⇒ يُسمح بمحاولة تلقائية واحدة */
  realIdleLock: boolean;
}

/**
 * هل نحن داخل نافذة المصادقة (أثناءها أو خلال فترة السماح بعد انتهائها)؟
 * أي حدث AppState فيها ناتج عن نافذة البصمة النظامية، لا عن خروج المستخدم.
 * الفرق السالب (رجوع ساعة النظام للخلف) يُعتبر أيضاً داخل النافذة — احتياطاً من قفل خاطئ.
 */
export function isBiometricWindow(
  authenticating: boolean,
  authEndedAt: number,
  now: number,
  graceMs: number = AUTH_GRACE_MS
): boolean {
  if (authenticating) return true;
  if (!Number.isFinite(authEndedAt) || authEndedAt <= 0) return false;
  return now - authEndedAt < graceMs;
}

/** هل مضى على الخروج من التطبيق ما يكفي لإعادة القفل التلقائي؟ */
export function shouldRelockAfterReturn(
  backgroundedAt: number | null,
  now: number,
  autoLockMs: number
): boolean {
  if (backgroundedAt == null || !Number.isFinite(backgroundedAt)) return false;
  if (!Number.isFinite(autoLockMs) || autoLockMs <= 0) return false;
  return now - backgroundedAt > autoLockMs;
}

/**
 * القرار الوحيد لمستمع AppState — تستعمله البوابة كما هو، وتستعمله الاختبارات كذلك،
 * فلا يوجد منطق مكرّر بين الكود والاختبار.
 */
export function decideAppStateEvent(input: AppStateEventInput): AppStateEventDecision {
  const ignored: AppStateEventDecision = {
    ignored: true,
    backgroundedAt: input.backgroundedAt,
    relock: false,
    realIdleLock: false,
  };

  if (!input.enabled) return ignored;
  // الحارس الأساسي: لا إعادة قفل ولا تسجيل خمول خلال المصادقة وفترة السماح
  if (isBiometricWindow(input.authenticating, input.authEndedAt, input.now)) return ignored;

  if (input.state === 'active') {
    const relock = shouldRelockAfterReturn(input.backgroundedAt, input.now, input.autoLockMs);
    return {
      ignored: false,
      // العودة تُصفّر وقت الخروج دائماً، حتى لو لم تكفِ المدة للقفل
      backgroundedAt: null,
      relock,
      realIdleLock: relock,
    };
  }

  // inactive / background / unknown: نسجّل وقت الخروج فقط
  return { ignored: false, backgroundedAt: input.now, relock: false, realIdleLock: false };
}

/* ---------- ستارة الخصوصية: قرار العرض وحده، بمعزل تام عن قرار القفل ---------- */

/**
 * هل يجب إظهار ستارة الخصوصية الفورية في حالة `AppState` هذه؟
 *
 * ملاحظات تصميمية:
 *  - `inactive` قبل `background` على أندرويد/iOS: التغطية تبدأ من أول إشارة خروج،
 *    أي **قبل** أن يأخذ النظام لقطة شاشة لشريط المهام.
 *  - الستارة طبقة بصرية فقط: لا تُصفّر `backgroundedAt` ولا تُعيد القفل ولا تلمس
 *    فترة السماح الحيوية. لذلك **لا تُمرَّر عبر `isBiometricWindow`** — ظهورها
 *    أثناء نافذة البصمة النظامية مقصود ومطلوب (غطاء لا يُخفي شيئاً حساساً).
 *  - أي قيمة غير معروفة أو فاسدة (سلسلة فارغة، `undefined`، حالة مستقبلية جديدة
 *    في إصدار React Native أحدث) تُعطي `false`: لا نُغطّي واجهة قد تكون مرئية
 *    فعلاً بسبب حالة لم نعرفها. التغطية الزائدة الخاطئة أسوأ من غيابها لحظة.
 */
export function shouldShowPrivacyCover(appState: string): boolean {
  if (typeof appState !== 'string') return false;
  return appState === 'background' || appState === 'inactive';
}

/**
 * قاطع التيار: هل يُسمح بمحاولة تلقائية الآن؟
 * مرة واحدة فقط لكل قفل، وبفاصل لا يقل عن `AUTO_TRIGGER_COOLDOWN_MS` بين محاولتين.
 */
export function shouldAutoTrigger(
  autoTriggered: boolean,
  lastAutoTriggerAt: number,
  now: number,
  cooldownMs: number = AUTO_TRIGGER_COOLDOWN_MS
): boolean {
  if (autoTriggered) return false;
  if (lastAutoTriggerAt > 0 && now - lastAutoTriggerAt < cooldownMs) return false;
  return true;
}

/* ---------- جلسة على المستوى الوحدة: تنجو من إعادة تركيب المكوّن ---------- */

interface SessionGuard {
  /** تم فتح القفل في هذه الجلسة (منذ آخر قفل حقيقي) */
  unlocked: boolean;
  /** وقت آخر محاولة تلقائية — لقاطع التيار */
  lastAutoTriggerAt: number;
  /**
   * هل صُرفت المحاولة التلقائية في هذه العملية؟ يُصفَّر فقط بقفل حقيقي بعد خمول فعلي
   * أو عند إعادة تفعيل القفل. هذا هو الحارس القاطع: حتى لو أُعيد تركيب المكوّن مرات
   * لا تُفتح نافذة بصمة تلقائية ثانية.
   */
  autoAttempted: boolean;
}

const session: SessionGuard = { unlocked: false, lastAutoTriggerAt: 0, autoAttempted: false };

/**
 * 🔐 v3.9.1 — جلسة التحقق **على مستوى المستخدم النشِط** في الذاكرة (`RAM`) فقط.
 *
 * السبب: كان الفتح يُربط ضمنياً بالمكان الذي تفتح فيه البوابة. فتبديل المساحة داخل
 * نفس المستخدم — أو المرور بمساحة قفلها مطفأ ثم العودة لمساحة مقفولة — كان يُعيد
 * طلب البصمة/الوجه رغم أن المستخدم نفسه لم يتغيّر ولم يمرّ خمول فعلي.
 *
 * العقد:
 *  - `userId === null` = الجلسة أُثبتت قبل معرفة المستخدم (إقلاع بمستخدم واحد أو
 *    استرداد فتح) ⇒ تُعتبر صالحة لأي مستخدم حتى يُعرف مستخدم نشِط صراحةً.
 *  - تُصفَّر فوراً عند: قفل حقيقي بعد خمول، خروج التطبيق للخلفية، تبديل المستخدم،
 *    تعطيل القفل يدوياً. (`clearUserSession`)
 *  - **لا تُحفظ على القرص إطلاقاً** — لا مفتاح AsyncStorage لهذه الحالة.
 *  - منفصلة 100% عن رمز PIN: هذه الحالة تخصّ إثبات الحضور البيومتري فقط، ومسار
 *    PIN له عدّاده وحراسه. ولا تشترط وجود بصمة على الجهاز (Redmi Pad 2).
 */
interface UserSessionGuard {
  /** المستخدم الذي أُثبتت جلسته (null = أي مستخدم) */
  userId: string | null;
  /** هل الجلسة مفتوحة الآن؟ */
  unlocked: boolean;
  /** وقت الإثبات — للتشخيص والاختبار فقط */
  at: number;
}

let userSession: UserSessionGuard = { userId: null, unlocked: false, at: 0 };

/** هل القفل مفتوح في هذه الجلسة؟ (تُقرأ عند أول تركيب للمكوّن) */
export function isSessionUnlocked(): boolean {
  return session.unlocked;
}

/**
 * يُستدعى فور نجاح المصادقة — يجعل إعادة التركيب غير قادرة على إعادة القفل.
 * v3.9.1: يفتح أيضاً **جلسة المستخدم** في الذاكرة، ومع تمرير `userId` تُنسب
 * الجلسة لذلك المستخدم وحده (يُقرأ من `getActiveUser()` وقت الفتح).
 */
export function markSessionUnlocked(userId: string | null = null): void {
  session.unlocked = true;
  userSession = { userId: userId ?? null, unlocked: true, at: Date.now() };
}

/** يُستدعى عند قفل حقيقي (خمول فعلي) أو تعطيل القفل — يُعيد الحماية الكاملة */
export function markSessionLocked(): void {
  session.unlocked = false;
}

/* ---------- واجهة جلسة المستخدم (RAM فقط) ---------- */

/**
 * يفتح جلسة التحقق لمستخدم بعينه (أو لأي مستخدم عند `null`).
 * تُستدعى من نجاح البصمة/الوجه/الرمز بعد معرفة المستخدم النشِط.
 */
export function markUserSessionUnlocked(userId: string | null, now: number = Date.now()): void {
  userSession = { userId: userId ?? null, unlocked: true, at: now };
  session.unlocked = true;
}

/**
 * هل جلسة المستخدم المطلوب مفتوحة؟
 *  - لا جلسة ⇒ false.
 *  - جلسة بلا مستخدم (`null`) ⇒ true لأي مستخدم (أُثبتت قبل معرفة الهوية).
 *  - جلسة لمستخدم آخر ⇒ false (تبديل المستخدم يُصفّرها أصلاً).
 */
export function isUserSessionUnlocked(userId: string | null): boolean {
  if (!userSession.unlocked) return false;
  if (userSession.userId === null) return true;
  if (userId === null) return true;
  return userSession.userId === userId;
}

/** المستخدم المنسوبة إليه الجلسة الحالية — null يعني «أي مستخدم» أو لا جلسة */
export function getSessionUserId(): string | null {
  return userSession.userId;
}

/** وقت آخر إثبات حضور للمستخدم (0 = لا جلسة) — للتشخيص والاختبار */
export function getUserSessionUnlockedAt(): number {
  return userSession.unlocked ? userSession.at : 0;
}

/**
 * تصفير جلسة المستخدم فوراً. لا يمسّ مخزون مفاتيح الجلسة (`sessionKeyVault`)
 * ولا رمز PIN — حالة إثبات الحضور وحدها.
 */
export function clearUserSession(): void {
  userSession = { userId: null, unlocked: false, at: 0 };
  session.unlocked = false;
}

/** يُستدعى قبل إطلاق أي مصادقة تلقائية — يشغّل قاطع التيار ويصرف المحاولة الوحيدة */
export function noteAutoTrigger(now: number): void {
  session.lastAutoTriggerAt = now;
  session.autoAttempted = true;
}

export function getLastAutoTriggerAt(): number {
  return session.lastAutoTriggerAt;
}

/**
 * يُستدعى عند قفل حقيقي بعد خمول فعلي أو عند إعادة تفعيل القفل: يعيد تسليح
 * المحاولة التلقائية الواحدة. بدون هذا لا تُفتح نافذة بصمة تلقائية أبداً.
 */
export function armAutoAttempt(): void {
  session.autoAttempted = false;
}

/** هل صُرفت المحاولة التلقائية الوحيدة لهذه العملية؟ */
export function hasAutoAttempted(): boolean {
  return session.autoAttempted;
}

/**
 * هل يُسمح الآن بمحاولة تلقائية؟ يشترط ثلاثة شروط معاً:
 *  ١) لم تُصرف المحاولة التلقائية في هذه العملية (حتى لو أُعيد تركيب المكوّن).
 *  ٢) لم تُصرف لهذا القفل (autoTriggeredRef).
 *  ٣) مرّت `AUTO_TRIGGER_COOLDOWN_MS` على آخر محاولة تلقائية.
 */
export function canAutoPromptNow(autoTriggered: boolean, now: number): boolean {
  if (session.autoAttempted) return false;
  return shouldAutoTrigger(autoTriggered, session.lastAutoTriggerAt, now);
}

/**
 * كاشف عاصفة إعادة التصيير: إذا تجاوز عدد التصييرات الحدّ داخل النافذة الزمنية
 * فهناك حلقة تصيير — نُوقف كل شيء تلقائي ونعرض الزر اليدوي.
 */
export function shouldTripRenderStorm(
  renderTimes: number[],
  now: number,
  windowMs = 2000,
  limit = 40
): boolean {
  if (!Array.isArray(renderTimes)) return false;
  const recent = renderTimes.filter((at) => Number.isFinite(at) && now - at <= windowMs && now >= at);
  return recent.length > limit;
}

/** للاختبارات فقط: تصفير الجلسة بين الحالات */
export function __resetLockGuardSessionForTests(): void {
  session.unlocked = false;
  session.lastAutoTriggerAt = 0;
  session.autoAttempted = false;
  userSession = { userId: null, unlocked: false, at: 0 };
}

/* ---------- تحمّل إعادة إنشاء النشاط (Activity recreation) وإعادة تشغيل JS ---------- */

/**
 * ما يحدث على MIUI: نافذة البصمة قد تُسبب إعادة إنشاء `MainActivity`، فيُعاد تشغيل
 * JS بالكامل وتُمسح كل ذاكرة الوحدات (بما فيها حارس الجلسة أعلاه). النتيجة: إقلاع
 * بارد جديد يرى قفلاً مفعّلاً فيطلب البصمة من جديد → حلقة إقلاع.
 *
 * الحل: نُخزّن وقت آخر نجاح بصمة في AsyncStorage (مفتاح صغير مستقل عن قاعدة البيانات):
 *  - إن كان النجاح خلال `PERSISTENT_UNLOCK_MS` (١٥ ثانية) نفتح التطبيق بلا بصمة.
 *  - ونُسجّل كل إقلاع في نافذة `BOOT_LOOP_WINDOW_MS` (٢٠ ثانية): أكثر من إقلاعين
 *    خلالها = حلقة إقلاع ⇒ يُوقف التشغيل التلقائي للبصمة ويبقى الزر اليدوي فقط.
 * كله أفضل جهد: أي فشل في القراءة/الكتابة يعني "لا فتح مستمر" (السلوك الافتراضي الآمن).
 */

/** نافذة الفتح المستمر عبر إعادة تشغيل JS */
export const PERSISTENT_UNLOCK_MS = 15_000;
/** نافذة كشف حلقة الإقلاع */
export const BOOT_LOOP_WINDOW_MS = 20_000;
/** أكثر من هذا العدد من الإقلاعات داخل النافذة = حلقة */
export const BOOT_LOOP_THRESHOLD = 2;
/** مفتاح التخزين المحلي (صغير، بلا أي بيانات مالية) */
export const LOCK_STATE_KEY = 'mahfazati.lock.state.v1';

export interface PersistedLockState {
  /** وقت آخر نجاح مصادقة (0 = لا يوجد) */
  unlockedAt: number;
  /** أوقات الإقلاعات الأخيرة (مللي ثانية) */
  boots: number[];
}

export interface BootCheckResult {
  /** حلقة إقلاع: أوقف التشغيل التلقائي واعرض الزر اليدوي فقط */
  bootLoop: boolean;
  /** نجاح بصمة حديث: افتح بلا بصمة */
  unlockedRecently: boolean;
  unlockedAt: number;
  boots: number[];
}

function emptyLockState(): PersistedLockState {
  return { unlockedAt: 0, boots: [] };
}

/** هل نجاح البصمة حديث بما يكفي للفتح بلا مصادقة جديدة؟ (ساعة راجعة = غير حديث) */
export function isUnlockStillFresh(
  lastUnlockAt: number,
  now: number,
  windowMs: number = PERSISTENT_UNLOCK_MS
): boolean {
  if (!Number.isFinite(lastUnlockAt) || lastUnlockAt <= 0) return false;
  if (!Number.isFinite(windowMs) || windowMs <= 0) return false;
  const delta = now - lastUnlockAt;
  return delta >= 0 && delta < windowMs;
}

/** يبقي أوقات الإقلاع الواقعة داخل النافذة فقط (ويتجاهل القيم الفاسدة) */
export function pruneBootTimes(
  bootTimes: number[],
  now: number,
  windowMs: number = BOOT_LOOP_WINDOW_MS
): number[] {
  if (!Array.isArray(bootTimes)) return [];
  return bootTimes
    .filter((at) => Number.isFinite(at) && at <= now && now - at <= windowMs)
    .slice(-20);
}

/** هل عدد الإقلاعات داخل النافذة يتجاوز الحد؟ (أكثر من إقلاعين خلال ٢٠ ثانية) */
export function isBootLoop(
  bootTimes: number[],
  now: number,
  windowMs: number = BOOT_LOOP_WINDOW_MS,
  threshold: number = BOOT_LOOP_THRESHOLD
): boolean {
  return pruneBootTimes(bootTimes, now, windowMs).length > threshold;
}

function sanitizeLockState(raw: unknown): PersistedLockState {
  if (!raw || typeof raw !== 'object') return emptyLockState();
  const value = raw as Partial<PersistedLockState>;
  const unlockedAt = Number(value.unlockedAt);
  return {
    unlockedAt: Number.isFinite(unlockedAt) && unlockedAt > 0 ? unlockedAt : 0,
    boots: Array.isArray(value.boots) ? value.boots.map(Number).filter((n) => Number.isFinite(n)) : [],
  };
}

async function readLockState(): Promise<PersistedLockState> {
  try {
    const raw = await AsyncStorage.getItem(LOCK_STATE_KEY);
    if (!raw) return emptyLockState();
    return sanitizeLockState(JSON.parse(raw));
  } catch {
    return emptyLockState();
  }
}

async function writeLockState(state: PersistedLockState): Promise<void> {
  try {
    await AsyncStorage.setItem(LOCK_STATE_KEY, JSON.stringify(state));
  } catch {
    // فشل الكتابة لا يجوز أن يعطل الإقلاع — نرجع للسلوك الافتراضي الآمن
  }
}

/**
 * يُستدعى مرة واحدة عند إقلاع البوابة: يسجّل الإقلاع ويقرأ حالة الفتح المستمر.
 * هو الأساس الذي يجعل حلقة إعادة التشغيل مستحيلة بعد بصمة ناجحة.
 */
export async function registerBoot(now: number = Date.now()): Promise<BootCheckResult> {
  const state = await readLockState();
  const boots = [...pruneBootTimes(state.boots, now), now].slice(-20);
  const bootLoop = isBootLoop(boots, now);
  const unlockedRecently = isUnlockStillFresh(state.unlockedAt, now);
  await writeLockState({ unlockedAt: state.unlockedAt, boots });
  return { bootLoop, unlockedRecently, unlockedAt: state.unlockedAt, boots };
}

/** يُستدعى فور نجاح المصادقة: يفتح نافذة الفتح المستمر ويُصفّر عدّاد الإقلاعات */
export async function persistUnlock(now: number = Date.now()): Promise<void> {
  await writeLockState({ unlockedAt: now, boots: [] });
}

/** يُستدعى عند قفل حقيقي (خمول فعلي) أو تعطيل القفل: يُنهي الفتح المستمر */
export async function clearPersistedUnlock(): Promise<void> {
  await writeLockState({ unlockedAt: 0, boots: [] });
}

/** للاختبارات فقط: قراءة الحالة الخام */
export async function peekPersistedLockState(): Promise<PersistedLockState> {
  return readLockState();
}

/* ---------- توفّر القفل: الرمز (PIN) أولاً، والبصمة طبقة إضافية اختيارية ---------- */

export interface LockAvailabilityInput {
  /** هل الجهاز يملك بصمة (hasHardwareAsync) */
  biometricAvailable: boolean;
  /** هل توجد بصمة مسجّلة (isEnrolledAsync) */
  biometricEnrolled: boolean;
  /** هل رمز PIN مضبوط؟ */
  pinSet: boolean;
}

export interface LockAvailability {
  /** هل يجوز ضبط رمز PIN؟ — دائماً true على كل جهاز */
  canSetPin: boolean;
  /** هل يجوز تفعيل قفل التطبيق؟ — دائماً true على كل جهاز */
  canEnableLock: boolean;
  /** هل تُعرض البصمة كخيار ثانوي إضافي؟ (توفّرها وحدها يقرر) */
  biometricOffered: boolean;
}

/**
 * العقد النقي الوحيد لحساب «هل يمكن تأمين التطبيق؟» — يستعمله كود الإعدادات
 * وشاشة القفل والاختبارات، فلا يوجد شرط يدوي مكرّر على `biometric.enrolled`
 * أو `pinSet` في أي شاشة.
 *
 * لماذا `canSetPin` و`canEnableLock` ثابتتان على `true` دائماً (وهذا هو إصلاح
 * العطل الأمني/الوظيفي):
 *  - **البصمة طبقة إضافية اختيارية، لا شرط لوجود القفل.** جهاز بلا بصمة أصلاً
 *    (مثل Redmi Pad 2)، أو جهاز بصمته معطّلة/غير مسجّلة بتعطّل مؤقت في إعدادات
 *    النظام، يجب أن يبقى قادراً على تأمين تطبيقه برمز PIN. أي شرط يربط تفعيل
 *    القفل بـ`hasHardwareAsync`/`isEnrolledAsync` يجعل الحماية حكراً على أجهزة
 *    بعينها، ويدفع المستخدم إلى تعطيل القفل كلياً — وهذا أسوأ أمنياً من رمز
 *    ضعيف. رمز PIN مستقل تماماً عن العتاد: يعمل على كل جهاز.
 *  - `pinSet` لا يمنع التفعيل: تفعيل القفل بلا رمز بعد مسار صحيح (تفتح الإعدادات
 *    نموذج ضبط الرمز فوراً)، والحارس الأخير في شاشة القفل يفتح التطبيق بدل حبس
 *    المستخدم إن انتهى الأمر بلا أي وسيلة فتح.
 *  - `biometricOffered` هي **الوحيدة** التي تتأثر بتوفّر البصمة: بها وحدها يُعرض
 *    زر البصمة الثانوي في شاشة القفل وصفّها الاختياري في الإعدادات.
 * كل المدخلات تُعالَج كقيم منطقية صريحة: أي قيمة غير `true` تُعتبر `false`
 * (لا نُعلن توفّر بصمة بناءً على قيمة فاسدة أو `undefined`).
 */
export function computeLockAvailability(input: LockAvailabilityInput): LockAvailability {
  const available = input?.biometricAvailable === true;
  const enrolled = input?.biometricEnrolled === true;
  return {
    canSetPin: true,
    canEnableLock: true,
    biometricOffered: available && enrolled,
  };
}
