/**
 * حارس بوابة القفل — منطق نقي بلا React وبلا وحدات أصلية (قابل للاختبار في Node).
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

/* ---------- جلسة على مستوى الوحدة: تنجو من إعادة تركيب المكوّن ---------- */

interface SessionGuard {
  /** تم فتح القفل في هذه الجلسة (منذ آخر قفل حقيقي) */
  unlocked: boolean;
  /** وقت آخر محاولة تلقائية — لقاطع التيار */
  lastAutoTriggerAt: number;
}

const session: SessionGuard = { unlocked: false, lastAutoTriggerAt: 0 };

/** هل القفل مفتوح في هذه الجلسة؟ (تُقرأ عند أول تركيب للمكوّن) */
export function isSessionUnlocked(): boolean {
  return session.unlocked;
}

/** يُستدعى فور نجاح المصادقة — يجعل إعادة التركيب غير قادرة على إعادة القفل */
export function markSessionUnlocked(): void {
  session.unlocked = true;
}

/** يُستدعى عند قفل حقيقي (خمول فعلي) أو تعطيل القفل — يُعيد الحماية الكاملة */
export function markSessionLocked(): void {
  session.unlocked = false;
}

/** يُستدعى قبل إطلاق أي مصادقة تلقائية — يشغّل قاطع التيار */
export function noteAutoTrigger(now: number): void {
  session.lastAutoTriggerAt = now;
}

export function getLastAutoTriggerAt(): number {
  return session.lastAutoTriggerAt;
}

/** هل يُسمح الآن بمحاولة تلقائية؟ (يقرأ وقت آخر محاولة من الجلسة) */
export function canAutoPromptNow(autoTriggered: boolean, now: number): boolean {
  return shouldAutoTrigger(autoTriggered, session.lastAutoTriggerAt, now);
}

/** للاختبارات فقط: تصفير الجلسة بين الحالات */
export function __resetLockGuardSessionForTests(): void {
  session.unlocked = false;
  session.lastAutoTriggerAt = 0;
}
