import type { Settings } from './types';

/**
 * دمج إعدادات الخصوصية عند استبدال قاعدة البيانات (استيراد ملف / استرجاع نسخة / تراجع).
 *
 * القاعدة: لا تراجع أبداً (Never-Downgrade).
 *  - إذا كان القفل مفعّلاً على الجهاز، لا يستطيع ملف مستورد إيقافه.
 *  - إذا كانت المبالغ مخفية على الجهاز، لا يستطيع ملف مستورد إظهارها.
 *  - التفعيل مسموح: ملف مستورد يقفل التطبيق أو يخفي المبالغ يُقبل كما هو.
 * بقية الإعدادات (الثيم، العملة الأساس، الأسعار...) تُؤخذ من الملف المستورد كما هي،
 * لأنها بيانات يملكها المستخدم ويريد نقلها بين أجهزته.
 *
 * دالة نقية بلا أي اعتماد على React أو الوحدات الأصلية — قابلة للاختبار في Node.
 */
export function preservePrivacySettings(current: Settings, incoming: Settings): Settings {
  return {
    ...incoming,
    // OR منطقي: تكفي واحدة ليبقى القفل مفعّلاً — المستورد لا يُطفئ ما هو مشتعل
    lockEnabled: current?.lockEnabled === true || incoming?.lockEnabled === true,
    hideAmounts: current?.hideAmounts === true || incoming?.hideAmounts === true,
  };
}
