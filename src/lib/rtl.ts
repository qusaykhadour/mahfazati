import { I18nManager } from 'react-native';
import { useI18n } from './i18n';

/**
 * اتّجاه التخطيط الموحّد للتطبيق — مصدر واحد للحقيقة.
 *
 * سبب إعادة الكتابة: كان الاعتماد على `I18nManager.forceRTL` يغيّر اتجاه Yoga
 * الأصلي بشكل لا يظهر إلا بعد إعادة تشغيل، فكانت الشاشة تنقلب مرّتين (انعكاس
 * Yoga + انعكاسنا اليدوي). الحلّ: **الجذر LTR دائماً** (لا يُمرَّر `'rtl'` كـ
 * `direction` لأي حاوية)، والترتيب العربي يأتي من `flexDirection` وحده
 * (`row-reverse`). هكذا لا يوجد انعكاسان يتلاشيان ولا انعكاس يبقى وحده.
 *
 * ملاحظة مهمّة عن أندرويد: `I18nManager.isRTL === false` تعني أن منصّة أندرويد
 * لا تعكس `row` ولا محاذاة النص تلقائياً. لذلك كل نص يمرّ عبر `textAlign`
 * و`writingDirection` صريحين مشتقّين من اللغة هنا — لا اعتماد على سلوك المنصّة
 * الضمني، ولا على لغة الهاتف إطلاقاً.
 */

export type LayoutDirection = 'rtl' | 'ltr';

export interface RtlLayout {
  /** هل واجهة التطبيق عربية؟ (تبع لغة التطبيق لا لغة الهاتف) */
  isRTL: boolean;
  /**
   * اتّجاه الحاوية الفيزيائي الذي يُوضع على حاوية الجذر: `'ltr'` **دائماً**.
   * تمرير `'rtl'` هنا كان يسبب الانعكاس المزدوج (Yoga + `row-reverse`)، فمُنع.
   */
  direction: LayoutDirection;
  /** اتجاه الصفوف: يتبع اللغة وحدها — `row-reverse` في العربية و`row` في الإنجليزية */
  row: 'row' | 'row-reverse';
  /** محاذاة النص */
  textAlign: 'right' | 'left';
  /** اتّجاه كتابة النص (bidi) — لازم بجانب textAlign لمنع إعادة ترتيب الأرقام */
  writingDirection: LayoutDirection;
}

/**
 * حساب التخطيط من لغة التطبيق المختارة.
 *
 * `nativeIsRTL` مُبقى في التوقيع للتوافق وللتشخيص فقط: النتيجة لا تتغيّر به،
 * لأن كل القيم تُشتقّ من اللغة، وأي اعتماد على اتجاه النظام يعيد نفس المشكلة
 * القديمة (انقلاب عند تغيّر لغة الهاتف أو عند إعادة التشغيل).
 *
 * جدول النتائج (v3.7.2):
 * | اللغة | direction | row            | textAlign | writingDirection |
 * |-------|-----------|----------------|-----------|------------------|
 * | ar    | ltr       | row-reverse    | right     | rtl              |
 * | en    | ltr       | row            | left      | ltr              |
 *
 * `direction` ثابت `'ltr'` في الحالتين: الجذر لا يعكس شيئاً، والانعكاس يحدث في
 * `row` وحده — فتصبح النتيجة المرئية عربيةً من اليمين وإنجليزيةً من اليسار بلا
 * انعكاس مزدوج ولا اعتماد على لغة الجهاز.
 */
export function computeRtlLayout(locale: 'ar' | 'en', nativeIsRTL: boolean): RtlLayout {
  // مرجع مقصود: القيمة تُستقبل للتوافق لكنها لا تُستخدم في القرار
  void nativeIsRTL;
  const isRTL = locale === 'ar';
  return {
    isRTL,
    // اتجاه الحاوية الفيزيائي: ثابت LTR ومنعُ الانعكاس المزدوج هو المقصود.
    direction: 'ltr',
    row: isRTL ? 'row-reverse' : 'row',
    textAlign: isRTL ? 'right' : 'left',
    writingDirection: isRTL ? 'rtl' : 'ltr',
  };
}

/**
 * نمط نصّي جاهز من أي تخطيط: المحاذاة + اتجاه الكتابة معاً.
 * تُستخدم داخل أي مكوّن مشترك حتى لا يُكتب `textAlign` يدوياً في مكانين.
 */
export function textRtlStyle(layout: RtlLayout): {
  textAlign: 'right' | 'left';
  writingDirection: LayoutDirection;
} {
  return { textAlign: layout.textAlign, writingDirection: layout.writingDirection };
}

/** قراءة اتجاه النظام الحالي بأمان (قد يُرمي على بعض الإصدارات/الاختبارات) */
function nativeIsRTL(): boolean {
  try {
    return I18nManager.getConstants()?.isRTL === true;
  } catch {
    return false;
  }
}

/** الخطّاف الموحّد: لغة التطبيق من I18nProvider + اتجاه النظام (تشخيصي فقط) */
export function useRtlLayout(): RtlLayout {
  const { locale } = useI18n();
  return computeRtlLayout(locale, nativeIsRTL());
}

/**
 * عزل نص ثنائي الاتجاه (LRI…PDI): يمنع خلط الأرقام والمصطلحات الإنجليزية
 * داخل جملة عربية من إعادة ترتيب نفسها بصرياً — مثل «0 ل.س ±10% USD».
 */
export function isolateBidi(text: string): string {
  return '\u2066' + text + '\u2069';
}
