/**
 * ترجمات قسم الأمان — WS-A
 */

export const security = {
  title: 'الأمان والقفل',
  pinTitle: 'رمز الدخول',
  pinSet: 'ضبط رمز',
  pinChange: 'تغيير الرمز',
  pinRemove: 'إزالة الرمز',
  biometricTitle: 'المصادقة الحيوية',
  biometricEnable: 'تفعيل البصمة/الوجه',
  autoLockTitle: 'القفل التلقائي',
  autoLockAfter: 'قفل بعد',
  minutes: 'دقيقة',
  hideAmountsTitle: 'إخفاء المبالغ',
  hideAmountsEnable: 'تفعيل إخفاء المبالغ',
  backupPassphraseTitle: 'عبارة مرور النسخة الاحتياطية',
  backupPassphraseSet: 'ضبط عبارة المرور',
  backupPassphraseChange: 'تغيير عبارة المرور',
  lockedOut: 'التطبيق مقفل — حاول مجدداً بعد {{time}}',
  wrongPin: 'رمز خاطئ',
  attemptsLeft: 'متبقي {{count}} محاولات',

  /* ---------- مغلّف المفاتيح (WS-A — يظهر فقط مع تفعيل keyEnvelopeV1) ---------- */
  envelopeTitle: 'حماية المفاتيح برمز الدخول',
  envelopeDisabled: 'قسم الأمان — غير مفعّل (يتطلب keyEnvelopeV1)',
  pinUpgradeTitle: 'رقِّ رمز الدخول',
  pinUpgradeBody:
    'رمزك الحالي قصير. رقِّه إلى 6 أرقام على الأقل لحماية أقوى لمفاتيح بياناتك المالية.',
  pinUpgradeAction: 'ترقية الرمز الآن',
  pinUpgradeDismiss: 'ليس الآن',
  pinNewLabel: 'الرمز الجديد',
  pinCurrentLabel: 'الرمز الحالي',
  pinTooShort: 'الرمز يجب أن يكون 6 أرقام على الأقل',
  pinNotDigits: 'الرمز يجب أن يكون أرقاماً فقط',
  pinChangeConfirm: 'تغيير الرمز',
  pinRemoveConfirm: 'إزالة الرمز',
  pinChanged: 'تم تغيير الرمز وتحديث المغلّف',
  pinRemoved: 'تمت إزالة الرمز — تعمل المفاتيح بالمسار القديم',
  envelopeStateLabel: 'حالة حماية المفاتيح',
  envelopeStateS0: 'الوضع القديم',
  envelopeStateS1: 'قيد التجهيز',
  envelopeStateS2: 'تم التحقق',
  envelopeStateS3: 'مفعّل بالكامل',
};