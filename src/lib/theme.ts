// src/lib/theme.ts
// ============================================================
// واجهة الثيم التي تقرأها الشاشات والمخزن (useStore().theme).
// المصدر البصري هو src/theme/design-tokens.ts — هذا الملف يعيد تركيب
// نفس القيم في الحقول التي تتوقّعها الشاشات، ولا يبتكر ألواناً جديدة.
//
// قواعد:
// - أسماء حقول `Theme` ثابتة تماماً (المخزن والشاشات تقرأها).
// - إشارة `themeOf()` لا تتغيّر.
// - الوضع الداكن (dark) هو الأساس: Royal Emerald Banking.
// - الوضع الفاتح (light) أُعيد بناؤه في v3.7.1 من `lightColors` حصراً:
//   Royal Ivory & Emerald Light — لا رقم لون يدوي واحد في هذا الملف.
// ============================================================

import { colors, lightColors, palette } from '../theme/design-tokens';
import type { ThemePreference } from './types';

export interface Theme {
  name: 'light' | 'dark';
  bg: string;
  card: string;
  cardAlt: string;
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

  // ── إضافات v3.7.1 (اختيارية: لا تكسر أي مستهلك قائم) ──
  /** حدّ البطاقة — في الفاتح #C8D5CE، وفي الداكن نفس border */
  cardBorder?: string;
  /** ارتفاع البطاقة (elevation) — 0 في الداكن، 2 في الفاتح */
  cardElevation?: number;
  /** حدّ الشرائح/الأوسمة (Badge/Tag) */
  badgeBorder?: string;
  /** النص فوق أي مساحة ذهبية صلبة */
  onGold?: string;
}

/**
 * الوضع الفاتح: Royal Ivory & Emerald Light — مبنيّ حرفياً من `lightColors`.
 *
 * قرارات التسمية (لأن الشاشات توقّعاتها ثابتة):
 * - `muted` يأخذ `textSub` الفاتح (#384E45) لا `muted` (#4A6157): التفاصيل
 *   الصغيرة (caption/hint) تحتاج مستوى قراءة أعلى، والاثنان يمرّان AA.
 * - `incomeSoft`/`expenseSoft` يأخذان `incomeSoft`/`expenseSoft` الخفيفين
 *   (#E3F7EC / #FBE7E7) لا الأسطح الصلبة.
 * - `transfer` ذهبي عميق `#6E5415` (7.14 على الأبيض) بدل ذهب `gold` نفسه
 *   حتى يبقى الرقم مميّزاً عن أرقام الدخل.
 * - `primary` زمردي `#0F3D2E` ونصّه أبيض — الزر الرئيسي في الفاتح زمردي.
 *
 * نِسَب التباين المقاسة (bg #F2F5F3 / card #FFFFFF / cardAlt #E6EEEA / modal #FFFFFF):
 *   text    16.44 / 18.05 / 15.29 / 18.05 — muted(#384E45) 8.16 / 8.96 / 7.59 / 8.96
 *   gold(#856419) 4.99 / 5.48 / 4.64 / 5.48 — gold على goldSoft 4.99
 *   income 4.90 / 5.38 / 4.56 / 5.38 — expense 5.99 / 6.57 / 5.57 / 6.57
 *   transfer(#6E5415) 6.50 / 7.14 / 6.04 / 7.14
 *   onPrimary(#FFFFFF) على primary(#0F3D2E) 12.16
 *   onGold(#0B1914) على goldSurface(#D4AF37) 8.58
 *   onHeader(#FFFFFF) على gradient[0](#0F3D2E) 12.16 وgradient[1](#1B5540) 8.68
 *   onHeaderMuted(rgba(255,255,255,0.82) فوق #0F3D2E ≈ #D4DCD9) 8.71
 *   income على incomeSoft(#E3F7EC) 4.82 — expense على expenseSoft(#FBE7E7) 5.54
 *   primary على primarySoft(#DDEBE4) 9.89
 */
const light: Theme = {
  name: 'light',
  bg: lightColors.bg,
  card: lightColors.card,
  cardAlt: lightColors.cardAlt,
  text: lightColors.text,
  muted: lightColors.textSub,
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
  cardBorder: lightColors.cardBorder,
  cardElevation: 2,
  badgeBorder: lightColors.goldBorder,
  onGold: lightColors.onGold,
};

/**
 * الوضع الداكن: Royal Emerald Banking، مبنيّ حرفياً من Design Tokens.
 * نِسَب التباين (bg #0B1914 / card #0E211A / cardAlt #11261E):
 *   text 16.78/15.60/14.79 — muted 7.72/7.18/6.81 — gold(#D4AF37) 8.58/7.98/7.57
 *   gold(#F5D061 كما primary) 12.10/11.25/10.67 — onPrimary(#07120E) على primary 12.78
 *   income 9.39/8.73/8.28 — expense 6.85/6.37/6.03 — transfer(#E3C456) 10.66/9.92/9.40
 *   onHeader #F5F7F6 على تدرّج الترويسة (#152E25) 13.47
 *
 * لم يتغيّر سلوك الوضع الداكن في v3.7.1: أُضيفت الحقول الاختيارية فقط
 * (cardBorder = border، cardElevation = 0، onGold = onPrimary).
 */
const dark: Theme = {
  name: 'dark',
  bg: colors.bg,
  card: colors.card,
  cardAlt: colors.cardAlt,
  text: colors.text,
  muted: colors.muted,
  border: colors.border,
  // الذهب هو `primary` في الداكن: نصه دائماً onPrimary (زمردي عميق) لا الأبيض
  primary: colors.gold,
  primarySoft: colors.goldSoft,
  onPrimary: colors.onPrimary,
  // تدرّج الترويسة يبقى نقطتين لأن نوع `Theme.gradient` زوج ثابت
  gradient: [palette.emerald[750], palette.emerald[900]] as const,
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
  cardBorder: colors.border,
  cardElevation: 0,
  badgeBorder: colors.goldBorder,
  onGold: colors.onPrimary,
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
