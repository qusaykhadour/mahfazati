/**
 * ترجمات قسم أسعار الصرف — WS-D (موجود) + WS-E (إعادة تقييم/مصادر متعددة)
 *
 * المفاتيح القديمة محفوظة كما هي؛ المضافة جديدة من WS-E لعرض آخر سعر
 * معتمد والمصدر والعمر، حالة قاطع الدائرة، وحالة CurrencyReformDetected
 * مع تأكيد/رفض صريح (حسب `flags.fxMultiSourceV1`).
 *
 * العقد: كل مفتاح هنا مِرآة حرفية 1:1 في الكتالوغين
 * `src/lib/i18n/ar.json` و`src/lib/i18n/en.json` تحت البادئة `ns.fx.*`
 * (فحص التوازن: `node scripts/check-i18n.js`). أي مفتاح جديد يجب أن يُضاف
 * إلى الملفين معاً وإلا فشل الفحص.
 */

export const fx = {
  title: 'أسعار الصرف',
  tableTitle: 'جدول الأسعار',
  currency: 'العملة',
  parallelMarket: 'السوق الموازي',
  officialMarket: 'السعر الرسمي',
  buy: 'شراء',
  sell: 'بيع',
  lastUpdated: 'آخر تحديث: {{date}}',
  updateButton: 'تحديث تلقائي',
  manualEdit: 'تعديل يدوي',
  sourceLabel: 'المصدر: {{source}}',
  manualBadge: 'يدوي',
  autoBadge: 'تلقائي',
  baseCurrency: 'العملة الأساس',
  baseCurrencyLocked: 'ثابتة: الليرة السورية (SYP)',

  /* ===== مضاف WS-E — قسم الإعدادات المرتبط بـ fxMultiSourceV1 ===== */
  disabledNote: 'قسم أسعار الصرف — غير مفعّل (يتطلب fxMultiSourceV1)',
  refreshButton: 'جلب الأسعار الآن',
  fetching: 'جارٍ الجلب…',
  lastApprovedBadge: 'آخر سعر معتمد',
  noApprovedYet: 'لا يوجد سعر معتمد بعد — لن يُختلق أي سعر',
  sourcesUnavailableNote: 'المصادر غير متاحة — معروض آخر سعر صالح',
  ageLabel: 'العمر: {{age}}',
  justNow: 'الآن',
  minutesAgo: 'قبل {{count}} دقيقة',
  hoursAgo: 'قبل {{count}} ساعة',
  daysAgo: 'قبل {{count}} يوم',
  circuitTitle: 'حالة قاطع الدائرة',
  circuitClosed: 'مغلق (يعمل)',
  circuitOpen: 'مفتوح (رفض فوري)',
  circuitHalfOpen: 'نصف مفتوح (اختبار)',
  noSourcesRegistered: 'لا مصادر مسجّلة بعد',
  reformPendingNote:
    'ملاحظة تغيّر غير معتادٍ كبير الحجم — بانتظار جلبة ثانية متطابقة (لا تطبيق تلقائي)',
  reformDetectedTitle: 'رُصد احتمال حذف أصفار / إعادة تقييم عملة',
  reformDetectedBody:
    'تغيّر يقارب {{multiple}}× باتفاق {{sources}} مصادر مستقلة عبر جلبتين متتاليتين. لم يُطبَّق أي تغيير تلقائيًا — القرار لك.',
  confirmReformButton: 'تأكيد إعادة التقييم (حقبة تسعير جديدة)',
  rejectReformButton: 'رفض واستئناف التسعير الطبيعي',
  reformConfirmedNote: 'بدأت حقبة تسعير جديدة رقم {{epoch}}',
  reformRejectedNote: 'سُجّل الرفض — عاد التسعير الطبيعي',
  reformEpochLabel: 'حقبة التسعير: {{epoch}}',
};
