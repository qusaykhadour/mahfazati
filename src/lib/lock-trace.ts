/**
 * سجل تشخيصي مرئي للقفل (Diagnostic Trace).
 *
 * مشكلة ميدانية: على MIUI، بعد نجاح البصمة، كان التطبيق يعود لطلب البصمة كل عدة ثوانٍ
 * ولا نعرف هل السبب أحداث `AppState` أو إعادة تركيب الشجرة أو إعادة إنشاء النشاط
 * (Activity recreation) التي تُعيد تشغيل JS بالكامل وتمسح ذاكرة الوحدات.
 *
 * الحل: حلقة ذاكرة صغيرة (آخر ١٢ حدثاً) تُعرض داخل شاشة القفل آخر ٦ أحداث منها
 * بوقتها — فيرى المستخدم على هاتفه بالعين المجردة ماذا يحدث. لا تُكتب على القرص
 * ولا تُرسل لأي جهة، وتُصفَّر مع إعادة تشغيل العملية.
 */

/** أقصى عدد أحداث محفوظة في الذاكرة */
const MAX_EVENTS = 12;

export interface LockTraceEvent {
  at: number;
  label: string;
}

const events: LockTraceEvent[] = [];
const listeners = new Set<() => void>();

/** يسجّل حدثاً في السجل — آمن للاستدعاء من أي مكان، لا يرمي أبداً */
export function trace(label: string, now: number = Date.now()): void {
  try {
    events.push({ at: now, label });
    if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // مشترك معطوب لا يعطل بقية المشتركين
      }
    }
  } catch {
    // السجل أداة تشخيص — لا يجوز أن يعطل التطبيق
  }
}

/** آخر الأحداث (الأحدث في النهاية) */
export function getTrace(limit = 6): LockTraceEvent[] {
  if (!Number.isFinite(limit) || limit <= 0) return [];
  return events.slice(-Math.min(limit, MAX_EVENTS));
}

/** اشتراك في تحديث السجل (لإعادة تصيير الصندوق) */
export function subscribeTrace(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function pad(value: number, size = 2): string {
  return String(value).padStart(size, '0');
}

/** توقيت مقروء: ساعة:دقيقة:ثانية.ملي */
export function formatTraceTime(at: number): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(
    date.getMilliseconds(),
    3
  )}`;
}

/** للاختبارات فقط */
export function __resetTraceForTests(): void {
  events.length = 0;
  listeners.clear();
}
