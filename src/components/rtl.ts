import { I18nManager } from 'react-native';
import { useRtlLayout } from '../lib/rtl';
import type { LayoutDirection } from '../lib/rtl';

/**
 * طبقة التوافق للشاشات: كل الشاشات تعتمد `useDir()` بالشكل `{ isRTL, row, align }`.
 * القيم صارت تأتي من `src/lib/rtl.ts` التي تشتقّ كل شيء من لغة التطبيق وحدها.
 *
 * أُضيف `writingDirection` و`direction` كحقول إضافية (بلا كسر الشكل القديم):
 * - `direction`: تُوضع على حاويات الجذر الجديدة (مثل نافذة Modal) لا ترث الجذر.
 * - `writingDirection`: تُوضع مع `textAlign` على كل نص لضمان اتّجاه bidi صحيح
 *   حتى عندما لا تعكس منصّة أندرويد النصّ تلقائياً (`I18nManager.isRTL === false`).
 */

// إعادة تصدير للتوافق مع الشيفرة القديمة والاختبارات
export { resolveRow, resolveAlign } from '../lib/direction';
export type { FlexRow } from '../lib/direction';
export { computeRtlLayout, isolateBidi, useRtlLayout, textRtlStyle } from '../lib/rtl';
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
  /** اتجاه كتابة النص — يُوضع مع `align` على كل نص */
  writingDirection: LayoutDirection;
}

/**
 * اتجاه التخطيط لكل شاشة: يتبع لغة التطبيق المختارة حصراً.
 * `row` يبقى 'row' لأن الجذر في `_layout.tsx` يفرض `direction` صريحاً.
 */
export function useDir(): Dir {
  const { isRTL, row, textAlign, direction, writingDirection } = useRtlLayout();
  return { isRTL, row, align: textAlign, direction, writingDirection };
}
