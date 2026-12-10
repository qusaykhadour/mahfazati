/**
 * ترجمات قسم البحث — WS-B (+ مفاتيح كاش البحث WS-D)
 *
 * العقد: كل مفتاح هنا مِرآة حرفية 1:1 في الكتالوغين
 * `src/lib/i18n/ar.json` و`src/lib/i18n/en.json` تحت البادئة `ns.search.*`
 * (فحص التوازن: `node scripts/check-i18n.js`). أي مفتاح جديد يجب أن يُضاف
 * إلى الملفين معاً وإلا فشل الفحص.
 */

export const search = {
  title: 'البحث والتصفية',
  placeholder: 'ابحث في الحركات، الحسابات، الفئات...',
  filtersTitle: 'تصفية',
  filterByDate: 'حسب التاريخ',
  filterByAccount: 'حسب الحساب',
  filterByCategory: 'حسب الفئة',
  filterByAmount: 'حسب المبلغ',
  filterByCurrency: 'حسب العملة',
  clearFilters: 'مسح التصفية',
  resultsCount: '{{count}} نتيجة',
  noResults: 'لا توجد نتائج',
  recentSearches: 'بحث حديث',
  clearHistory: 'مسح السجل',
  // كاش البحث (WS-D) — مرتبط بالعلم sessionCacheV1
  cacheTitle: 'كاش البحث',
  cacheEnabled: 'كاش البحث مفعّل — النتائج تُخزَّن في الذاكرة فقط',
  cacheDisabled: 'كاش البحث معطّل (يتطلب تفعيل sessionCacheV1)',
  cacheEntryCount: 'عدد المدخلات المخزّنة: {{count}}',
  cacheClearButton: 'مسح الكاش',
  cacheCleared: 'تم مسح الكاش',
  cacheMemoryNote: 'التخزين في الذاكرة فقط — يُمسح تلقائياً عند القفل أو تبديل المساحة',
};
