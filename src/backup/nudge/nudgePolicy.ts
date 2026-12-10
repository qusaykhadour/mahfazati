/**
 * سياسة تنبيه النسخ الاحتياطي (Backup Nudge Policy) — WS-C
 *
 * دالة نقية حتمية 100%: لا IO، ولا قراءة لتاريخ النظام مباشرة — كل المدخلات
 * (حالة NudgeState من العقود + العدّادات + الصحة) تدخل كوسيط، والآن يدخل
 * كوسيط رقمي. نفس المدخل ⇒ نفس المخرج دائماً، فتُختبر الجدولة الكاملة
 * بلا أي mocking.
 *
 * قواعد التفعيل (أي واحدة تكفي):
 *  ١) `>= 15` حركة جديدة منذ آخر تذكير.
 *  ٢) `>= 7` أيام منذ آخر تصدير **متحقَّق منه**.
 *  ٣) عدم وجود أي نسخة مع وجود سجلات (أخطر الحالات: بيانات بلا حماية).
 *
 * التراجع التصاعدي (Backoff) بعد كل تجاهل/إغلاق: ٣ ← ٧ ← ١٤ يوماً (سقف).
 *
 * بوابات تمنع الإظهار قبل فحص التريغر:
 *  - `snoozedUntil` فعّال ⇒ لا إظهار.
 *  - الإظهار مرة واحدة في الجلسة (`shownThisSession`) ⇒ لا إظهار ثانٍ.
 *  - صحة SAF (`safHealthy` = exists && canWrite عبر طبقة النقل الحقنية)
 *    ⇒ تذكير قابل للتنفيذ لا يُعرض إذا كان المجلد غير قابل للكتابة.
 */

import type { NudgeState, UnixMs } from '../../core/contracts';

/** عدد الحركات الجديدة الذي يفعّل التذكير */
export const NUDGE_MOVES_THRESHOLD = 15;
/** عدد الأيام منذ آخر تصدير متحقَّق منه الذي يفعّل التذكير */
export const NUDGE_DAYS_THRESHOLD = 7;
/** جدول التراجع التصاعدي بالأيام بعد التجاهل/الإغلاق المتكرر (سقفه ١٤) */
export const NUDGE_BACKOFF_DAYS: readonly number[] = [3, 7, 14];
/** ملي ثانية في اليوم — ثابت داخلي لكل حساب المدة (مُصدَّر لتوحيد الحساب في الطبقات) */
export const MS_PER_DAY = 86_400_000;

/** سبب التفعيل — واحد فقط يُبلّغ لو تعددت المستحقات */
export type NudgeTriggerReason =
  /** >= ١٥ حركة جديدة منذ آخر تذكير */
  | 'moves-threshold'
  /** >= ٧ أيام منذ آخر تصدير متحقَّق منه */
  | 'days-threshold'
  /** لا أي نسخة مع وجود سجلات */
  | 'no-backup-with-records';

/** سبب عدم الإظهار (عند show=false) */
export type NudgeHoldReason =
  | 'snoozed'
  | 'shown-this-session'
  | 'saf-unavailable'
  | 'backoff'
  | 'not-due';

/** عدّادات الجلسة التي تُحسب خارج الوحدة وتُدخل كوسيط */
export interface NudgeCounters {
  /** عدد الحركات الجديدة منذ آخر تذكير */
  newMovesSinceLastNudge: number;
  /** أيام منذ آخر تصدير متحقَّق منه — null = لم يُصدَّر شيء متحقَّق منه أبداً */
  daysSinceLastVerifiedExport: number | null;
  /** هل توجد أي نسخة متحقَّق منها لهذه المساحة؟ */
  hasAnyVerifiedExport: boolean;
  /** هل توجد سجلات مالية تستحق الحماية؟ */
  hasRecords: boolean;
  /** نتيجة فحص صحة SAF قبل الإظهار (exists && canWrite) */
  safHealthy: boolean;
  /** هل أُظهر التذكير مرة في هذه الجلسة؟ */
  shownThisSession: boolean;
}

/** مدخل القرار: حالة التذكير المخزنة + عدّادات الجلسة */
export type NudgeInput = NudgeState & NudgeCounters;

/** مخرج القرار — حتمي وقابل للفحص حرفياً */
export interface NudgeDecision {
  /** هل يُظهر التذكير الآن؟ */
  show: boolean;
  /** سبب التفعيل إن show=true، أو سبب التوقف إن show=false */
  reason: NudgeTriggerReason | NudgeHoldReason;
  /**
   * أيام الانتظار التالية بعد الإظهار الجاري إن تُجاهل المستخدم
   * (للاستدعاء لجدولة التذكير القادم — ليست شرط إظهار هنا).
   */
  nextBackoffDays: number;
}

/**
 * مدة التراجع بعد `dismissCount` تجاهل: ٣ ← ٧ ← ١٤ (سقف).
 * الصفر تجاهل = لا انتظار (أول تذكير لا يحجبه backoff).
 */
export function backoffDaysFor(dismissCount: number): number {
  const count = Number.isFinite(dismissCount) && dismissCount > 0 ? Math.floor(dismissCount) : 0;
  if (count === 0) return 0;
  const index = Math.min(count - 1, NUDGE_BACKOFF_DAYS.length - 1);
  return NUDGE_BACKOFF_DAYS[index];
}

/**
 * قرار التذكير — الدالة النقية الوحيدة المصدّرة.
 * ترتيب البوابات مقصود: snooze ⇒ الجلسة ⇒ صحة SAF ⇒ backoff ⇒ التريغرات.
 */
export function decideNudge(input: NudgeInput, now: UnixMs): NudgeDecision {
  const nextBackoffDays = backoffDaysFor(input.dismissCount + 1);

  // ١) تأجيل صريح من المستخدم ما زال سارياً
  if (input.snoozedUntil !== null && input.snoozedUntil > now) {
    return { show: false, reason: 'snoozed', nextBackoffDays };
  }

  // ٢) مرة واحدة في الجلسة — لا إزعاج متكرر بعد الإغلاق
  if (input.shownThisSession) {
    return { show: false, reason: 'shown-this-session', nextBackoffDays };
  }

  // ٣) تذكير قابل للتنفيذ لا معنى له إذا كان المجلد غير قابل للكتابة
  if (!input.safHealthy) {
    return { show: false, reason: 'saf-unavailable', nextBackoffDays };
  }

  // ٤) التراجع التصاعدي: بعد كل تجاهل يُحجب الإظهار لمدة الجدول
  if (input.lastShownAt !== null && input.dismissCount > 0) {
    const elapsedDays = Math.floor((now - input.lastShownAt) / MS_PER_DAY);
    if (elapsedDays < backoffDaysFor(input.dismissCount)) {
      return { show: false, reason: 'backoff', nextBackoffDays };
    }
  }

  // ٥) التريغرات — الأخطر فالأخطر
  if (!input.hasAnyVerifiedExport && input.hasRecords) {
    return { show: true, reason: 'no-backup-with-records', nextBackoffDays };
  }
  if (
    input.daysSinceLastVerifiedExport !== null &&
    input.daysSinceLastVerifiedExport >= NUDGE_DAYS_THRESHOLD
  ) {
    return { show: true, reason: 'days-threshold', nextBackoffDays };
  }
  if (input.newMovesSinceLastNudge >= NUDGE_MOVES_THRESHOLD) {
    return { show: true, reason: 'moves-threshold', nextBackoffDays };
  }

  return { show: false, reason: 'not-due', nextBackoffDays };
}

/* ==================== انتقالات الحالة النقية (للاستدعاء بعد القرار) ==================== */

/** حالة تذكير فارغة — بداية كل مساحة */
export function emptyNudgeState(): NudgeState {
  return { lastShownAt: null, dismissCount: 0, snoozedUntil: null };
}

/** بعد إظهار التذكير: يُسجَّل وقت الإظهار ويُصفَّر التأجيل (القرار اتُّخذ) */
export function nextNudgeStateAfterShown(state: NudgeState, now: UnixMs): NudgeState {
  return { ...state, lastShownAt: now, snoozedUntil: null };
}

/** بعد تجاهل/إغلاق المستخدم: يزداد العدّاد فيطول انتظار التالي (3←7←14) */
export function nextNudgeStateAfterDismissed(state: NudgeState, now: UnixMs): NudgeState {
  return { ...state, lastShownAt: now, dismissCount: state.dismissCount + 1, snoozedUntil: null };
}

/** بعد تأجيل صريح: يخزَّن وقت نهاية السكون (غداً/أسبوع) ولا يُغيَّر العدّاد */
export function nextNudgeStateAfterSnoozed(
  state: NudgeState,
  now: UnixMs,
  snoozedUntil: UnixMs
): NudgeState {
  return { ...state, snoozedUntil };
}
