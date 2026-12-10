/**
 * تطبيع رقم PIN — WS-A
 *
 * دوال نقية 100% بلا أي اعتماد على وحدات أصلية أو تخزين:
 *  ١) تحويل الأرقام العربية-الهندية `٠١٢٣٤٥٦٧٨٩` (U+0660–U+0669)
 *     والفارسية `۰۱۲۳۴۵۶۷۸۹` (U+06F0–U+06F9) إلى ASCII `0-9`.
 *  ٢) تطبيع Unicode `NFC` حتى تُقارن الأشكال المركّبة كسلسلة واحدة.
 *  ٣) فرض حد أدنى **6 أرقام** لأي رمز **جديد**، مع إبقاء الرمز القديم
 *     ذي 4 أرقام عاملاً بسلاسة + دعم «دعوة ترقية اختيارية» (تُدار حالتها
 *     في `envelopeMigration` ونصها في i18n).
 *
 * ملاحظة التوافق: `pin-crypto.ts` المجمّد يقبل 4–6 أرقام، لذلك التطبيع هنا
 * لا يرفض الرمز القديم — الرفض الصريح (6+) ينطبق على مسارات الإنشاء/الترقية
 * الجديدة فقط (`validateNewPin`).
 */

/** الحد الأدنى لأي رمز جديد (قرار WS-A: ترقية 4 ⇒ 6+) */
export const NEW_PIN_MIN_LENGTH = 6;
/** الحد الأدنى للرمز القديم المتوافق مع `pin-crypto.ts` المجمّد */
export const LEGACY_PIN_MIN_LENGTH = 4;
/** سقف معقول لرمز جديد (حماية من إدخال جماعي بطيء في حلقة KDF) */
export const NEW_PIN_MAX_LENGTH = 12;

/**
 * تحويل الأرقام العربية-الهندية والفارسية إلى ASCII.
 * أي محرف آخر يُترك كما هو (لا حذف صامت — التحقق من «أرقام فقط» مسؤولية
 * `validateNewPin`/`isDigitsOnly`).
 */
export function normalizeDigits(input: string): string {
  if (typeof input !== 'string' || input.length === 0) return '';
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code >= 0x0660 && code <= 0x0669) {
      // عربية-هندية: ٠ = U+0660
      out += String.fromCharCode(code - 0x0660 + 0x30);
    } else if (code >= 0x06f0 && code <= 0x06f9) {
      // فارسية: ۰ = U+06F0
      out += String.fromCharCode(code - 0x06f0 + 0x30);
    } else {
      out += input[i];
    }
  }
  return out;
}

/**
 * التطبيع الكامل لرمز PIN: أرقام عربية/فارسية ⇒ ASCII ثم تطبيع NFC.
 * دالة نقية حتمية — نفس المدخل ⇒ نفس المخرج دائماً.
 */
export function normalizePin(pin: string): string {
  if (typeof pin !== 'string') return '';
  const digits = normalizeDigits(pin);
  // NFC: يوحّد الأشكال المركّبة (مثلاً حرف + علامة التشكيل) — بلا أثر
  // على الأرقام لكنه مطلوب نصاً في المواصفة ويحمي أي مدخل شاذ.
  return typeof digits.normalize === 'function' ? digits.normalize('NFC') : digits;
}

/** هل السلسلة أرقام ASCII فقط (بعد التطبيع)؟ */
export function isDigitsOnly(normalized: string): boolean {
  return /^[0-9]+$/.test(normalized);
}

/** أسباب رفض رمز جديد — رموز ASCII ثابتة تُترجم في طبقة العرض */
export type NewPinRejectionReason = 'empty' | 'not-digits' | 'too-short' | 'too-long';

export interface NewPinValidation {
  ok: boolean;
  /** السبب المحدد عند الرفض (null عند النجاح) */
  reason: NewPinRejectionReason | null;
}

/**
 * التحقق من رمز **جديد**: بعد التطبيع يجب أن يكون أرقاماً فقط بطول
 * `NEW_PIN_MIN_LENGTH` (6) فأكثر. دالة نقية لا تلمس التخزين.
 */
export function validateNewPin(pin: string): NewPinValidation {
  const normalized = normalizePin(pin);
  if (normalized.length === 0) return { ok: false, reason: 'empty' };
  if (!isDigitsOnly(normalized)) return { ok: false, reason: 'not-digits' };
  if (normalized.length < NEW_PIN_MIN_LENGTH) return { ok: false, reason: 'too-short' };
  if (normalized.length > NEW_PIN_MAX_LENGTH) return { ok: false, reason: 'too-long' };
  return { ok: true, reason: null };
}

/**
 * هل هذا رمز قديم قصير (4–5 أرقام) يستدعي «دعوة ترقية»؟
 * الرمز 4 أرقام يبقى عاملاً بسلاسة (لا رفض)، لكن أي إنشاء/تغيير جديد
 * يمر عبر `validateNewPin` (6+).
 */
export function isLegacyShortPin(pin: string): boolean {
  const normalized = normalizePin(pin);
  if (!isDigitsOnly(normalized)) return false;
  return normalized.length >= LEGACY_PIN_MIN_LENGTH && normalized.length < NEW_PIN_MIN_LENGTH;
}

/**
 * قرار عرض دعوة الترقية: رمز موجود، قصير (أقل من 6)، وأرقام فقط.
 * الحالة/العلم الدائم (`pinUpgradeOffered`) يعيش في `envelopeMigration`.
 */
export function shouldOfferPinUpgrade(pin: string): boolean {
  return isLegacyShortPin(pin);
}