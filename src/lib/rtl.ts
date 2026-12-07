import { I18nManager } from 'react-native';
import { useI18n } from './i18n';

/**
 * اتّجاه التخطيط الموحّد للتطبيق — مصدر واحد للحقيقة.
 *
 * سبب إعادة الكتابة: كان الاعتماد على `I18nManager.forceRTL` يغيّر اتجاه Yoga
 * الأصلي بشكل لا يظهر إلا بعد إعادة تشغيل، فكانت الشاشة تنقلب مرّتين (انعكاس
 * Yoga + انعكاسنا اليدوي). الحل: الجذر يفرض `direction` صريحاً من لغة التطبيق،
 * وكل `row` داخله يُكتب 'row' عادياً، فيتولّى Yoga الانعكاس مرّة واحدة فقط.
 */

export type LayoutDirection = 'rtl' | 'ltr';

export interface RtlLayout {
  /** هل واجهة التطبيق عربية؟ (تبع لغة التطبيق لا لغة الهاتف) */
  isRTL: boolean;
  /** الاتّجاه الصريح الذي يُوضع على حاوية الجذر */
  direction: LayoutDirection;
  /** اتجاه الصفوف داخل الجذر — دائماً 'row' لأن الجذر يفرض الاتجاه */
  row: 'row' | 'row-reverse';
  /** محاذاة النص */
  textAlign: 'right' | 'left';
}

/**
 * حساب التخطيط من لغة التطبيق المختارة.
 *
 * `nativeIsRTL` مُبقى في التوقيع للتوافق وللتشخيص فقط: النتيجة لا تتغيّر به،
 * لأن الجذر يفرض `direction` صريحاً، وأي اعتماد على اتجاه النظام يعيد نفس
 * المشكلة القديمة (انقلاب عند تغيّر لغة الهاتف أو عند إعادة التشغيل).
 */
export function computeRtlLayout(locale: 'ar' | 'en', nativeIsRTL: boolean): RtlLayout {
  // مرجع مقصود: القيمة تُستقبل للتوافق لكنها لا تُستخدم في القرار
  void nativeIsRTL;
  const isRTL = locale === 'ar';
  return {
    isRTL,
    direction: isRTL ? 'rtl' : 'ltr',
    row: 'row',
    textAlign: isRTL ? 'right' : 'left',
  };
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
