// src/theme/design-tokens.ts
// ============================================================
// Mahfazati Luxury Design System — v3.7.1
// الوضعان: "Royal Emerald Banking" (داكن) + "Royal Ivory & Emerald Light" (فاتح).
// المصدر الوحيد للحقيقة: ألوان، مساحات، radii، طباعة، تخطيط، breakpoints، اتجاه.
//
// قواعد التعاون (اقرأها قبل التعديل):
// 1. الملف نقيّ تماماً: لا آثار جانبية، لا قراءة تخزين، لا I18nManager.
//    الاتجاه RTL/LTR يأتي من `layoutForLocale()` هنا ومنه وحده، ومستهلكه
//    الوحيد هو `useAppLayout()` في ui.tsx. لا اعتماد على لغة الجهاز إطلاقاً.
// 2. كل صدْرة موجودة في العقد المبدئي (المنسّق) بقيت باسمها ومعناها نفسه؛
//    التغييرات هنا إضافات + ضبط تباين موثّق. `colors` (الداكن) لم يُحذف منه
//    ولا أُعيد تسمية أي مفتاح — الفاتح lives في `lightColors` بجانبه.
// 3. كل لون نصّي معروض في هذا الملف موثّق بنسبة تباينه المقاسة مقابل
//    surfaces (bg / card / cardAlt / modal) حسب WCAG 2.2 AA:
//    نص عادي >= 4.5:1، نص كبير (>= 24px أو >= 18.66px عريض) >= 3:1،
//    عنصر غير نصّي (أيقونة/حد/حالة) >= 3:1.
//    منذ v3.7.1 صار التوثيق يخدم الوضعين معاً: `contrastRules` للداكن
//    و`contrastRulesLight` للفاتح، على أن لكل وضع أسطُحه (`contrastSurfaces`
//    و`contrastSurfacesLight`)، والدالة `contrastViolations()` تمرّ على
//    المخططين وتُعيد كل تجاوز — هي ما تستخدمه الاختبارات.
// 4. الذهب Accent فقط (6%–12% من الشاشة)، ولا يُستخدم لتغطية مساحات كبيرة.
//    في الوضع الفاتح الذهب `#856419` عامل **نصّ/حد**، وأي مساحة ذهبية صلبة
//    تستخدم `goldSurface` لأن نصّ `onGold` فوق `gold` مباشرةً يقيس 3.30:1 فقط.
// 5. الحدود الشعرية (border/borderStrong) فاصلات زخرفية لا حدود عناصر تحكّم،
//    ولذلك تُقاس بقاعدة الرؤية لا 3:1 (WCAG 1.4.11 يستثني العناصر غير النشطة).
//    حدود عناصر التحكّم الحقيقية هي `focus` و`controlBorder` وتُختبر عند 3:1.
// ============================================================

import { Platform, PixelRatio } from 'react-native';

export type LayoutClass = 'compact' | 'medium' | 'expanded';

/** تصنيف التباين المطلوب لكل رمز نصّي (WCAG 2.2 AA) */
export type ContrastRule = 'normal' | 'large' | 'non-text';

/** حدود WCAG AA — تُستخدم في الاختبارات وفي فحص التباين وقت التشغيل */
export const AA = {
  /** نص عادي أصغر من 24px (أو أصغر من 18.66px عريض) */
  normal: 4.5,
  /** نص كبير: >= 24px، أو >= 18.66px بوزن عريض */
  large: 3,
  /** عناصر واجهة غير نصية: أيقونات، حدود، حالات، مؤشرات */
  'non-text': 3,
} as const;

// ── Palette ──────────────────────────────────────────────────
// الزمردي هو الخلفية، الذهبي تمييز، والأخضر/الأحمر دلالة مالية فقط.
export const palette = {
  emerald: {
    1000: '#040A07',
    950: '#07120E',
    900: '#0B1914',
    850: '#0E211A',
    800: '#11261E',
    750: '#152E25',
    700: '#19372B',
    600: '#24513F',
    500: '#317058',
    300: '#73A58E',
    100: '#D9E8E0',
  },
  gold: {
    700: '#9D7D1D',
    600: '#B89326',
    500: '#D4AF37',
    400: '#E3C456',
    300: '#F5D061',
    100: '#FFF4C2',
  },
  neutral: {
    0: '#FFFFFF',
    50: '#F8FAF9',
    100: '#EDF2EF',
    200: '#D9E2DD',
    300: '#B7C8BE',
    400: '#8FA49A',
    500: '#6F847A',
    600: '#4D6158',
    700: '#34463E',
    800: '#202F29',
    900: '#121C17',
    1000: '#050806',
  },
  // `soft` شفاف للتراكب على البطاقات، و`surface` معتم للحالات التي
  // تحتاج خلفية صلبة (لأن الشفافية تغيّر نسبة التباين فعلياً).
  income: {
    text: '#34D399',
    base: '#10B981',
    soft: 'rgba(16,185,129,0.14)',
    surface: '#12281B',
    border: 'rgba(52,211,153,0.32)',
  },
  expense: {
    text: '#FF7187',
    base: '#F43F5E',
    soft: 'rgba(244,63,94,0.14)',
    surface: '#331A19',
    border: 'rgba(255,113,135,0.32)',
  },
  warning: {
    text: '#FBBF24',
    base: '#F59E0B',
    soft: 'rgba(245,158,11,0.14)',
    border: 'rgba(251,191,36,0.32)',
  },
  info: {
    text: '#7DD3FC',
    base: '#38BDF8',
    soft: 'rgba(56,189,248,0.14)',
    border: 'rgba(125,211,252,0.30)',
  },
} as const;

// ── Semantic colors ──────────────────────────────────────────
// نسب التباين المقاسة (bg #0B1914 / card #0E211A / cardAlt #11261E / modal #10271E):
//   text       16.78 / 15.60 / 14.79 / 14.66
//   textSub    11.45 / 10.65 / 10.09 / 10.01
//   muted       7.72 /  7.18 /  6.81 /  6.75
//   disabled    5.24 /  4.87 /  4.62 /  4.58  ← ضُبط من #6F847A (كان 4.52/4.20/3.98 = رسوب AA)
//   gold       12.10 / 11.25 / 10.67 / 10.58
//   goldAccent  8.58 /  7.98 /  7.57 /  7.50
//   income      9.39 /  8.73 /  8.28 /  8.21
//   expense     6.85 /  6.37 /  6.03 /  5.98
//   warning    10.81 / 10.05 /  9.53 /  9.45
//   info       10.83 / 10.07 /  9.54 /  9.46
export const colors = {
  // الخلفيات
  canvas: palette.emerald[1000],
  bg: palette.emerald[900],
  card: palette.emerald[850],
  cardAlt: palette.emerald[800],
  cardElevated: palette.emerald[750],
  cardPressed: palette.emerald[700],
  modal: '#10271E',
  navigation: 'rgba(11,25,20,0.96)',
  scrim: 'rgba(2,8,5,0.76)',
  shadow: 'rgba(2,8,5,0.55)',

  // النصوص
  text: '#F5F7F6',
  textSub: '#C4D1CA',
  muted: '#9BAEA4',
  /**
   * `disabled` عنصر غير نصّي بحسب التوثيق (أيقونة/حد/حالة معطّلة) وقاعدته
   * 3:1 فقط. قيمته القديمة #6F847A قاست 4.52 / 4.20 / 3.98 على
   * bg/card/cardAlt — أي أنها رسبت 4.5:1 على card وcardAlt.
   * القيمة الحالية #7A8F85 تحفظ عائلة التدرّج الزمردي وتتجاوز 4.5:1 على
   * الأسطح الأربعة، فهي آمنة حتى لو استُخدمت لنصّ معطّل (وهو ما لا يُنصح به).
   * لا تستخدمها لـPlaceholder — استخدم `muted` (7.18:1 على card).
   */
  disabled: '#7A8F85',
  textInverse: palette.emerald[950],

  // الحدود
  borderSubtle: 'rgba(217,232,224,0.08)',
  border: 'rgba(217,232,224,0.14)',
  borderStrong: 'rgba(217,232,224,0.24)',
  goldSubtle: 'rgba(212,175,55,0.22)',
  goldBorder: 'rgba(212,175,55,0.52)',
  focus: palette.gold[300],

  // الذهب (Accent)
  gold: palette.gold[300],
  goldAccent: palette.gold[500],
  goldPressed: palette.gold[600],
  goldSoft: 'rgba(212,175,55,0.11)',
  onPrimary: palette.emerald[950],

  // الدلالات المالية
  income: palette.income.text,
  incomeBase: palette.income.base,
  incomeSoft: palette.income.soft,
  incomeSurface: palette.income.surface,
  expense: palette.expense.text,
  expenseBase: palette.expense.base,
  expenseSoft: palette.expense.soft,
  expenseSurface: palette.expense.surface,
  warning: palette.warning.text,
  warningSoft: palette.warning.soft,
  info: palette.info.text,
  infoSoft: palette.info.soft,
  success: palette.income.text,
  danger: palette.expense.text,

  // ترويسة بطاقة الرصيد (النص فوق التدرّج الزمردي)
  onHeader: '#F5F7F6',
  headerCard: 'rgba(212,175,55,0.10)',
  headerCardAlt: 'rgba(212,175,55,0.06)',
  onHeaderMuted: 'rgba(245,247,246,0.80)',

  // الرسوم البيانية (أشكال فقط، ليست نصوصاً)
  chart: {
    gold: palette.gold[400],
    income: palette.income.text,
    expense: palette.expense.text,
    cyan: '#67E8F9',
    violet: '#C4B5FD',
    orange: '#FDBA74',
    rose: '#FDA4AF',
    grid: 'rgba(217,232,224,0.10)',
  },

  // تدرّجات جاهزة للمكوّنات
  gradient: [palette.emerald[750], palette.emerald[850], palette.emerald[950]] as const,
  goldButton: [palette.gold[300], palette.gold[500], palette.gold[600]] as const,
} as const;

/**
 * خريطة قواعد التباين لكل رمز يُستخدم كنص.
 * الاختبارات تمرّ على كل مفتاح هنا وتقارنه بـbg/card/cardAlt/modal
 * وفق القاعدة الموثّقة نفسها — لا أكثر ولا أقل.
 */
export const contrastRules = {
  text: 'normal',
  textSub: 'normal',
  muted: 'normal',
  /** موثّق كعنصر غير نصّي (3:1) رغم أنه يتجاوز 4.5:1 حالياً */
  disabled: 'non-text',
  gold: 'normal',
  goldAccent: 'normal',
  income: 'normal',
  expense: 'normal',
  warning: 'normal',
  info: 'normal',
  onHeader: 'normal',
  onHeaderMuted: 'normal',
} as const;

export type TextToken = keyof typeof contrastRules;

/** الأسطح التي يُقاس عليها التباين في الاختبارات وفي مراجعة التصميم */
export const contrastSurfaces = ['bg', 'card', 'cardAlt', 'modal'] as const;

export type ContrastSurface = (typeof contrastSurfaces)[number];

// ── Light scheme: Royal Ivory & Emerald Light ─────────────────
/**
 * نفس بنية `colors` (نفس المفاتيح حرفياً، شاملةً `chart` و`gradient` و`goldButton`)
 * لكن بقيم نصّية قابلة للتغيير بدل الأنواع الحرفية التي يفرضها `as const`.
 * الأنواع هنا للتحقق وقت الترجمة فقط: أي مفتاح ناقص = خطأ tsc.
 */
type WidenTheme<T> = {
  readonly [K in keyof T]: T[K] extends string
    ? string
    : T[K] extends readonly string[]
      ? readonly string[]
      : WidenTheme<T[K]>;
};

/** خريطة ألوان كاملة بنفس مفاتيح `colors` */
export type ColorScheme = WidenTheme<typeof colors>;

/**
 * إضافات الوضع الفاتح التي لا مقابل لها في الداكن:
 * - `primary` / `primarySoft` / `onPrimary`: الزر الرئيسي زمردي فاتح الوضع
 *   (في الداكن الذهب هو primary، لذلك لا يوجد مفتاح `primary` في `colors`).
 * - `onGold` / `onPrimaryGold` / `goldSurface`: المساحات الذهبية الصلبة.
 * - `cardBorder` / `controlBorder`: حدود البطاقات وحدود عناصر التحكّم.
 * - `transfer`: ذهبي عميق لأرقام التحويل (أغمق من `gold` ليُقرأ كنصّ).
 */
export type ColorSchemeLight = ColorScheme & {
  readonly primary: string;
  readonly primarySoft: string;
  readonly onPrimaryGold: string;
  readonly onGold: string;
  readonly goldSurface: string;
  readonly cardBorder: string;
  readonly controlBorder: string;
  readonly transfer: string;
  // ── v3.8.1: light-mode balance card (Royal Ivory) — dedicated tokens ──
  // These live beside (never replace) `gradient`/`onHeader` so SplashIntro's
  // white-on-emerald light splash and the whole dark scheme stay untouched.
  // Measured WCAG 2.2 ratios against the three gradient stops
  // (#EBF3EF / #E3ECE6 / #F7F1E1):
  //   onBalance       #0B1914  15.99 / 14.96 / 16.01  → AAA (>= 7:1, ~15:1 goal)
  //   onBalanceSub    #3B5248   7.48 /  7.00 /  7.49  → AAA normal text
  //   onBalanceAccent #856419   4.85 /  4.54 /  4.86  → AA normal text
  //   onBalanceIncome #0B6B3F   5.83 /  5.46 /  5.84  → AA normal text. The
  //     shared light income #0F7A49 measures only 4.46 on the middle stop, so
  //     the net-profit figure on the card uses this deeper green (dark mode
  //     keeps its exact semantic colors via the component's isLight branch).
  //   balanceChip rgba(255,255,255,0.66): over every stop the composited chip
  //     keeps onBalance >= 17.0, onBalanceSub >= 7.9, onBalanceAccent >= 5.1.
  readonly balanceGradient: readonly [string, string, string];
  readonly balanceBorder: string;
  readonly onBalance: string;
  readonly onBalanceSub: string;
  readonly onBalanceAccent: string;
  readonly onBalanceIncome: string;
  readonly balanceChip: string;
  readonly balanceChipBorder: string;
};

// نسب التباين المقاسة للوضع الفاتح
// (bg #F2F5F3 / card #FFFFFF / cardAlt #E6EEEA / modal #FFFFFF):
//   text        16.44 / 18.05 / 15.29 / 18.05
//   textSub      8.16 /  8.96 /  7.59 /  8.96
//   muted        6.10 /  6.69 /  5.67 /  6.69
//   disabled     3.25 /  3.57 /  3.02 /  3.57  ← قاعدة non-text (3:1) لا 4.5
//   gold         4.99 /  5.48 /  4.64 /  5.48  ← الذهب كنصّ
//   goldAccent   3.55 /  3.90 /  3.30 /  3.90  ← نص كبير/أيقونات (3:1) لا نص صغير
//   goldPressed  6.50 /  7.14 /  6.04 /  7.14
//   income       4.90 /  5.38 /  4.56 /  5.38
//   expense      5.99 /  6.57 /  5.57 /  6.57
//   warning      5.40 /  5.93 /  5.02 /  5.93
//   info         6.61 /  7.25 /  6.14 /  7.25
//   primary     11.08 / 12.16 / 10.30 / 12.16  ← وonPrimary (#FFFFFF) عليه 12.16
//   onGold (#0B1914) على goldSurface (#D4AF37) 8.58 — وعلى goldButton#1 10.57
//   onGold (#0B1914) على gold (#856419) مباشرةً 3.30 ← لذلك الزر الذهبي لا يُملأ بـ`gold`
//   focus (#0F3D2E) 11.08 / 12.16 / 10.30 / 12.16 ← حدّ عنصر تحكّم يمرّ 3:1 بفارق
//   controlBorder (#7C8B84) 3.25 / 3.57 / 3.02 / 3.57 ← حدّ عنصر تحكّم عند 3:1
//   border #C8D5CE 1.38/1.51/1.28/1.51 وborderStrong #A8BFB4 1.78/1.95/1.65/1.95
//     → فاصلات زخرفية (راجع القاعدة 5 في رأس الملف) لا تُستخدم حدّاً لعنصر تحكّم.
export const lightColors: ColorSchemeLight = {
  // الخلفيات
  canvas: '#EDF1EE',
  bg: '#F2F5F3',
  card: '#FFFFFF',
  cardAlt: '#E6EEEA',
  cardElevated: '#F7FAF8',
  cardPressed: '#DCE7E1',
  modal: '#FFFFFF',
  navigation: 'rgba(255,255,255,0.97)',
  scrim: 'rgba(11,25,20,0.55)',
  shadow: 'rgba(11,25,20,0.12)',

  // النصوص
  text: '#0B1914',
  textSub: '#384E45',
  muted: '#4A6157',
  /** موثّق كعنصر غير نصّي (3:1): يُستخدم لأيقونة/حدّ/حالة معطّلة لا لنصّ يُقرأ */
  disabled: '#7C8B84',
  textInverse: '#FFFFFF',

  // الحدود
  borderSubtle: 'rgba(11,25,20,0.08)',
  border: '#C8D5CE',
  borderStrong: '#A8BFB4',
  goldSubtle: 'rgba(133,100,25,0.18)',
  goldBorder: '#856419',
  focus: '#0F3D2E',
  /** حدّ البطاقات في الفاتح: نفس `border` لكن باسم صريح يقرأه `Card` */
  cardBorder: '#C8D5CE',
  /** حدّ عنصر تحكّم (Input/Checkbox) حين يلزم حدّ يمرّ 3:1 لا مجرّد فاصل */
  controlBorder: '#7C8B84',

  // الذهب
  gold: '#856419',
  goldAccent: '#9D7D1D',
  goldPressed: '#6E5415',
  goldSoft: '#FAF4E4',
  goldSurface: '#D4AF37',
  onGold: '#0B1914',
  onPrimaryGold: '#0B1914',

  // الزر الرئيسي (زمردي فاتح الوضع)
  primary: '#0F3D2E',
  primarySoft: '#DDEBE4',
  onPrimary: '#FFFFFF',

  // الدلالات المالية
  income: '#0F7A49',
  incomeBase: '#12A05F',
  incomeSoft: '#E3F7EC',
  incomeSurface: '#DFF6EA',
  expense: '#B42318',
  expenseBase: '#CE3B2E',
  expenseSoft: '#FBE7E7',
  expenseSurface: '#FBE4E4',
  warning: '#8A5A00',
  warningSoft: 'rgba(138,90,0,0.12)',
  info: '#0B5C87',
  infoSoft: 'rgba(11,92,135,0.10)',
  success: '#0F7A49',
  danger: '#B42318',
  /** ذهبي عميق لرقم التحويل: 7.14 على الأبيض و6.04 على cardAlt */
  transfer: '#6E5415',

  // ── v3.8.1 Royal Ivory balance card (light mode only) ────────
  // Distinct from `gradient`/`onHeader` above, which keep serving SplashIntro.
  // Border is a clear gold frame at 1.5dp (width applied by RoyalBalanceCard).
  balanceGradient: ['#EBF3EF', '#E3ECE6', '#F7F1E1'],
  balanceBorder: '#C9A449',
  onBalance: '#0B1914',
  onBalanceSub: '#3B5248',
  onBalanceAccent: '#856419',
  onBalanceIncome: '#0B6B3F',
  balanceChip: 'rgba(255,255,255,0.66)',
  balanceChipBorder: 'rgba(201,164,73,0.50)',

  // الترويسة فوق التدرّج الزمردي (يبقى داكناً في الوضع الفاتح أيضاً)
  onHeader: '#FFFFFF',
  headerCard: 'rgba(212,175,55,0.14)',
  headerCardAlt: 'rgba(212,175,55,0.09)',
  onHeaderMuted: 'rgba(255,255,255,0.82)',

  // الرسوم البيانية: ألوان تعمل على أبيض
  chart: {
    gold: '#8A6A1A',
    income: '#0F7A49',
    expense: '#B42318',
    cyan: '#0E7490',
    violet: '#6D28D9',
    orange: '#B45309',
    rose: '#BE123C',
    grid: 'rgba(11,25,20,0.10)',
  },

  // تدرّج الترويسة/السبلاش: زمردي عميق يُقرأ عليه النصّ الأبيض (12.16 و8.68).
  // ملاحظة v3.8.1: بطاقة الرصيد الفاتحة لم تعد تستهلك هذا التدرّج — انظر
  // `balanceGradient` أعلاه (Royal Ivory)، حتى لا يتغيّر شكل السبلاش الفاتح.
  gradient: ['#0F3D2E', '#1B5540', '#24513F'] as const,
  // زر ذهبي متدرّج: كل محطاته تُقرأ بـonGold (12.10 / 8.58 / 6.22)
  goldButton: ['#F5D061', '#D4AF37', '#B89326'] as const,
};

/**
 * قواعد تباين الوضع الفاتح — نفس منطق `contrastRules` لكن على أسطح الفاتح.
 * لا يحتوي `onPrimary`/`onGold` لأن مكانهما ليس هذه الأسطح بل `primary`
 * و`goldSurface`، ويُختبران في أزواج صريحة.
 */
export const contrastRulesLight = {
  text: 'normal',
  textSub: 'normal',
  muted: 'normal',
  /** عنصر غير نصّي (3:1) — لا يُستخدم لنصّ يُقرأ */
  disabled: 'non-text',
  gold: 'normal',
  /** نص كبير/أيقونة فقط: 3.90 على الأبيض (< 4.5) فلذلك قاعدته 3:1 */
  goldAccent: 'large',
  income: 'normal',
  expense: 'normal',
  warning: 'normal',
  info: 'normal',
} as const;

export type TextTokenLight = keyof typeof contrastRulesLight;

/** أسطح الوضع الفاتح التي يُقاس عليها التباين */
export const contrastSurfacesLight = ['bg', 'card', 'cardAlt', 'modal'] as const;

export type ContrastSurfaceLight = (typeof contrastSurfacesLight)[number];

/** المخططان معاً — نقطة واحدة يقرأ منها `useTheme()` والاختبارات */
export const surfaceSchemes = {
  dark: colors,
  light: lightColors,
} as const;

export type SurfaceSchemeName = keyof typeof surfaceSchemes;

/**
 * 🪟 هوية نوافذ التأكيد (`ThemedConfirmDialog`) — v3.9.2.
 *
 * السبب: نافذة التأكيد كانت تعتمد `theme.card` الخام، فبدت على الوضع الداكن
 * سطحاً بلا عمق، وعلى العاجي سطحاً أبيض بلا إطار واضح. هنا لوحة **خاصة بالنافذة**
 * وحدها (لا تغيير على رموز الشاشات):
 *  - الداكن `Royal Emerald Banking`: سطح زمردي أعمق من البطاقة العادية
 *    (`#0E1F1A`) مع سطح ثانوي `#132A23`، وحدود ذهبية/زمردية خفيفة
 *    `rgba(212,175,55,0.25)`، ونصوص عاجية عالية التباين (#F5F7F6 على #0E1F1A = 15.9:1).
 *  - الفاتح `Royal Ivory`: سطح عاجي دافئ `#FAF8F3` وسطح ثانوي `#FFFFFF`، وحدود
 *    رمادية دافئة `#DED6C6`، ونص داكن `#0B1914` (15.3:1) — والأزرار متناغمة مع
 *    هوية التطبيق (أساسي زمردي `#0F3D2E`، خطر ياقوتي متزن `#B42318`).
 * كل رقم هنا معتمد؛ لا يُكتب أي لون داخل المكوّن (القرار «لا لون خارج هذا الملف»).
 */
export const confirmDialog = {
  dark: {
    surface: '#0E1F1A',
    surfaceAlt: '#132A23',
    scrim: 'rgba(0,0,0,0.62)',
    border: 'rgba(212,175,55,0.25)',
    borderDanger: 'rgba(255,113,135,0.42)',
    text: '#F5F7F6',
    muted: '#9BAEA4',
    primary: '#152E25',
    onPrimary: '#F5F7F6',
    danger: '#FF7187',
    dangerSurface: '#331A19',
    cancelSurface: '#132A23',
  },
  light: {
    surface: '#FAF8F3',
    surfaceAlt: '#FFFFFF',
    scrim: 'rgba(11,25,20,0.48)',
    border: '#DED6C6',
    borderDanger: '#E4A3A0',
    text: '#0B1914',
    muted: '#4A6157',
    primary: '#0F3D2E',
    onPrimary: '#FFFFFF',
    danger: '#B42318',
    dangerSurface: '#FBEDEC',
    cancelSurface: '#FFFFFF',
  },
} as const;

export type ConfirmDialogScheme = (typeof confirmDialog)['dark'];

// ── Spacing & Radius ─────────────────────────────────────────
export const spacing = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  7: 28,
  8: 32,
  10: 40,
  12: 48,
  14: 56,
  16: 64,
  20: 80,
} as const;

export const radius = {
  xs: 8,
  sm: 10,
  input: 12,
  button: 14,
  card: 18,
  cardLarge: 22,
  modal: 24,
  sheetTop: 28,
  pill: 999,
} as const;

export const borderWidth = { hairline: 0.5, default: 1, selected: 1.5, focus: 2 } as const;

export const opacity = { disabled: 0.42, secondary: 0.72, pressed: 0.86, overlay: 0.76 } as const;

export const iconSize = { xs: 16, sm: 20, md: 24, lg: 28, xl: 32, hero: 40 } as const;

// ── Touch targets ────────────────────────────────────────────
/** كل هدف لمس 48dp على الأقل — بوابة قبول التصميم */
export const touch = { min: 48, comfortable: 52, large: 56 } as const;

// ── Shadows ──────────────────────────────────────────────────
export const shadows = {
  none: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  card: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 18,
    elevation: 4,
  },
  raised: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.28,
    shadowRadius: 24,
    elevation: 8,
  },
  modal: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.38,
    shadowRadius: 34,
    elevation: 14,
  },
  gold: {
    shadowColor: palette.gold[500],
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 6,
  },
} as const;

// ── Gradients ────────────────────────────────────────────────
export const gradients = {
  balance: [palette.emerald[750], palette.emerald[850], palette.emerald[950]] as const,
  balanceHighlight: [
    'rgba(245,208,97,0.13)',
    'rgba(212,175,55,0.02)',
    'rgba(212,175,55,0)',
  ] as const,
  goldButton: [palette.gold[300], palette.gold[500], palette.gold[600]] as const,
  modal: [palette.emerald[750], '#10271E'] as const,
  progressGold: [palette.gold[300], palette.gold[500]] as const,
  progressIncome: [palette.income.text, palette.income.base] as const,
} as const;

// ── Motion ───────────────────────────────────────────────────
// كل الحركات تُلغى عند تفعيل Reduce Motion — القيم هنا مرجع لا إلزام.
export const motion = {
  duration: { instant: 80, fast: 140, normal: 220, slow: 320, sheet: 380 } as const,
  spring: {
    responsive: { damping: 22, stiffness: 260, mass: 0.9 },
    gentle: { damping: 24, stiffness: 180, mass: 1 },
  },
} as const;

// ── Breakpoints & Layout ─────────────────────────────────────
// compact < 600dp | medium 600..767dp | expanded >= 768dp
// Redmi Pad 2: 800dp عمودي (expanded) و 1280dp أفقي (expanded أيضاً)
// ملاحظة: حدود LayoutClass هي أعلاه؛ Master-Detail يبدأ عند expandedMin نفسه.
export const breakpoints = {
  compactMax: 599,
  mediumMin: 600,
  expandedMin: 768,
  /** حد تقسيم Master-Detail — يُستخدم مع expandedMin نفسه */
  masterDetailMin: 768,
  /** شاشات عريضة جداً: نزيد المحتوى حداً أقصى فقط، لا نغيّر التصنيف */
  wideMin: 1200,
} as const;

export const layout = {
  compact: {
    columns: 4,
    gutter: 16,
    margin: 16,
    navigation: 'bottom' as const,
    railWidth: 0,
    /** 0 = بلا حد أقصى (الهاتف لا يحتاج سقف عرض) */
    contentMaxWidth: 0,
  },
  medium: {
    columns: 8,
    gutter: 20,
    margin: 24,
    navigation: 'rail' as const,
    railWidth: 80,
    contentMaxWidth: 760,
  },
  expanded: {
    columns: 12,
    gutter: 24,
    margin: 32,
    navigation: 'rail' as const,
    railWidth: 228,
    contentMaxWidth: 1080,
  },
  rail: { collapsedWidth: 80, expandedWidth: 228 },
  masterDetail: { minPaneWidth: 320, masterRatio: 0.38 },
  modal: { phoneMargin: 16, tabletMaxWidth: 620, formMaxWidth: 720 },
  card: { phonePadding: 16, tabletPadding: 20 },
} as const;

// ── Typography ───────────────────────────────────────────────
export const typography = {
  // كل عائلة خطوط متاحة على المنصّتين بلا إضافة ملفات خطوط
  fontFamily: {
    regular: Platform.select({ android: 'sans-serif', ios: 'System', default: 'System' }),
    medium: Platform.select({ android: 'sans-serif-medium', ios: 'System', default: 'System' }),
    bold: Platform.select({ android: 'sans-serif', ios: 'System', default: 'System' }),
    /** الأرقام المالية: monospace ثابت العرض يمنع "رقص" الأرقام */
    mono: Platform.select({ android: 'monospace', ios: 'Menlo', default: 'monospace' }),
  },
  weight: { regular: '400', medium: '500', semibold: '600', bold: '700', heavy: '800' },
  phone: {
    display: { fontSize: 32, lineHeight: 40, letterSpacing: -0.6 },
    balance: { fontSize: 30, lineHeight: 38, letterSpacing: -0.4 },
    h1: { fontSize: 26, lineHeight: 34, letterSpacing: -0.3 },
    h2: { fontSize: 21, lineHeight: 29, letterSpacing: -0.2 },
    h3: { fontSize: 18, lineHeight: 26, letterSpacing: 0 },
    bodyLarge: { fontSize: 17, lineHeight: 27, letterSpacing: 0 },
    body: { fontSize: 15, lineHeight: 24, letterSpacing: 0 },
    label: { fontSize: 14, lineHeight: 21, letterSpacing: 0 },
    caption: { fontSize: 12, lineHeight: 18, letterSpacing: 0.1 },
    overline: { fontSize: 11, lineHeight: 16, letterSpacing: 0.6 },
  },
  tablet: {
    display: { fontSize: 40, lineHeight: 49, letterSpacing: -0.8 },
    balance: { fontSize: 38, lineHeight: 46, letterSpacing: -0.6 },
    h1: { fontSize: 32, lineHeight: 40, letterSpacing: -0.5 },
    h2: { fontSize: 25, lineHeight: 34, letterSpacing: -0.3 },
    h3: { fontSize: 20, lineHeight: 29, letterSpacing: 0 },
    bodyLarge: { fontSize: 18, lineHeight: 29, letterSpacing: 0 },
    body: { fontSize: 16, lineHeight: 26, letterSpacing: 0 },
    label: { fontSize: 15, lineHeight: 23, letterSpacing: 0 },
    caption: { fontSize: 13, lineHeight: 19, letterSpacing: 0.1 },
    overline: { fontSize: 12, lineHeight: 17, letterSpacing: 0.7 },
  },
} as const;

// ── Components ───────────────────────────────────────────────
export const components = {
  button: {
    height: { sm: 44, md: 52, lg: 56 },
    horizontalPadding: { sm: 14, md: 18, lg: 22 },
    radius: radius.button,
    iconGap: spacing[2],
  },
  input: {
    minimumHeight: 54,
    multilineMinHeight: 112,
    horizontalPadding: spacing[4],
    verticalPadding: spacing[3],
    radius: radius.input,
  },
  card: {
    radius: radius.card,
    paddingPhone: spacing[4],
    paddingTablet: spacing[5],
    borderWidth: borderWidth.default,
  },
  balanceCard: {
    minimumHeightPhone: 196,
    minimumHeightTablet: 228,
    radius: radius.cardLarge,
    borderWidth: borderWidth.default,
  },
  transactionRow: { minimumHeight: 72, iconContainer: 44, gap: spacing[3] },
  tabBar: { height: 72, horizontalMargin: 12, bottomMargin: 8, radius: 22, icon: 24, labelSize: 11 },
  modal: {
    radius: radius.modal,
    topRadius: radius.sheetTop,
    handleWidth: 42,
    handleHeight: 4,
    phoneMaxHeightRatio: 0.92,
  },
  progress: { trackHeight: 8, goalTrackHeight: 10, radius: radius.pill },
  badge: { minimumHeight: 28, horizontalPadding: 10, radius: radius.pill },
} as const;

export const zIndex = {
  base: 0,
  card: 10,
  sticky: 30,
  navigation: 50,
  scrim: 80,
  modal: 90,
  toast: 100,
} as const;

// ── Helpers ──────────────────────────────────────────────────

/** التصنيف المتجاوب من عرض النافذة بالـdp (وليس من اسم الجهاز) */
export function getLayoutClass(width: number): LayoutClass {
  if (width >= breakpoints.expandedMin) return 'expanded';
  if (width >= breakpoints.mediumMin) return 'medium';
  return 'compact';
}

/** رموز التخطيط للصنف الحالي (gutter/margin/railWidth/contentMaxWidth/columns) */
export function getLayoutTokens(width: number): (typeof layout)[LayoutClass] {
  return layout[getLayoutClass(width)];
}

/** مقياس الطباعة: هاتف أو تابلت */
export function getTypeScale(width: number): typeof typography.phone | typeof typography.tablet {
  return width >= breakpoints.mediumMin ? typography.tablet : typography.phone;
}

/** إن كان العرض يسمح بـMaster-Detail (نفس حد expanded) */
export function isMasterDetailWidth(width: number): boolean {
  return width >= breakpoints.masterDetailMin;
}

/** هل نستبدل Bottom Tab Bar بـNavigation Rail؟ */
export function isTabletWidth(width: number): boolean {
  return width >= breakpoints.mediumMin;
}

/** عرض Navigation Rail: 0 على الهاتف، 80 على التابلت، 228 على العريض */
export function getRailWidth(width: number): number {
  return getLayoutTokens(width).railWidth;
}

/**
 * أقصى عرض للمحتوى حتى لا تتمدّد البطاقات على الشاشات العريضة.
 * 0 تعني "بلا سقف" — تحقّق منها قبل تمريرها إلى maxWidth.
 */
export function getContentMaxWidth(width: number): number {
  return getLayoutTokens(width).contentMaxWidth;
}

/** الحد الأقصى لتكبير النص العادي (200% — WCAG 1.4.4) */
export const TEXT_MAX_SCALE = 2;
/** الحد الأقصى لتكبير أرقام البطاقات المالية (يقي التخطيط من الانكسار) */
export const MONEY_MAX_SCALE = 1.6;

/**
 * يحترم تكبير الخط دون تدمير تخطيط الأرقام المالية.
 * - الحد الأدنى 1x: أجهزة بـfontScale < 1 لا تُصغّر النص عن حجمه الأصلي.
 * - الحد الأقصى `maxScale` (افتراضي 1.6 للأرقام؛ النصوص العادية تمرّر 2).
 * - الناتج عدد صحيح دائماً (خصوصاً مع fontSize كسري مثل 12.5).
 */
export function accessibleFontSize(base: number, maxScale: number = MONEY_MAX_SCALE): number {
  const scale = PixelRatio.getFontScale();
  const clamped = Math.min(Math.max(Number.isFinite(scale) ? scale : 1, 1), maxScale);
  return Math.round(base * clamped);
}

/**
 * عقد التخطيط الاتجاهي الذي يستهلكه كل مكوّن (تفرضه `useAppLayout()` في ui.tsx).
 *
 * قاعدة v3.7.2 الحاكمة: **لا تُمرَّر `'rtl'` كـ`direction` لأي حاوية إطلاقاً**.
 * الاتجاه الفيزيائي للحاويات ثابت `'ltr'`، والترتيب العربي يأتي من `flexDirection`
 * وحده (`row-reverse`). السبب المُشخَّص: `dir` يُمرَّر إلى حاوية الجذر، فإذا كان
 * `'rtl'` عكس Yoga الصفوف مرة أولى، ثم تعكسها الصفوف نفسها بـ`row-reverse` مرة
 * ثانية ⇒ الصف يعود لليسار (الانعكاس المزدوج). تثبيت الاتجاه على 'ltr' يجعل
 * الترتيب الفيزيائي واحداً على أندرويد وiOS والويب.
 */
export interface AppLayout {
  isRTL: boolean;
  /**
   * اتجاه الحاوية الفيزيائي: ثابت LTR ومنعُ الانعكاس المزدوج هو المقصود.
   * النوع يبقى `'rtl' | 'ltr'` للتوافق مع كل مستهلك قائم (المكوّنات تمرّره إلى
   * `direction` في أنماطها)، لكن القيمة العائدة من `layoutForLocale()` هي `'ltr'`
   * في العربية والإنجليزية معاً — راجع `layoutForLocale()` أدناه.
   */
  dir: 'rtl' | 'ltr';
  row: 'row' | 'row-reverse';
  textAlign: 'right' | 'left';
  writingDirection: 'rtl' | 'ltr';
  rowStyle: { direction: 'ltr'; flexDirection: 'row' | 'row-reverse' };
  textStyle: { textAlign: 'right' | 'left'; writingDirection: 'rtl' | 'ltr' };
}

/**
 * الاشتقاق النقيّ الوحيد للاتجاه في التطبيق — بلا React وبلا I18nManager
 * وبلا لغة جهاز. كل ما عدا 'en' عربي (RTL) لأن العربية هي لغة التطبيق الافتراضية.
 *
 * `dir` يعود `'ltr'` دائماً بقصد: اتجاه الحاوية الفيزيائي ثابت، ومنعُ الانعكاس
 * المزدوج هو المقصود. أما الترتيب العربي فيأتي من `row`/`rowStyle` وحده
 * (`row-reverse`)، والمحاذاة واتجاه الكتابة من `textAlign`/`writingDirection`.
 */
export function layoutForLocale(locale: string): AppLayout {
  const isRTL = locale !== 'en';
  // اتجاه الحاوية الفيزيائي: ثابت LTR ومنعُ الانعكاس المزدوج هو المقصود.
  const dir: 'rtl' | 'ltr' = 'ltr';
  const textAlign: 'right' | 'left' = isRTL ? 'right' : 'left';
  const writingDirection: 'rtl' | 'ltr' = isRTL ? 'rtl' : 'ltr';
  const flexDirection: 'row' | 'row-reverse' = isRTL ? 'row-reverse' : 'row';
  return {
    isRTL,
    dir,
    row: flexDirection,
    textAlign,
    writingDirection,
    rowStyle: { direction: 'ltr', flexDirection },
    textStyle: { textAlign, writingDirection },
  };
}

// ── Contrast ─────────────────────────────────────────────────
interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 };

/** يفكّ #rgb / #rgba / #rrggbb / #rrggbbaa / rgb() / rgba() إلى مكوّنات 0..255 */
function parseColor(input: string): Rgba | null {
  const value = input.trim().toLowerCase();
  if (!value) return null;

  if (value.startsWith('#')) {
    const hex = value.slice(1);
    const expand = (ch: string) => parseInt(ch + ch, 16);
    if (hex.length === 3 || hex.length === 4) {
      const r = expand(hex[0]);
      const g = expand(hex[1]);
      const b = expand(hex[2]);
      const a = hex.length === 4 ? expand(hex[3]) / 255 : 1;
      return { r, g, b, a };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return { r, g, b, a };
    }
    return null;
  }

  const fn = /^rgba?\(([^)]*)\)$/.exec(value);
  if (fn) {
    const parts = fn[1]
      .replace(/\//g, ',')
      .split(/[,\s]+/)
      .filter(Boolean);
    if (parts.length < 3) return null;
    const channel = (raw: string) =>
      raw.endsWith('%')
        ? Math.round((parseFloat(raw) / 100) * 255)
        : Math.round(parseFloat(raw));
    const r = channel(parts[0]);
    const g = channel(parts[1]);
    const b = channel(parts[2]);
    const a = parts.length > 3 ? parseFloat(parts[3]) : 1;
    if ([r, g, b, a].some((n) => !Number.isFinite(n))) return null;
    return { r, g, b, a: Math.min(Math.max(a, 0), 1) };
  }

  return null;
}

function toHex({ r, g, b }: Rgba): string {
  const part = (n: number) => Math.min(Math.max(Math.round(n), 0), 255).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

/** يركّب لوناً شفافاً فوق آخر معتم (Alpha compositing قياسي) */
function compositeOver(top: Rgba, bottom: Rgba): Rgba {
  const a = top.a + bottom.a * (1 - top.a);
  if (a <= 0) return { ...bottom, a: 1 };
  const mix = (t: number, b: number) => (t * top.a + b * bottom.a * (1 - top.a)) / a;
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 };
}

function relativeLuminance(color: Rgba): number {
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

/**
 * نسبة تباين WCAG 2.2 بين لونين (من 1 إلى 21).
 * - يقبل hex (#rgb/#rgba/#rrggbb/#rrggbbaa) و rgb()/rgba().
 * - الشفافية تُركَّب فعلياً: النص الشفاف فوق الخلفية، والخلفية الشفافة فوق الأسود
 *   (أسوأ حالة في الواجهة الداكنة) حتى لا تُقرأ نسبة تباين "وهمية".
 * - دالة نقية بلا أي أثر جانبي — تُستخدم في الاختبارات وفي فحص UI مستقبلاً.
 */
export function contrastRatio(fg: string, bg: string): number {
  const fgColor = parseColor(fg);
  const bgColor = parseColor(bg);
  if (!fgColor) throw new TypeError(`contrastRatio: لون أمامي غير مدعوم "${fg}"`);
  if (!bgColor) throw new TypeError(`contrastRatio: لون خلفية غير مدعوم "${bg}"`);

  const surface = bgColor.a < 1 ? compositeOver(bgColor, BLACK) : bgColor;
  const ink = fgColor.a < 1 ? compositeOver(fgColor, surface) : fgColor;

  const l1 = relativeLuminance(ink);
  const l2 = relativeLuminance(surface);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

/** هل يمرّ الزوج بحد WCAG AA المطلوب لنوع الاستخدام؟ */
export function meetsAA(fg: string, bg: string, rule: ContrastRule = 'normal'): boolean {
  return contrastRatio(fg, bg) >= AA[rule];
}

/** تجاوز واحد موثّق: رمز على سطح بنسبة أقل من المطلوب */
export interface ContrastViolation {
  scheme: SurfaceSchemeName;
  token: string;
  surface: string;
  ratio: number;
  required: number;
  rule: ContrastRule;
}

/**
 * يمرّ على قواعد التباين الموثّقة لِمخطط كامل (`dark` أو `light`) مقابل
 * أسطحه الأربعة، ويُعيد كل تجاوز بدل throw — فتعرض الاختبارات تقريراً مفيداً
 * وتصلح لتشغيله في أي فحص تصميم مستقبلي.
 * دالة نقية: بلا React وبلا أثر جانبي.
 */
export function contrastViolations(scheme: SurfaceSchemeName): ContrastViolation[] {
  const rules = scheme === 'dark' ? contrastRules : contrastRulesLight;
  const surfaces: readonly string[] = scheme === 'dark' ? contrastSurfaces : contrastSurfacesLight;
  const values = surfaceSchemes[scheme] as unknown as Record<string, string>;

  const violations: ContrastViolation[] = [];
  for (const [token, rule] of Object.entries(rules as Record<string, ContrastRule>)) {
    const fg = values[token];
    if (typeof fg !== 'string') continue;
    for (const surface of surfaces) {
      const bg = values[surface];
      if (typeof bg !== 'string') continue;
      const ratio = contrastRatio(fg, bg);
      const required = AA[rule];
      if (ratio < required) {
        violations.push({ scheme, token, surface, ratio, required, rule });
      }
    }
  }
  return violations;
}

/** أسود معتم بصيغة hex — مفيد للاختبارات ولحساب الحدود القصوى */
export const OPAQUE_BLACK = toHex(BLACK);
