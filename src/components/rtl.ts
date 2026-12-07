import { I18nManager } from 'react-native';
import { useRtlLayout } from '../lib/rtl';
import type { LayoutDirection } from '../lib/rtl';

/**
 * طبقة التوافق للشاشات: كل الشاشات تعتمد `useDir()` بالشكل `{ isRTL, row, align }`.
 * القيم صارت تأتي من `src/lib/rtl.ts` التي تجعل `direction` الصريح على الجذر
 * هو المرجع — فلا انعكاس مزدوج ولا اعتماد على لغة الهاتف.
 */

// إعادة تصدير للتوافق مع الشيفرة القديمة والاختبارات
export { resolveRow, resolveAlign } from '../lib/direction';
export type { FlexRow } from '../lib/direction';
export { computeRtlLayout, isolateBidi, useRtlLayout } from '../lib/rtl';
export type { LayoutDirection, RtlLayout } from '../lib/rtl';

/** اتجاه النظام الأصلي كما يراه Yoga الآن (تشخيصي — لا يغيّر قرار التخطيط) */
export function nativeRTL(): boolean {
  try {
    return I18nManager.getConstants()?.isRTL === true;
  } catch {
    return false;
  }
}

export interface Dir {
  isRTL: boolean;
  row: 'row' | 'row-reverse';
  align: 'right' | 'left';
  /** اتجاه الواجهة — يُستخدم فقط على الحاويات الجديدة (مثل نافذة Modal) */
  direction: LayoutDirection;
}

/**
 * اتجاه التخطيط لكل شاشة: يتبع لغة التطبيق المختارة حصراً.
 * `row` يبقى 'row' لأن الجذر في `_layout.tsx` يفرض `direction` صريحاً.
 */
export function useDir(): Dir {
  const { isRTL, row, textAlign, direction } = useRtlLayout();
  return { isRTL, row, align: textAlign, direction };
}
