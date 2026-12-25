/** دعم المغلف مفعّل كقدرة برمجية؛ أمّا ترحيل المفاتيح نفسه فمنفصل ويشترط موافقة المستخدم ونسخة متحققة. */
export interface FeatureFlags {
  /** نظام مغلفات المفاتيح v1 (EnvelopeV1) — دعم الميزة مفعّل في الإنتاج، وترحيل كل مساحة يبقى opt-in صريحاً */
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

/** الحالة الافتراضية للأعلام — لا تُغيّر إلا بنشر متعمد (WS-G فعّل المستقرة) */
export const DEFAULT_FLAGS: FeatureFlags = {
  keyEnvelopeV1: true,
  sessionCacheV1: true,
  backupNudgeV1: true,
  fxMultiSourceV1: true,
  insightsL1: true,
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
