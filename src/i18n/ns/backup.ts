/**
 * ترجمات قسم النسخ الاحتياطي — WS-B ⇒ WS-C
 *
 * مفاتيح القسم (عربي) — تُستورد مباشرة من `settingsSection.tsx`.
 * ملاحظة: ملفات `src/lib/i18n/*.json` خارج نطاق WS-C ولا تلمس.
 */

export const backup = {
  title: 'النسخ الاحتياطي',
  exportTitle: 'تصدير نسخة',
  exportButton: 'تصدير الآن',
  importTitle: 'استيراد نسخة',
  importButton: 'اختيار ملف',
  autoBackupTitle: 'نسخ يومي تلقائي',
  autoBackupEnable: 'تفعيل النسخ اليومي',
  lastBackup: 'آخر نسخة: {{date}}',
  noBackup: 'لا توجد نسخ بعد',
  verifyTitle: 'تحقق من النسخة',
  verifyButton: 'تحقق',
  verified: 'النسخة موثقة ✓',
  notVerified: 'النسخة غير موثقة',
  nudgeTitle: 'تذكير بالنسخ الاحتياطي',
  nudgeDismiss: 'لاحقاً',
  nudgeSnooze: 'غداً',
  /* ===== مضافة في WS-C — الكتابة الذرّية عبر SAF + التذكير الذكي ===== */
  disabledNote: 'قسم النسخ الاحتياطي — غير مفعّل (يتطلب backupNudgeV1)',
  exporting: 'جارٍ إنشاء النسخة…',
  exportSuccess: 'تم إنشاء نسخة متحقَّق منها ✓',
  exportFailed: 'تعذّر إنشاء النسخة',
  exportErrorDetail: 'السبب: {{error}}',
  lastVerifiedAt: 'آخر نسخة متحقَّق منها: {{date}}',
  neverVerified: 'لا توجد نسخة متحقَّق منها بعد',
  allSpacesBackedUp: 'كل المساحات لديها نسخ متحقَّق منها',
  missingBackupForSpaces: 'بعض المساحات بلا نسخ متحقَّق منها',
  nudgeNone: 'لا تذكير معلق حالياً',
  nudgeShownAt: 'آخر تذكير: {{date}}',
  nudgeSnoozedUntil: 'التذكير مؤجل حتى {{date}}',
  nudgeDismissCount: 'مرات التجاهل: {{count}}',
  safDirMissing: 'مجلد النسخ غير مصرّح به — امنح التصريح من شاشة التصدير',
};
