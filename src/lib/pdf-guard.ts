import { Alert } from 'react-native';

/**
 * حارس الخصوصية قبل أي تصدير PDF.
 *
 * ملف PDF نصّي غير مشفّر: من يملكه يقرأ كل الأرقام. ولهذا، إذا كان وضع إخفاء المبالغ
 * (`hideAmounts`) مفعّلاً في التطبيق، لا نُصدّر أرقاماً حقيقية بصمت — نطلب تأكيداً
 * صريحاً من المستخدم أولاً. وبعد موافقته نُصدّر بـ`reveal: true` حتى تكون النسخة مفيدة.
 */
export function confirmPdfReveal(
  hideAmounts: boolean,
  t: (key: string, params?: Record<string, string | number>) => string,
  onConfirm: () => void
): void {
  if (!hideAmounts) {
    onConfirm();
    return;
  }
  Alert.alert(t('pdf.hideTitle'), t('pdf.hideBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('pdf.hideConfirm'), onPress: onConfirm },
  ]);
}
