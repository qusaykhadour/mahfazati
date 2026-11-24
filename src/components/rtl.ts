import { useI18n } from '../lib/i18n';

/** اتجاه التخطيط لكل شاشة: يعكس الصفوف والمحاذاة حسب لغة الواجهة */
export function useDir() {
  const { isRTL } = useI18n();
  return {
    isRTL,
    row: (isRTL ? 'row-reverse' : 'row') as 'row-reverse' | 'row',
    align: (isRTL ? 'right' : 'left') as 'right' | 'left',
  };
}
