import { I18nManager } from 'react-native';
import { useI18n } from '../lib/i18n';
import { resolveRow, resolveAlign } from '../lib/direction';

export { resolveRow, resolveAlign } from '../lib/direction';
export type { FlexRow } from '../lib/direction';

/** اتجاه النظام الأصلي كما يراه Yoga الآن (قد يتغيّر بعد إعادة التشغيل فقط) */
export function nativeRTL(): boolean {
  try {
    return I18nManager.getConstants()?.isRTL === true;
  } catch {
    return false;
  }
}

/**
 * اتجاه التخطيط لكل شاشة: يعكس الصفوف والمحاذاة حسب لغة الواجهة المختارة،
 * لا حسب لغة نظام الهاتف. راجع `src/lib/direction.ts` لجدول الحالات.
 */
export function useDir() {
  const { isRTL } = useI18n();
  return {
    isRTL,
    row: resolveRow(isRTL, nativeRTL()),
    align: resolveAlign(isRTL),
  };
}
