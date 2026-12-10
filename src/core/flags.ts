/**
 * أعلام الميزات (Feature Flags) — WS-0 ⇒ WS-G (تفعيل مستقر)
 *
 * منذ WS-G تُفعَّل أعلام الميزات المستقرة افتراضياً:
 * `backupNudgeV1` (WS-C)، `sessionCacheV1` (WS-D)، `fxMultiSourceV1` (WS-E)،
 * `insightsL1` (WS-F)، إضافةً إلى `dataExtractionRules`.
 * التفعيل الإضافي يتم عبر إعدادات المستخدم أو بناء بعيد (remote config) مستقبلاً.
 *
 * ⚠️ سياسة `keyEnvelopeV1` — يبقى `false` عن قصد (opt-in صريح):
 * هذا العلم يُختار صراحةً من المستخدم في إعدادات الأمان
 * (`src/features/security/settingsSection.tsx` + `src/security/migration/envelopeMigration.ts`)
 * ولا يُفعَّل تلقائياً عند الترقية إطلاقاً. السبب من واقع الكود:
 *  - `src/core/seams/keySource.ts`: المسار الافتراضي (العلم مطفأ) يقرأ مفاتيح
 *    التشفير من SecureStore عبر `spaceCryptoKeyNames(spaceId)` — وهي المفاتيح
 *    القديمة التي فتحت بها ملفات `.mfz`/قواعد المستخدمين الموجودة. مسار المغلّف
 *    لا يعمل إلا إذا فُتحت جلسة مغلّف لهذه المساحة (`unlockEnvelopeSession`).
 *  - لو فُعِّل العلم تلقائياً عند الترقية، لسقط المستخدم القائم على المسار القديم
 *    بلا مغلّف مفتوح ⇒ انقطاع وصول لبياناته حتى إتمام الترحيل.
 *  - الترحيل نفسه (K_pin/K_dev عبر درزة `pbkdf2Engine`،
 *    `ENVELOPE_KDF_ROUNDS_DEFAULT`) لا يبدأ إلا بعد تأكيد صريح من المستخدم
 *    ونسخة احتياطية متحقَّق منها أولاً (بوابة WS-C).
 */

export interface FeatureFlags {
  /** نظام مغلفات المفاتيح v1 (EnvelopeV1) — opt-in صريح من إعدادات الأمان، لا يُفعَّل تلقائياً أبداً */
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
  // يبقى false: تفعيله قرار المستخدم في إعدادات الأمان (انظر سياسة الترقية أعلاه)
  keyEnvelopeV1: false,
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
