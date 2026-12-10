/**
 * ترجمات قسم الرؤى والتحليلات — WS-E (الأساس) + WS-F (التفعيل المحلي)
 *
 * العقد: كل مفتاح هنا مِرآة حرفية 1:1 في الكتالوغين
 * `src/lib/i18n/ar.json` و`src/lib/i18n/en.json` تحت البادئة `ns.insights.*`
 * (فحص التوازن: `node scripts/check-i18n.js`). أي مفتاح جديد يجب أن يُضاف
 * إلى الملفين معاً وإلا فشل الفحص.
 */

export const insights = {
  title: 'الرؤى والتحليلات',
  spendingTitle: 'أنماط الإنفاق',
  incomeTitle: 'مصادر الدخل',
  savingsTitle: 'معدل الادخار',
  debtTitle: 'حالة الديون',
  budgetTitle: 'أداء الميزانيات',
  fxTitle: 'تأثير أسعار الصرف',
  anomalyTitle: 'أنماط غير معتادة',
  periodLabel: 'الفترة: {{from}} – {{to}}',
  severityInfo: 'معلومات',
  severityWarning: 'تنبيه',
  severityCritical: 'حرج',
  actionable: 'قابلة للتنفيذ',
  notActionable: 'للاطلاع فقط',
  dismiss: 'تجاهل',
  viewDetails: 'عرض التفاصيل',

  /* === إضافات WS-F: قسم الإعدادات المرتبط بالعلم insightsL1 === */
  disabledNote: 'قسم الرؤى — غير مفعّل (يتطلب insightsL1)',
  localBadge: 'تحليل إحصائي محلي — بدون إنترنت',
  lastRun: 'آخر تشغيل',
  lastRunNever: 'لم يُشغَّل التحليل بعد',
  lastRunWithCount: 'آخر تشغيل: {{date}} — {{count}} رؤية',
  reanalyzeButton: 'إعادة التحليل المحلي',
  reanalyzing: 'جارٍ التحليل…',
  reanalyzeDone: 'اكتمل التحليل: {{count}} رؤية',
  reanalyzePartial: 'اكتمل التحليل: {{count}} رؤية (بعض التحليلات تحتاج بيانات أكثر)',
  reanalyzeFailed: 'تعذّر التحليل المحلي',
  noReader: 'مصدر القراءة المحلي (CacheReader) غير مهيأ بعد',
  insufficientNote: 'بعض التحليلات بحالة «بيانات غير كافية»',
};