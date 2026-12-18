// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * ⌨️ حسابات الحشو السفلي لغلاف لوحة المفاتيح (v3.9.1) — منطق نقي بلا React.
 *
 * يفصله عن المكوّن ليُختبر مباشرة ويبقى قراراً واحداً في كل الشاشات:
 * الحشو = max(الحد الأدنى المطلوب للشاشة، ارتفاع اللوحة + المساحة الإضافية + المنطقة الآمنة).
 * بهذا لا يختفي آخر حقل ولا زر الحفظ تحت اللوحة، ولا يبقى فراغ ميت بلا لوحة.
 */

export interface BottomPaddingInput {
  /** ارتفاع لوحة المفاتيح الحالي (0 = مغلقة) */
  keyboardHeight?: number;
  /** مساحة إضافية مطلوبة أسفل المحتوى فوق ارتفاع اللوحة */
  extraBottom?: number;
  /** المنطقة الآمنة السفلية (شريط الإيماءات) */
  insetBottom?: number;
  /** حد أدنى تفرضه الشاشة (مثل 130dp في `Screen`) */
  minBottomPadding?: number;
}

/** قيم غير منتهية أو سالبة تُعامَل كصفر — لا حشو سالب أبداً */
function safe(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0;
  return value;
}

/** المساحة الإضافية: الغياب أو القيمة الفاسدة = الافتراضي 32 (لا حشو سالب) */
function safeExtra(value: number | undefined): number {
  if (value === undefined) return 32;
  if (!Number.isFinite(value) || value < 0) return 32;
  return value;
}

/** الحشو السفلي الفعلي لملفّ التمرير */
export function containerBottomPadding(input: BottomPaddingInput): number {
  const keyboard = safe(input.keyboardHeight);
  const extra = safeExtra(input.extraBottom);
  const inset = safe(input.insetBottom);
  const min = safe(input.minBottomPadding);
  return Math.max(min, keyboard + extra + inset);
}

/**
 * هل يجب تمرير الحقل المركَّز؟ يعيد مقدار التمرير المطلوب (0 = مرئي بالكامل).
 * `visibleBottom` = أسفل منطقة التمرير داخل النافذة، و`fieldBottom` = أسفل الحقل.
 */
export function revealScrollOffset(
  fieldTop: number,
  fieldHeight: number,
  scrollerTop: number,
  scrollerHeight: number,
  currentOffset: number,
  margin = 18
): number {
  const values = [fieldTop, fieldHeight, scrollerTop, scrollerHeight, currentOffset, margin];
  if (values.some((value) => !Number.isFinite(value))) return 0;
  const overflow = fieldTop + fieldHeight - (scrollerTop + scrollerHeight);
  if (overflow <= 0) return 0;
  return Math.max(0, currentOffset + overflow + Math.max(0, margin));
}

/* ---------- 📏 v3.9.2: هامش شريط التبويبات السفلي ---------- */

/** ارتفاع شريط التبويبات السفلي كما في رموز التصميم (`components.tabBar.height`) */
export const TAB_BAR_HEIGHT = 72;

// Visible footprint of the absolute phone navigation: 69dp target, 6dp padding, 1dp divider.
export function phoneTabOverlay(insetBottom: number) {
  return 76 + safe(insetBottom);
}
/** مساحة تنفّس إلزامية بين آخر عنصر قابل للتمرير وحدّ الشريط */
export const TAB_BAR_CLEARANCE = 40;
/** أرضية الحشو السفلي في أي شاشة (منع لمس الزر الأخير لشريط الإيماءات) */
export const MIN_SCREEN_BOTTOM_PADDING = 130;

/**
 * الحشو السفلي لأي شاشة قابلة للتمرير فوقها شريط تبويبات ثابت:
 * `tabBarHeight + insets.bottom + 40`، مع أرضية `130`.
 *
 * سبب وجودها: كان الحشو `max(130, insets.bottom + 24)`، فبقي أقلّ من ارتفاع الشريط
 * الكامل على بعض الأجهزة، فغطّى الشريط خيار «تصدير الحركات CSV» وتذييل الإصدار في
 * شاشة الإعدادات. القيمة الجديدة تُحسب من رموز التصميم في موضع واحد، فيرثها كل
 * شاشة تمرّ من `Screen` بلا تعديل يدوي.
 */
export function screenBottomPadding(
  insetBottom?: number,
  tabBarHeight: number = TAB_BAR_HEIGHT,
  clearance: number = TAB_BAR_CLEARANCE
): number {
  const inset = safe(insetBottom);
  const bar = safe(tabBarHeight);
  const gap = safe(clearance);
  return Math.max(MIN_SCREEN_BOTTOM_PADDING, bar + inset + gap);
}
