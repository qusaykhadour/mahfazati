/**
 * حارس بوابة القفل — منطق نقي بلا React وبلا وحدات أصلية (قابل للاختبار في Node).
 *
 * سبب وجوده (عطل ميداني على أندرويد / MIUI / HyperOS):
 * نافذة البصمة النظامية `LocalAuthentication.authenticateAsync()` تُطلق على الجهاز
 * أحداث `AppState` انتقالية (`active → inactive → active`) عند فتحها وإغلاقها.
 * مستمع `AppState` في بوابة القفل كان يعتبر هذا الانتقال "غياباً" ثم يرى مدة الغياب
 * طويلة فيعيد `locked = true` ويستدعي البصمة من جديد → حلقة لا نهائية بلا فتح.
 *
 * الحل: كل قرارات المستمع تُتخذ هنا، بقواعد صريحة:
 *  ١) أثناء المصادقة وما بعد نجاحها بفترة سماح `AUTH_GRACE_MS` تُهمَل أحداث AppState
 *     كلياً: لا إعادة قفل، ولا تسجيل وقت خمول (فلا يُحسب غياب وهمي).
 *  ٢) بعد انتهاء النافذة، يعود السلوك الطبيعي: الخروج يسجّل وقت الغياب، والعودة
 *     بعد أكثر من `AUTO_LOCK_MS` تُعيد القفل.
 *  ٣) إعادة القفل الحقيقية بعد خمول فعلي هي وحدها التي تسمح بمحاولة بصمة تلقائية
 *     واحدة (`clearAutoTriggered`)، فلا تتكرر النافذة عند كل إعادة تصيير.
 */

/** فترة السماح بعد نجاح المصادقة — تُهمل خلالها أحداث AppState الانتقالية */
export const AUTH_GRACE_MS = 2000;

export interface AppStateEventInput {
  /** حالة التطبيق كما تصل من مستمع AppState */
  state: string;
  /** طابع زمني بالمللي ثانية (Date.now()) */
  now: number;
  /** هل القفل مفعّل أصلاً؟ (بلا تفعيل لا نراقب شيئاً) */
  enabled: boolean;
  /** مدة الغياب التي تستوجب القفل التلقائي */
  autoLockMs: number;
  /** هل هناك مصادقة جارية الآن؟ (isAuthenticatingRef.current) */
  authenticating: boolean;
  /** وقت آخر نجاح مصادقة (0 = لم يحدث) — lastAuthSuccessAtRef.current */
  lastAuthSuccessAt: number;
  /** وقت آخر خروج من التطبيق، أو null */
  lastAwayAt: number | null;
}

export interface AppStateEventDecision {
  /** true = تُهمل الحادثة كلياً (نافذة بصمة أو فترة سماح بعدها) */
  ignored: boolean;
  /** القيمة الجديدة لوقت الغياب (تبقى كما هي عند الإهمال) */
  lastAwayAt: number | null;
  /** true = يجب قفل التطبيق الآن (عودة بعد غياب طويل) */
  relock: boolean;
  /** true = قفل حقيقي بعد خمول فعلي ⇒ يُسمح بمحاولة بصمة تلقائية واحدة */
  clearAutoTriggered: boolean;
}

/**
 * هل نحن داخل نافذة المصادقة (أثناءها أو في فترة السماح بعد نجاحها)؟
 * أي حدث AppState في هذه النافذة ناتج عن نافذة البصمة النظامية نفسها، لا عن المستخدم.
 * ملاحظة: الفرق السالب (رجوع ساعة النظام للخلف) يُعتبر أيضاً داخل النافذة — احتياطاً
 * من إعادة القفل الخاطئ بعد تعديل وقت الجهاز.
 */
export function isBiometricWindow(
  authenticating: boolean,
  lastAuthSuccessAt: number,
  now: number
): boolean {
  if (authenticating) return true;
  if (!Number.isFinite(lastAuthSuccessAt) || lastAuthSuccessAt <= 0) return false;
  return now - lastAuthSuccessAt < AUTH_GRACE_MS;
}

/** هل مضى على الخروج من التطبيق ما يكفي لإعادة القفل التلقائي؟ */
export function shouldRelockAfterReturn(
  lastAwayAt: number | null,
  now: number,
  autoLockMs: number
): boolean {
  if (lastAwayAt == null || !Number.isFinite(lastAwayAt)) return false;
  if (!Number.isFinite(autoLockMs) || autoLockMs <= 0) return false;
  return now - lastAwayAt > autoLockMs;
}

/**
 * القرار الوحيد لمستمع AppState — تستعمله البوابة كما هو، وتستعمله الاختبارات كذلك،
 * فلا يوجد منطق مكرّر بين الكود والاختبار.
 */
export function decideAppStateEvent(input: AppStateEventInput): AppStateEventDecision {
  const ignored: AppStateEventDecision = {
    ignored: true,
    lastAwayAt: input.lastAwayAt,
    relock: false,
    clearAutoTriggered: false,
  };

  if (!input.enabled) return ignored;
  // الحارس الأساسي: لا إعادة قفل ولا تسجيل خمول خلال نافذة المصادقة وفترة السماح
  if (isBiometricWindow(input.authenticating, input.lastAuthSuccessAt, input.now)) return ignored;

  if (input.state === 'active') {
    const relock = shouldRelockAfterReturn(input.lastAwayAt, input.now, input.autoLockMs);
    return {
      ignored: false,
      // العودة تُصفّر وقت الغياب في كل الأحوال، حتى لو لم يكفِ للقفل
      lastAwayAt: null,
      relock,
      clearAutoTriggered: relock,
    };
  }

  // inactive / background / unknown: نسجّل وقت الخروج فقط
  return { ignored: false, lastAwayAt: input.now, relock: false, clearAutoTriggered: false };
}
