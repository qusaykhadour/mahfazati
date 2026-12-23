// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { motion } from '../theme/design-tokens';

/**
 * سياسة السحب والإيماءات — v4.6.0 / M1.
 * دوال نقية (worklet) تُستهلك من طبقة الإيماءة على خيط الواجهة ومن الاختبارات.
 * الاتجاه دلالي (leading = تعديل، trailing = حذف) ويُشتق من لغة التطبيق فقط.
 */

/** أقل إزاحة أفقية لبدء استحواذ السحب */
export const SWIPE_AXIS_START = 12;
/** نسبة الأفق إلى العمود المطلوبة لاعتبار السحب أفقياً */
export const SWIPE_AXIS_RATIO = 1.3;
/** تجاوز هذه الإزاحة العمودية قبل الاستحواذ يترك الإيماءة للتمرير */
export const SWIPE_VERTICAL_RELEASE = 14;
/** عتبة التنفيذ نسبةً من عرض الصف الحقيقي */
export const SWIPE_OPEN_RATIO = 0.35;
/** إغلاق صفيحة بالسحب: مسافة أو سرعة كافية */
export const SHEET_DISMISS_DISTANCE = 96;
export const SHEET_DISMISS_VELOCITY = 800;

const QUICK_FLING_SECONDS = motion.duration.fast / 1000;

export type SwipeAction = 'edit' | 'delete';
export type SwipeAxis = 'pending' | 'horizontal' | 'vertical';

export interface SwipeRelease {
  action: SwipeAction | null;
  threshold: number;
  distance: number;
  progressed: boolean;
}

/** تمييز المحور: أفقي أولاً بشروط 12 و1.3، وإلا عمودي عند تجاوز 14. */
export function swipeAxis(dx: number, dy: number): SwipeAxis {
  'worklet';
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax > SWIPE_AXIS_START && ax > SWIPE_AXIS_RATIO * ay) return 'horizontal';
  if (ay > SWIPE_VERTICAL_RELEASE) return 'vertical';
  return 'pending';
}

/**
 * الدلالة حسب الاتجاه:
 *  - العربية (RTL): يسار ← تعديل (طرف البداية يمين)، يمين ← حذف.
 *  - الإنجليزية (LTR): يمين ← تعديل (طرف البداية يسار)، يسار ← حذف.
 */
export function swipeActionFor(rtl: boolean, dx: number): SwipeAction | null {
  'worklet';
  if (dx === 0) return null;
  if (rtl) return dx < 0 ? 'edit' : 'delete';
  return dx > 0 ? 'edit' : 'delete';
}

/** عتبة التنفيذ = 35% من عرض الصف الفعلي */
export function swipeThreshold(rowWidth: number): number {
  'worklet';
  // Integer arithmetic avoids 0.35 * 350 = 122.49999… so the exact 35% boundary passes.
  return (rowWidth * 35) / 100;
}

/**
 * المسافة المتوقعة للاندفاع السريع في اتجاه السحب نفسه خلال `motion.duration.fast`.
 * السرعة المعاكسة لا تُحتسب أبداً.
 */
export function projectedSwipeDistance(dx: number, velocityX: number): number {
  'worklet';
  if (dx !== 0 && velocityX !== 0 && Math.sign(velocityX) === Math.sign(dx)) {
    return Math.abs(dx + velocityX * QUICK_FLING_SECONDS);
  }
  return Math.abs(dx);
}

/** قرار الإفلات: لا إجراء قبل تجاوز العتبة، والاتجاه يحدد الإجراء. */
export function resolveSwipeRelease(
  rtl: boolean,
  dx: number,
  velocityX: number,
  rowWidth: number,
): SwipeRelease {
  'worklet';
  const threshold = swipeThreshold(rowWidth);
  const distance = projectedSwipeDistance(dx, velocityX);
  const action = swipeActionFor(rtl, dx);
  const progressed = rowWidth > 0 && action !== null && distance >= threshold;
  return { action: progressed ? action : null, threshold, distance, progressed };
}

/** هل إيماءة إغلاق الصفيحة كافية؟ */
export function shouldDismissSheet(distanceY: number, velocityY: number): boolean {
  'worklet';
  return distanceY >= SHEET_DISMISS_DISTANCE || velocityY >= SHEET_DISMISS_VELOCITY;
}
