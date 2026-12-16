// src/lib/theme.ts
// ============================================================
// واجهة الثيم التي تقرأها الشاشات والمخزن (useStore().theme).
// المصدر البصري هو src/theme/design-tokens.ts — هذا الملف يعيد تركيب
// نفس القيم في الحقول التي تتوقّعها الشاشات، ولا يبتكر ألواناً جديدة.
//
// قواعد:
// - أسماء حقول `Theme` ثابتة تماماً (المخزن والشاشات تقرأها).
// - إشارة `themeOf()` لا تتغيّر.
// - الوضع الداكن (dark): Royal Sapphire — خلفية #090d16 وبطاقات #111827.
// - الوضع الفاتح (light): Deep Teal — خلفية #f6f8f7 وبطاقات #ffffff.
// - لا رقم لون يدوي واحد في هذا الملف: كل قيمة من `design-tokens.ts`.
// ============================================================

import { colors, lightColors, palette } from '../theme/design-tokens';
import type { ThemePreference } from './types';

export interface Theme {
  name: 'light' | 'dark';
  bg: string;
  card: string;
  cardAlt: string;
  /** Semantic surfaces shared by forms and dialogs. */
  modal?: string;
  cardElevated?: string;
  inputBg?: string;
  text: string;
  muted: string;
  border: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  gradient: readonly [string, string];
  income: string;
  expense: string;
  transfer: string;
  danger: string;
  incomeSoft: string;
  expenseSoft: string;
  shadow: string;
  /** luxury banking accents */
  gold: string;
  goldSoft: string;
  onHeader: string;
  headerCard: string;
  headerCardAlt: string;
  onHeaderMuted: string;
  /** v3.9.3 — الروابط وأسهم التنقل (#0f766e فاتح / #60a5fa داكن) */
  link?: string;
  /** v3.9.3 — تسمية التبويب النشِط حين تختلف عن لون أيقونتها */
  onActiveSurfaceLabel?: string;

  // ── إضافات v3.7.1 (اختيارية: لا تكسر أي مستهلك قائم) ──
  /** حدّ البطاقة — في الفاتح #C8D5CE، وفي الداكن نفس border */
  cardBorder?: string;
  /** ارتفاع البطاقة (elevation) — 0 في الداكن، 2 في الفاتح */
  cardElevation?: number;
  /** حدّ الشرائح/الأوسمة (Badge/Tag) */
  badgeBorder?: string;
  /** النص فوق أي مساحة ذهبية صلبة */
  onGold?: string;

  // ── إضافات v4.0.0 / Phase 4A-1 (اختيارية: لا تكسر أي مستهلك قائم) ──
  /** سطح زر الإضافة الموحّد "+" — زمردي ملكي في الوضعين (لا أسود ولا رمادي) */
  addSurface?: string;
  /** النص/الأيقونة فوق زر الإضافة — أبيض عالي التباين في الوضعين */
  onAddSurface?: string;
  /** إطار زر الإضافة — ذهبي علامةً للهوية (حدّ عنصر تحكّم، يمرّ 3:1) */
  addBorder?: string;

  // ── إضافات v4.0.0 / Phase 4A-4 (اختيارية: لا تكسر أي مستهلك قائم) ──
  /**
   * سطح التبويب/القرص النشِط — نفس الزمردي الملكي `#047857` في الوضعين،
   * ونصّه `onActiveSurface` أبيض. مصدر واحد لكل `Segmented`/`Chip`/`TabBar`.
   */
  activeSurface?: string;
  /** النص/الأيقونة فوق التبويب النشِط — أبيض دائماً */
  onActiveSurface?: string;

  // ── إضافات v4.0.0 / Phase 4B-1 (اختيارية: لا تكسر أي مستهلك قائم) ──
  /**
   * سطح شريط التراجع — **زمردي ملكي داكن `#064E3B`** في الوضعين، بنصّ أبيض
   * وإطار ذهبي ناعم. ينهي الشريط الذهبي القديم (كان يبدو خردلياً شاذاً).
   */
  undoSurface?: string;
  /** النص/الأيقونة فوق شريط التراجع — أبيض ناصع (10.45:1 على الزمردي الداكن) */
  onUndoSurface?: string;
  /** إطار شريط التراجع — ذهبي فاتح ناعم (6.99:1 على السطح = حدّ عنصر تحكّم) */
  undoBorder?: string;
}

/**
 * الوضع الفاتح: Deep Teal — مبنيّ حرفياً من `lightColors`.
 *
 * قرارات التسمية (لأن الشاشات توقّعاتها ثابتة):
 * - `muted` يأخذ `muted` الفاتح (#5F6F6D) — القيمة المعتمدة من المالك،
 *   وتقيس 5.27:1 على البطاقة البيضاء و4.94:1 على خلفية الشاشة (AA).
 * - `incomeSoft`/`expenseSoft` يأخذان `incomeSoft`/`expenseSoft` الخفيفين
 *   (#E6F4F2 / #FDEAEA) لا الأسطح الصلبة.
 * - `transfer` فيروزي عميق `#115E59` (7.36 على الأبيض) بدل `gold` نفسه
 *   حتى يبقى الرقم مميّزاً عن أرقام الدخل.
 * - `primary` فيروزي `#0D9488` ونصّه أبيض — الزر الرئيسي في الفاتح فيروزي.
 *
 * نِسَب التباين المقاسة (bg #F6F8F7 / card #FFFFFF / cardAlt #EFF3F2 / modal #FFFFFF):
 *   text(#111827) 16.63 / 17.74 / 15.86 / 17.74 — muted(#5F6F6D) 4.94 / 5.27 / 4.72 / 5.27
 *   link/gold(#0F766E) 5.13 / 5.47 / 4.89 / 5.47 — goldAccent(#0D9488) 3.51 / 3.74 (نص كبير)
 *   income 5.13 / 5.47 / 4.89 — expense(#B42318) 5.73 / 6.57 / 5.6
 *   transfer(#115E59) 6.9 / 7.58 — onGold(#115E59) على goldSurface(#CCFBF1) 6.73
 *   onPrimary(#FFFFFF) على primary(#0D9488) 3.74 (AA كبير/عنصر تحكّم)
 *   onHeader(#FFFFFF) على gradient[0](#115E59) 7.58 — onHeaderMuted ≈ 6.4
 *   border(#DBE4E2) 1.3 فاصل زخرفي — controlBorder(#71807D) 4.13 حدّ عنصر تحكّم
 */
const light: Theme = {
  name: 'light',
  bg: lightColors.bg,
  card: lightColors.card,
  cardAlt: lightColors.cardAlt,
  modal: lightColors.modal,
  cardElevated: lightColors.cardElevated,
  inputBg: lightColors.cardAlt,
  text: lightColors.text,
  muted: lightColors.muted,
  border: lightColors.border,
  primary: lightColors.primary,
  primarySoft: lightColors.primarySoft,
  onPrimary: lightColors.onPrimary,
  // نوع `Theme.gradient` زوج ثابت — نقطتا البداية من تدرّج الرموز نفسه
  gradient: [lightColors.gradient[0], lightColors.gradient[1]] as const,
  income: lightColors.income,
  expense: lightColors.expense,
  transfer: lightColors.transfer,
  danger: lightColors.danger,
  incomeSoft: lightColors.incomeSoft,
  expenseSoft: lightColors.expenseSoft,
  shadow: lightColors.shadow,
  gold: lightColors.gold,
  goldSoft: lightColors.goldSoft,
  onHeader: lightColors.onHeader,
  headerCard: lightColors.headerCard,
  headerCardAlt: lightColors.headerCardAlt,
  onHeaderMuted: lightColors.onHeaderMuted,
  link: lightColors.link,
  onActiveSurfaceLabel: lightColors.onActiveSurfaceLabel,
  cardBorder: lightColors.cardBorder,
  cardElevation: 2,
  badgeBorder: lightColors.goldBorder,
  onGold: lightColors.onGold,
  addSurface: lightColors.addSurface,
  onAddSurface: lightColors.onAddSurface,
  addBorder: lightColors.addBorder,
  activeSurface: lightColors.activeSurface,
  onActiveSurface: lightColors.onActiveSurface,
  undoSurface: lightColors.undoSurface,
  onUndoSurface: lightColors.onUndoSurface,
  undoBorder: lightColors.undoBorder,
};

/**
 * الوضع الداكن: Royal Sapphire، مبنيّ حرفياً من Design Tokens.
 * نِسَب التباين المقاسة (bg #090D16 / card #111827 / cardAlt #172033):
 *   text(#F1F5F9) 17.74/16.19/14.85 — muted(#94A3B8) 7.58/6.92/6.34
 *   link/gold(#60A5FA) 7.64/6.98/6.40 — income 9.23 — expense 6.59
 *   transfer(#93C5FD) 9.84 — onPrimary(#FFFFFF) على primary(#3B82F6) 3.68 (AA كبير)
 *   onHeader(#F8FAFC) على gradient[0](#172033) 15.55
 *   border(#1F2937) 1.21 فاصل زخرفي — focus(#60A5FA) 6.98 حدّ عنصر تحكّم
 *
 * (cardBorder = border، cardElevation = 0، onGold = onPrimary).
 */
const dark: Theme = {
  name: 'dark',
  bg: colors.bg,
  card: colors.card,
  cardAlt: colors.cardAlt,
  modal: colors.modal,
  cardElevated: colors.cardElevated,
  inputBg: colors.cardElevated,
  text: colors.text,
  muted: colors.muted,
  border: colors.border,
  // v3.9.3: أساسي الداكن أزرق Sapphire `#3b82f6` بنصّ أبيض (3.68:1 — كبير/عنصر تحكّم)
  primary: colors.primary,
  primarySoft: colors.primarySoft,
  onPrimary: colors.onPrimary,
  // تدرّج الترويسة يبقى نقطتين لأن نوع `Theme.gradient` زوج ثابت
  gradient: [colors.gradient[0], colors.gradient[1]] as const,
  income: colors.income,
  expense: colors.expense,
  transfer: palette.gold[400],
  danger: colors.danger,
  incomeSoft: colors.incomeSurface,
  expenseSoft: colors.expenseSurface,
  shadow: colors.shadow,
  gold: colors.goldAccent,
  goldSoft: colors.goldSoft,
  onHeader: colors.onHeader,
  headerCard: colors.headerCard,
  headerCardAlt: colors.headerCardAlt,
  onHeaderMuted: colors.onHeaderMuted,
  link: colors.link,
  onActiveSurfaceLabel: colors.onActiveSurfaceLabel,
  cardBorder: colors.border,
  cardElevation: 0,
  badgeBorder: colors.goldBorder,
  onGold: colors.onPrimary,
  addSurface: colors.addSurface,
  onAddSurface: colors.onAddSurface,
  addBorder: colors.addBorder,
  activeSurface: colors.activeSurface,
  onActiveSurface: colors.onActiveSurface,
  undoSurface: colors.undoSurface,
  onUndoSurface: colors.onUndoSurface,
  undoBorder: colors.undoBorder,
};

export const themes = { light, dark };

/**
 * 🎨 v3.9.2 — تطبيع تفضيل المظهر: أي قيمة غير `light`/`dark` صريحة تصير `system`
 * (تثبيت جديد بلا قيمة، أو نسخة قديمة، أو محتوى تخزين فاسد). لا نرمي أبداً.
 */
export function normalizeThemePreference(raw: unknown): ThemePreference {
  if (raw === 'light' || raw === 'dark') return raw;
  return 'system';
}

/**
 * الوضع الفعلي المرسوم: تفضيل صريح ⇒ هو، و`system` ⇒ وضع الجهاز، وغياب وضع
 * الجهاز (منصّة لا توفّره، أو لحظة إقلاع) ⇒ الداكن `Royal Emerald Banking`.
 */
export function resolveThemeName(
  preference: unknown,
  systemScheme?: 'light' | 'dark' | null
): 'light' | 'dark' {
  const pref = normalizeThemePreference(preference);
  if (pref === 'light') return 'light';
  if (pref === 'dark') return 'dark';
  return systemScheme === 'light' ? 'light' : 'dark';
}

/**
 * ثيم الشاشات من تفضيل محفوظ: `themeOf('light')` و`themeOf('dark')` كما كانتا،
 * و`themeOf('system', scheme)` تحلّ إلى وضع النظام. التوقيع يقبل أي قيمة لأن
 * المستدعي يمرّر ما في التخزين (قد يكون قديماً أو فاسداً).
 */
export function themeOf(
  name: ThemePreference | string | null | undefined,
  systemScheme?: 'light' | 'dark' | null
): Theme {
  return resolveThemeName(name, systemScheme) === 'dark' ? dark : light;
}
