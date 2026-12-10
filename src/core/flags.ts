/**
 * أعلام الميزات (Feature Flags) — WS-0
 *
 * جميع الأعلام تبدأ مطفأة (false) باستثناء `dataExtractionRules` المفعّل افتراضياً.
 * التفعيل يتم عبر إعدادات المستخدم أو بناء بعيد (remote config) مستقبلاً.
 */

export interface FeatureFlags {
  /** نظام مغلفات المفاتيح v1 (EnvelopeV1) */
  keyEnvelopeV1: boolean;
  /** كاش جلسات التشفير v1 */
  sessionCacheV1: boolean;
  /** تنبيهات النسخ الاحتياطي v1 */
  backupNudgeV1: boolean;
  /** مصادر متعددة لأسعار الصرف v1 */
  fxMultiSourceV1: boolean;
  /** محرك الرؤى المستوى 1 */
  insightsL1: boolean;
  /** قواعد استخراج البيانات (مفعّل افتراضياً للإنتاج) */
  dataExtractionRules: boolean;
}

/** الحالة الافتراضية للأعلام — لا تُغيّر إلا بنشر متعمد */
export const DEFAULT_FLAGS: FeatureFlags = {
  keyEnvelopeV1: false,
  sessionCacheV1: false,
  backupNudgeV1: false,
  fxMultiSourceV1: false,
  insightsL1: false,
  dataExtractionRules: true,
};

/** نسخة للقراءة فقط تُستخدم في الشاشات والمكونات */
export const flags: Readonly<FeatureFlags> = { ...DEFAULT_FLAGS };

/** للتحكم في الاختبارات فقط — لا يُصدّر للإنتاج */
export function __setFlagsForTests(partial: Partial<FeatureFlags>): void {
  Object.assign(flags, partial);
}

/** لإعادة الضبط بين الاختبارات */
export function __resetFlagsForTests(): void {
  Object.assign(flags, DEFAULT_FLAGS);
}