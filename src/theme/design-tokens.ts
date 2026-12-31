// src/theme/design-tokens.ts
// ============================================================
// Mahfazati Ink & Jade Design System
// الوضعان: "Ink & Jade" الداكن والفاتح.
// المصدر الوحيد للحقيقة: ألوان، مساحات، radii، طباعة، تخطيط، breakpoints، اتجاه.
//
// قواعد التعاون (اقرأها قبل التعديل):
// 1. الملف نقيّ تماماً: لا آثار جانبية، لا قراءة تخزين، لا I18nManager.
//    الاتجاه RTL/LTR يأتي من `layoutForLocale()` هنا ومنه وحده، ومستهلكه
//    الوحيد هو `useAppLayout()` في ui.tsx. لا اعتماد على لغة الجهاز إطلاقاً.
// 2. كل صدْرة موجودة في العقد المبدئي (المنسّق) بقيت باسمها ومعناها نفسه؛
//    التغييرات هنا إضافات + ضبط تباين موثّق. `colors` (الداكن) لم يُحذف منه
//    ولا أُعيد تسمية أي مفتاح — والفاتح في `lightColors` بجانبه.
// 3. كل لون نصّي معروض في هذا الملف موثّق بنسبة تباينه المقاسة مقابل
//    surfaces (bg / card / cardAlt / modal) حسب WCAG 2.2 AA:
//    نص عادي >= 4.5:1، نص كبير (>= 24px أو >= 18.66px عريض) >= 3:1،
//    عنصر غير نصّي (أيقونة/حد/حالة) >= 3:1.
//    التوثيق يخدم الوضعين معاً: `contrastRules` للداكن
//    و`contrastRulesLight` للفاتح، على أن لكل وضع أسطُحه (`contrastSurfaces`
//    و`contrastSurfacesLight`)، والدالة `contrastViolations()` تمرّ على
//    المخططين وتُعيد كل تجاوز — هي ما تستخدمه الاختبارات.
// 4. الهوية الحالية: **Ink & Jade** — القيم الدلالية من الدستور، مع الحفاظ
//    على أسماء المفاتيح القديمة لتوافق المستهلكين.
// 5. الحدود الشعرية (border/borderStrong) فاصلات زخرفية لا حدود عناصر تحكّم،
//    ولذلك تُقاس بقاعدة الرؤية لا 3:1 (WCAG 1.4.11 يستثني العناصر غير النشطة).
//    حدود عناصر التحكّم الحقيقية هي `focus` و`controlBorder` وتُختبر عند 3:1.
// ============================================================

import { PixelRatio } from 'react-native';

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
// خلفيات حبرية بلمسات يشم/زمردية، والذهبي واليشم للتمييز، والأخضر/الأحمر دلالة مالية فقط.
// مفاتيح `gold*` أسماء تاريخية بقيت للتوافق مع المستهلكين القائمين.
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
  /** يشمي فاتح `#0D9488` — اسم المفتاح تاريخي بقي للتوافق. */
  royalEmerald: '#0D9488',
  /** يشمي داكن `#0F766E` — اسم المفتاح تاريخي بقي للتوافق. */
  royalEmeraldDark: '#0F766E',
  /**
   * يشمي داكن `#115E59` — مفتاح تاريخي بقي للتوافق؛ لا مستهلك مباشر له
   * في شاشات Ink & Jade الحالية (شريط التراجع يستعمل `undoSurface` أعلاه).
   */
  royalEmeraldDeep: '#115E59',
  /** مفاتيح أزرق تاريخية بقت للتوافق فقط؛ لا تُستخدم في هوية Ink & Jade. */
  royalSapphire: '#3B82F6',
  royalSapphireLink: '#60A5FA',
  royalSapphireDeep: '#172554',
  royalSapphireNight: '#0F172A',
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

// ── Semantic colors — Ink & Jade (dark) ──────────────────────
// نسب التباين المقاسة (bg #06110E / card #0D1F1A / cardAlt #122923 / modal #0D1F1A):
//   text      17.49 / 15.58 / 14.00 / 15.58
//   textSub   13.92 / 12.41 / 11.14 / 12.41
//   muted     12.00 / 10.69 /  9.60 / 10.69
//   link      11.29 / 10.06 /  9.03 / 10.06
//   disabled   6.33 /  5.64 /  5.07 /  5.64  ← قاعدة non-text (3:1)
//   onPrimary (#082824) على primary (#80D6C6) = 9.22
// عناصر `gold*` أسماء تاريخية بقيت للتوافق: `gold` ذهبي دافئ و`goldPressed` يشمي.
export const colors = {
  // الخلفيات
  canvas: '#06110E',
  bg: '#06110E',
  card: '#0D1F1A',
  cardAlt: '#122923',
  cardElevated: '#0D1F1A',
  cardPressed: '#193E33',
  modal: '#0D1F1A',
  navigation: '#0D1F1A',
  scrim: 'rgba(0,0,0,0.72)',
  shadow: 'rgba(0,0,0,0.55)',

  // النصوص
  text: '#F0F5F9',
  textSub: '#D2DDE7',
  muted: '#BDD1C9',
  /**
   * `disabled` عنصر غير نصّي بحسب التوثيق (أيقونة/حد/حالة معطّلة) وقاعدته 3:1.
   * لا تستخدمها لـPlaceholder — استخدم `muted` (6.92:1 على card).
   */
  disabled: '#8596A8',
  textInverse: '#082824',

  // الحدود
  borderSubtle: 'rgba(52, 211, 153, 0.20)',
  border: 'rgba(52, 211, 153, 0.16)',
  borderStrong: '#52677A',
  controlBorder: '#8596A8',
  goldSubtle: 'rgba(128,214,198,0.16)',
  goldBorder: 'rgba(128,214,198,0.45)',
  focus: '#10B981',

  // التمييز (أسماء gold* تاريخية — gold ذهبي دافئ، goldPressed يشمي)
  gold: '#E0B87A',
  goldAccent: '#E0B87A',
  goldPressed: '#80D6C6',
  goldSoft: 'rgba(224,184,122,0.14)',
  onPrimary: '#082824',
  /** اللون الأساسي للأزرار والتفاعل */
  primary: '#80D6C6',
  primarySoft: '#143D30',
  /** الروابط وأسهم التنقل */
  link: '#80D6C6',

  // الدلالات المالية
  income: '#7BDBA7',
  incomeBase: '#10B981',
  incomeSoft: 'rgba(16,185,129,0.14)',
  incomeSurface: '#0F2A22',
  expense: '#FFA2A9',
  expenseBase: '#F43F5E',
  expenseSoft: 'rgba(244,63,94,0.14)',
  expenseSurface: '#2F1620',
  warning: '#F1C47B',
  warningSoft: 'rgba(245,158,11,0.14)',
  info: '#98C6FF',
  infoSoft: 'rgba(96,165,250,0.14)',
  success: '#7BDBA7',
  danger: '#FFA2A9',
  /** رقم التحويل: أزرق فاتح مقروء على الأسطح */
  transfer: '#98C6FF',

  // ترويسة بطاقة الرصيد (النص فوق السطح الحبري الداكن)
  onHeader: '#F8FAFC',
  headerCard: 'rgba(96,165,250,0.10)',
  headerCardAlt: 'rgba(96,165,250,0.06)',
  onHeaderMuted: '#94A3B8',

  // بطاقة الرصيد الرئيسية (Ink & Jade — تدرّج حبري زمردي)
  balanceGradient: ['#083327', '#0E5640', '#126B50'] as const,
  balanceBorder: 'rgba(52, 211, 153, 0.35)',
  onBalance: '#FFFFFF',
  onBalanceSub: '#A7F3D0',
  onBalanceAccent: '#E0B87A',
  balanceChip: 'rgba(128,214,198,0.14)',
  balanceChipBorder: 'rgba(128,214,198,0.30)',

  // CTA والتبويب النشِط
  addSurface: 'rgba(16, 185, 129, 0.20)',
  onAddSurface: '#6EE7B7',
  addBorder: '#34D399',
  /** كبسولة التبويب النشِط: خلفية يشم شفافة بأيقونة/نصّ أخضر فاتح */
  activeSurface: 'rgba(16, 185, 129, 0.18)',
  onActiveSurface: '#6EE7B7',
  onActiveSurfaceLabel: '#6EE7B7',
  /**
   * شريط التراجع: فيروزي داكن + نصّ أبيض + إطار يشم فاتح.
   */
  undoSurface: '#103843',
  onUndoSurface: '#FFFFFF',
  undoBorder: '#80D6C6',

  // الرسوم البيانية (أشكال فقط، ليست نصوصاً)
  chart: {
    gold: '#E0B87A',
    income: '#7BDBA7',
    expense: '#FFA2A9',
    cyan: '#22D3EE',
    violet: '#C4B5FD',
    orange: '#FDBA74',
    rose: '#FDA4AF',
    grid: 'rgba(148,163,184,0.14)',
  },

  // تدرّجات جاهزة للمكوّنات
  gradient: ['#123643', '#103843', '#0C141F'] as const,
  /** زر متدرّج: كل محطاته تُقرأ بالأبيض (5.15 / 7.4 / 8.6) */
  goldButton: ['#09675E', '#064E47', '#043A35'] as const,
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
  /** الروابط وأسهم التنقل تُقاس كالنصّ العادي (4.5:1) */
  link: 'normal',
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

// ── Light scheme: Ink & Jade ─────────────────────────────────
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
 * - `onGold` / `onPrimaryGold` / `goldSurface`: مساحات التمييز الصلبة (يشمية).
 * - `cardBorder` / `controlBorder`: حدود البطاقات وحدود عناصر التحكّم.
 * - `transfer`: أزرق عميق لأرقام التحويل.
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
  // ── بطاقة الرصيد: السطح الحبري الداكن المشترك بين الوضعين (Ink & Jade) ──
  // التدرّج `['#083327', '#0E5640', '#126B50']` بإطار زمردي شفاف 1dp.
  // نسب WCAG 2.2 المقاسة على المحطات الثلاث:
  //   onBalance (#FFFFFF)       13.88 / 8.66 / 6.47
  //   onBalanceSub (#A7F3D0)    10.82 / 6.76 / 5.05
  //   onBalanceAccent (#E0B87A)  7.47 / 4.66 / 3.48 → AA كبير/أيقونة على المحطة الثالثة
  // السطح يبقى داكناً في الوضع الفاتح أيضاً، لذا لا يتبدّل التدرّج ولا نصوصه.
  readonly balanceGradient: readonly [string, string, ...string[]];
  readonly balanceBorder: string;
  readonly onBalance: string;
  readonly onBalanceSub: string;
  readonly onBalanceAccent: string;
  readonly onBalanceIncome: string;
  readonly balanceChip: string;
  readonly balanceChipBorder: string;
};

// نسب التباين المقاسة للوضع الفاتح
// (bg #F2F7F5 / card #FFFFFF / cardAlt #F7FBF9 / modal #FFFFFF):
//   text (#122235)      14.85 / 16.08 / 15.41 / 16.08
//   textSub (#33495C)    8.63 /  9.34 /  8.95 /  9.34
//   muted (#4E6173)      5.91 /  6.40 /  6.13 /  6.40
//   disabled (#737F8C)   3.77 /  4.08 /  3.91 /  4.08  ← قاعدة non-text (3:1)
//   gold (#805420)       6.05 /  6.55 /  6.27 /  6.55
//   goldAccent/link (#09675E) 6.23 / 6.75 / 6.46 / 6.75
//   goldPressed (#064E47) 8.86 / 9.60 / 9.19 / 9.60
//   income (#12633D)     6.74 /  7.30 /  6.99 /  7.30
//   expense (#A3313D)    6.33 /  6.85 /  6.57 /  6.85
//   warning (#865100)    6.08 /  6.58 /  6.31 /  6.58
//   info (#255992)       6.64 /  7.19 /  6.88 /  7.19
//   primary (#09675E)    6.23 /  6.75 /  6.46 /  6.75 ← مع onPrimary (#FFFFFF) 6.75
//   onGold (#064E47) على goldSurface (#E1F2EE) = 8.29 ← النصّ فوق الكبسولة اليشمية
//   focus (#065F46) 7.68 على الأبيض ← حدّ عنصر تحكّم يمرّ 3:1
//   controlBorder (#737F8C) 3.77 / 4.08 / 3.91 ← حدّ عنصر تحكّم عند 3:1
//   border/borderStrong فاصلات زخرفية (راجع القاعدة 5 في رأس الملف) لا تُستخدم
//     حدّاً لعنصر تحكّم.
export const lightColors: ColorSchemeLight = {
  // الخلفيات
  canvas: '#F2F7F5',
  bg: '#F2F7F5',
  card: '#FFFFFF',
  cardAlt: '#F7FBF9',
  cardElevated: '#FFFFFF',
  cardPressed: '#E4F6EE',
  modal: '#FFFFFF',
  navigation: '#FFFFFF',
  scrim: 'rgba(17,24,39,0.48)',
  shadow: 'rgba(17,24,39,0.10)',

  // النصوص
  text: '#122235',
  textSub: '#33495C',
  muted: '#4E6173',
  /** موثّق كعنصر غير نصّي (3:1): يُستخدم لأيقونة/حدّ/حالة معطّلة لا لنصّ يُقرأ */
  disabled: '#737F8C',
  textInverse: '#FFFFFF',

  // الحدود
  borderSubtle: 'rgba(16, 185, 129, 0.18)',
  border: 'rgba(16, 185, 129, 0.22)',
  borderStrong: '#B7C5D0',
  goldSubtle: 'rgba(9,103,94,0.12)',
  goldBorder: 'rgba(9,103,94,0.42)',
  focus: '#065F46',
  /** حدّ البطاقات في الفاتح: نفس `border` لكن باسم صريح يقرأه `Card` */
  cardBorder: 'rgba(16, 185, 129, 0.22)',
  /** حدّ عنصر تحكّم (Input/Checkbox) حين يلزم حدّ يمرّ 3:1 لا مجرّد فاصل */
  controlBorder: '#737F8C',

  // التمييز (أسماء gold* تاريخية — gold بنّي دافئ، وgoldAccent/goldPressed يشميان)
  gold: '#805420',
  goldAccent: '#09675E',
  goldPressed: '#064E47',
  goldSoft: '#E1F2EE',
  goldSurface: '#E1F2EE',
  onGold: '#064E47',
  onPrimaryGold: '#FFFFFF',

  /**
   * الزر الرئيسي = يشمي داكن `#09675E` بنصّ أبيض (قرار المالك).
   * onPrimary (#FFFFFF) على primary = 6.75:1 — يمرّ AA للنص العادي.
   * التسميات على هذا الزر تُرسم عريضة وبحجم ≥16px، والمقاس موثّق هنا.
   */
  primary: '#09675E',
  primarySoft: '#DDF5EB',
  onPrimary: '#FFFFFF',
  /** الروابط وأسهم التنقل */
  link: '#09675E',

  // الدلالات المالية
  income: '#12633D',
  incomeBase: '#167347',
  incomeSoft: '#E6F2EA',
  incomeSurface: '#D7EBDD',
  expense: '#A3313D',
  expenseBase: '#DC2626',
  expenseSoft: '#FDEAEA',
  expenseSurface: '#FBE4E4',
  warning: '#865100',
  warningSoft: 'rgba(138,90,0,0.12)',
  info: '#255992',
  infoSoft: 'rgba(11,92,135,0.10)',
  success: '#12633D',
  danger: '#A3313D',
  /** أزرق عميق لرقم التحويل */
  transfer: '#255992',

  // ── بطاقة الرصيد: السطح الحبري الداكن المشترك (Ink & Jade) ──
  // التدرّج `['#083327', '#0E5640', '#126B50']` بإطار زمردي شفاف 1dp.
  balanceGradient: ['#083327', '#0E5640', '#126B50'],
  balanceBorder: 'rgba(52, 211, 153, 0.35)',
  onBalance: '#FFFFFF',
  onBalanceSub: '#A7F3D0',
  onBalanceAccent: '#E0B87A',
  balanceChip: 'rgba(255,255,255,0.16)',
  balanceChipBorder: 'rgba(255,255,255,0.30)',
  // تصريح قديم: `onBalanceIncome` لم يبقَ مستهلكه بعد حذف سطر الصافي (4B-3)،
  // وبقي للحفاظ على تعاقد المفاتيح مع `ColorSchemeLight` في النسخ السابقة.
  onBalanceIncome: '#FFFFFF',

  // الترويسة فوق السطح الحبري الداكن (تبقى داكنة في الوضع الفاتح أيضاً)
  onHeader: '#FFFFFF',
  headerCard: 'rgba(255,255,255,0.12)',
  headerCardAlt: 'rgba(255,255,255,0.07)',
  onHeaderMuted: 'rgba(255,255,255,0.82)',

  // زر الإضافة والتبويب النشِط في الفاتح:
  // زر: يشمي `#09675E` بنصّ أبيض (6.75:1 — AA للنص العادي).
  // كبسولة التبويب: يشم شفاف بأيقونة/نصّ `#065F46`.
  addSurface: 'rgba(16, 185, 129, 0.16)',
  onAddSurface: '#065F46',
  addBorder: '#10B981',
  activeSurface: 'rgba(16, 185, 129, 0.18)',
  onActiveSurface: '#065F46',
  onActiveSurfaceLabel: '#065F46',
  /* شريط التراجع: فيروزي داكن + نصّ أبيض + إطار يشم فاتح */
  undoSurface: '#103843',
  onUndoSurface: '#FFFFFF',
  undoBorder: '#80D6C6',

  // الرسوم البيانية: ألوان تعمل على أبيض
  chart: {
    gold: '#805420',
    income: '#12633D',
    expense: '#A3313D',
    cyan: '#09675E',
    violet: '#6D28D9',
    orange: '#B45309',
    rose: '#BE123C',
    grid: 'rgba(18,34,53,0.12)',
  },

  // تدرّج الترويسة: يشمي داكن يُقرأ عليه النصّ الأبيض.
  gradient: ['#103843', '#09675E', '#064E47'] as const,
  // زر متدرّج: كل محطاته تُقرأ بالأبيض (6.75 / 9.60 / 12.64)
  goldButton: ['#09675E', '#064E47', '#043A35'] as const,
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
  /** نص كبير/أيقونة فقط: 6.75 على الأبيض فلذلك قاعدته 3:1 (يمرّ 4.5 أيضاً) */
  goldAccent: 'large',
  /** الروابط وأسهم التنقل: #09675E يقيس 6.75 على الأبيض */
  link: 'normal',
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
 * 🪟 هوية نوافذ التأكيد (`ThemedConfirmDialog`).
 *
 * لوحة **خاصة بالنافذة** وحدها (لا تغيير على رموز الشاشات)، مبنية على
 * هوية **Ink & Jade**:
 *  - الداكن: سطح `#0D1F1A` وسطح ثانوي `#122923`، حدود يشم شفافة،
 *    نصّ `#F0F5F9` (15.58:1 على السطح) وأساسي `#80D6C6` بنصّ `#082824` (9.22:1).
 *  - الفاتح: سطح `#FFFFFF` وسطح ثانوي `#F7FBF9`، حدود يشم شفافة،
 *    نصّ `#122235` (16.08:1 على السطح) وأساسي `#09675E` بنصّ أبيض (6.75:1).
 * كل رقم هنا معتمد؛ لا يُكتب أي لون داخل المكوّن (القرار «لا لون خارج هذا الملف»).
 */
export const confirmDialog = {
  dark: {
    surface: colors.modal,
    surfaceAlt: colors.cardAlt,
    scrim: 'rgba(0,0,0,0.62)',
    border: colors.border,
    borderDanger: 'rgba(251,113,133,0.42)',
    text: colors.text,
    muted: colors.muted,
    primary: colors.primary,
    onPrimary: colors.onPrimary,
    danger: colors.expense,
    dangerSurface: colors.expenseSurface,
    cancelSurface: colors.cardAlt,
  },
  light: {
    surface: lightColors.modal,
    surfaceAlt: lightColors.cardAlt,
    scrim: 'rgba(17,24,39,0.42)',
    border: lightColors.border,
    borderDanger: '#E4A3A0',
    text: lightColors.text,
    muted: lightColors.muted,
    // الزر الأساسي في نافذة التأكيد يأخذ اليشمي المعتمد نفسه
    primary: lightColors.primary,
    onPrimary: '#FFFFFF',
    danger: lightColors.expense,
    dangerSurface: '#FDEAEA',
    cancelSurface: lightColors.cardAlt,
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
  iconTile: 12,
  xs: 8,
  sm: 10,
  input: 14,
  button: 16,
  card: 18,
  cardLarge: 18,
  modal: 26,
  sheetTop: 26,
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
  balance: colors.gradient,
  balanceHighlight: [
    'rgba(96,165,250,0.13)',
    'rgba(96,165,250,0.02)',
    'rgba(96,165,250,0)',
  ] as const,
  goldButton: colors.goldButton,
  modal: [colors.cardElevated, colors.modal] as const,
  progressGold: [colors.gold, colors.primary] as const,
  progressIncome: [palette.income.text, palette.income.base] as const,
} as const;

// ── Motion ───────────────────────────────────────────────────
// v4.6.1 · المدد بالملّي ثانية للتلاشي واللون، والنابض مستقل عنها.
// كل قيم الحركة في التطبيق تُقرأ من هنا (لا أرقام سحرية في الشاشات).
// المصدر الوحيد: v4.6.1 «Flutter-Style Spring Cascade & Accordion Physics».
//
// v4.6.1 (تنعيم الحركة) — «موجة Flutter الحريرية»: نوابض شبه حرجة (Critically
// Damped تقريباً) بلا ارتداد متقطّع، ومدد أقصر، وتدرّج متلاصق 18ms لأول 5 عناصر
// تحت البطاقة الرئيسية، ومسافة انضغاط أصغر (-6dp). index === 0 هو «البطاقة
// الرئيسية»: 16 → 0 خلال 200ms بـTiming + Easing.out(Easing.cubic).
// `stagger.maxItems` = عدد عناصر الانضغاط تحت البطاقة الأولى.
const springAccordion = { stiffness: 310, damping: 26, mass: 0.85 } as const;
const springSettings = { stiffness: 320, damping: 28, mass: 0.85 } as const;

export const motion = {
  spring: { stiffness: 300, damping: 26, mass: 0.9 },
  // البند #3 — انضغاط نابضي لعناصر «Accordion Cascade» تحت البطاقة الرئيسية.
  springAccordion,
  // البند #4/#5 — أقسام الإعدادات وانسدال خياراتها الداخلية.
  springSettings,
  duration: {
    fast: 180,
    base: 200,
    slow: 240,
    nav: 200,
    backdrop: 180,
    // البند #1 — تلاشي شاشة البداية الشعاعي (Scale + Opacity).
    splashExit: 240,
    splashStay: 1250,
    splashLogoFade: 420,
    splashTitleSettle: 340,
    splashExitSafetySlack: 80,
    // البند #2 — دخول البطاقة الرئيسية (TranslateY + Opacity).
    heroEntry: 200,
    // البند #6 — التنقل الأفقي بين التبويبات الخمسة (Shared-Axis X).
    sharedAxis: 200,
    // البند #7 — الدخول/الخروج من الإعدادات (Vertical Depth).
    settingsVertical: 200,
  },
  stagger: {
    // البند #3 — خطوة 18ms لكل عنصر انضغاط (موجة متلاصقة بلا تقطّع).
    step: 18,
    // عدد عناصر الانضغاط تحت البطاقة الأولى (الفهارس 1..maxItems).
    maxItems: 5,
    // بداية الانضغاط تحت البطاقة الرئيسية: -6 → 0.
    offset: -6,
    spring: springAccordion,
    // البند #2 — البطاقة الرئيسية (index === 0): 16 → 0 خلال 200ms.
    hero: { offset: 16, duration: 200 },
  },
  screen: {
    // الانتقال الرأسي العام (v4.6.0) — يُبقى كما هو.
    offset: 10,
    // البند #6 — إزاحة المحور المشترك الأفقي 10dp (تُعكس تلقائياً في RTL).
    sharedAxisOffset: 10,
    // البند #7 — إزاحة العمق الرأسي عند فتح/الخروج من الإعدادات 14 → 0.
    verticalDepthOffset: 14,
  },
  // البند #1 — خروج Splash الشعاعي: scale 1 → 1.12 مع opacity 1 → 0.
  splash: { exitScale: 1.12, logoStartScale: 0.82, titleStartOffset: 14 },
  // البندان #4/#5 — أقسام الإعدادات الستة وانسدال الخيارات.
  settings: {
    // خطوة صعود الأقسام الستة.
    step: 35,
    // البند #4 — بداية صعود قسم الإعدادات من الأسفل: 22 → 0.
    sectionOffset: 22,
    // البند #5 — بداية انسدال الخيارات من الأعلى: -8 → 0.
    unfoldOffset: -8,
    // البند #5 — مدة انسدال الخيارات ودوران السهم (Timing + Easing.out(Easing.cubic)).
    unfoldDuration: 190,
    // الزاوية النهائية لدوران سهم القسم عند الفتح/الطيّ.
    chevronRotation: 180,
  },
  press: { scale: 0.97 },
  radius: { card: 20 },
  emeraldGlow: palette.income.text,
  // ── المرحلة البصرية الأولى (موافقة المالك 2026-12-25): إضافات فقط ──
  // رسم شعار البداية الخطّي ورسومات حالات الفراغ. لا تعديل لأي رمز قائم.
  art: {
    splash: {
      /** عرض خط الشعار داخل صندوق 88 (مقاس أيقونة الدرع السابقة نفسه) */
      stroke: 3,
      bodyDraw: 560,
      cardDelay: 120, cardDraw: 380,
      claspDelay: 300, claspDraw: 320,
      /** نقطة الإبزيم الذهبية بنابض motion.spring نفسه */
      dotDelay: 620, dotRadius: 2.6,
      /** التوهج: دخول إلى الذروة ثم استقرار — تنفّس واحد لا حلقة */
      glowIn: 600, glowSettle: 420, glowPeak: 0.9, glowRest: 0.55,
    },
    empty: {
      /** صندوق الرسمة في خانة الأيقونة داخل Empty (كانت 58) — معتمد من المالك */
      box: 96,
      stroke: 2.5,
      draw: 480, step: 90,
      fillDelay: 300, fillIn: 240,
    },
  },
} as const;

export type MotionSpring = typeof motion.spring;

// ── Breakpoints & Layout ─────────────────────────────────────
// compact < 600dp | medium 600..1199dp | expanded >= 1200dp
// Redmi Pad 2: 800dp عمودي (شريط 80 + عمود 672) و1280 أفقي (شريط 216 + تقسيم).
// يبدأ Master-Detail عند العرض الأفقي الذي يملك مساحة القائمة والتفاصيل كاملة.
export const breakpoints = {
  compactMax: 599,
  mediumMin: 600,
  expandedMin: 1200,
  masterDetailMin: 840,
  wideMin: 1200,
} as const;

export const layout = {
  compact: {
    columns: 4,
    gutter: 12,
    margin: 20,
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
    contentMaxWidth: 672,
  },
  expanded: {
    columns: 12,
    gutter: 24,
    margin: 24,
    navigation: 'rail' as const,
    railWidth: 216,
    contentMaxWidth: 1016,
  },
  rail: { collapsedWidth: 80, wideLabelWidth: 104, expandedWidth: 216 },
  masterDetail: { minPaneWidth: 320, minDetailWidth: 400, masterWidth: 384, detailWidth: 608, gap: 24, masterRatio: 384 / 992 },
  modal: { phoneMargin: 16, tabletMaxWidth: 540, formMaxWidth: 540 },
  card: { phonePadding: 16, tabletPadding: 20 },
} as const;

// ── Typography ───────────────────────────────────────────────
export const typography = {
  // عائلات محلية مضمّنة، تعمل بلا اتصال.
  fontFamily: {
    regular: 'IBMPlexSansArabic-Regular',
    medium: 'IBMPlexSansArabic-Medium',
    bold: 'IBMPlexSansArabic-SemiBold',
    display: 'IBMPlexSansArabic-Bold',
    /** الأرقام المالية: monospace ثابت العرض يمنع "رقص" الأرقام */
    mono: 'IBMPlexMono-Medium',
    latin: 'Inter',
  },
  weight: { regular: '400', medium: '500', semibold: '600', bold: '600', heavy: '700' },
  phone: {
    display: { fontSize: 32, lineHeight: 40, letterSpacing: -0.6 },
    balance: { fontSize: 36, lineHeight: 49, letterSpacing: -1.35 },
    h1: { fontSize: 26, lineHeight: 34, letterSpacing: -0.3 },
    h2: { fontSize: 21, lineHeight: 29, letterSpacing: -0.2 },
    h3: { fontSize: 18, lineHeight: 26, letterSpacing: 0 },
    bodyLarge: { fontSize: 17, lineHeight: 27, letterSpacing: 0 },
    body: { fontSize: 16, lineHeight: 26, letterSpacing: 0 },
    label: { fontSize: 14, lineHeight: 21, letterSpacing: 0 },
    caption: { fontSize: 12, lineHeight: 18, letterSpacing: 0.1 },
    overline: { fontSize: 11, lineHeight: 16, letterSpacing: 0.6 },
  },
  tablet: {
    display: { fontSize: 40, lineHeight: 49, letterSpacing: -0.8 },
    balance: { fontSize: 44, lineHeight: 60, letterSpacing: -1.35 },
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
    height: { sm: 48, md: 52, lg: 56 },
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
    minimumHeightPhone: 182,
    minimumHeightTablet: 215,
    radius: radius.cardLarge,
    borderWidth: borderWidth.default,
  },
  transactionRow: { minimumHeight: 72, iconContainer: 44, gap: spacing[3] },
  tabBar: { height: 76, horizontalMargin: 0, bottomMargin: 0, radius: 0, icon: 22, labelSize: 12 },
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

/** Split only when the net space holds both panes, their gap, and outer margins. */
export function isMasterDetailWidth(width: number, wideLabels = false): boolean {
  const tokens = getLayoutTokens(width);
  const available = width - getRailWidth(width, wideLabels) - 2 * tokens.margin;
  return width >= breakpoints.masterDetailMin && available >= layout.masterDetail.minPaneWidth + layout.masterDetail.minDetailWidth + layout.masterDetail.gap;
}

/** هل نستبدل Bottom Tab Bar بـNavigation Rail؟ */
export function isTabletWidth(width: number): boolean {
  return width >= breakpoints.mediumMin;
}

/** Navigation rail: 0 on phones, 80 on tablets, 216 on wide windows. */
export function getRailWidth(width: number, wideLabels = false): number {
  const tokens = getLayoutTokens(width);
  return wideLabels && tokens === layout.medium ? layout.rail.wideLabelWidth : tokens.railWidth;
}

/**
 * أقصى عرض للمحتوى حتى لا تتمدّد البطاقات على الشاشات العريضة.
 * 0 تعني "بلا سقف" — تحقّق منها قبل تمريرها إلى maxWidth.
 */
export function getContentMaxWidth(width: number, wideLabels = false): number {
  return isMasterDetailWidth(width, wideLabels) ? layout.expanded.contentMaxWidth : getLayoutTokens(width).contentMaxWidth;
}

/** Calendar targets stay 48dp wide even in a narrow split-screen window. */
export function getCalendarGeometry(availableWidth: number) {
  const minGridWidth = 7 * touch.min;
  const border = 2 * borderWidth.selected;
  const roomy = availableWidth >= minGridWidth + border + 4 * spacing[4];
  const outerPadding = roomy ? spacing[4] : 0;
  const innerPadding = roomy ? spacing[4] : 0;
  const panelWidth = Math.min(layout.modal.tabletMaxWidth, Math.max(0, availableWidth - 2 * outerPadding));
  const contentWidth = Math.max(0, panelWidth - 2 * innerPadding - border);
  return {
    outerPadding,
    innerPadding,
    gridWidth: Math.max(minGridWidth, contentWidth),
    needsHorizontalScroll: contentWidth < minGridWidth,
  };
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
export function contrastRatio(fg: string, bg: string, canvas?: string): number {
  const fgColor = parseColor(fg);
  const bgColor = parseColor(bg);
  if (!fgColor) throw new TypeError(`contrastRatio: لون أمامي غير مدعوم "${fg}"`);
  if (!bgColor) throw new TypeError(`contrastRatio: لون خلفية غير مدعوم "${bg}"`);

  const base = canvas ? parseColor(canvas) : BLACK;
  if (!base || base.a !== 1) throw new TypeError('contrastRatio: opaque canvas required');
  const surface = bgColor.a < 1 ? compositeOver(bgColor, base) : bgColor;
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

/** Shared ink surface across both themes. */
export const inkHero = {
  "surface": "#083327",
  "ink": "#FFFFFF",
  "secondary": "#A7F3D0",
  "divider": "#ffffff36",
  "footer": "#DFEFEE",
  "link": "#97ECDA",
  "mark": "#91E0CA",
  "wave": "#90d5c9"
} as const;

// Reference tiles mix 10% semantic ink into the surface, in sRGB.
export const tilePalette = {
  "light": {
    "info": "#DDF4FF",
    "goal": "#5840B5",
    "goalSurface": "#EDE9FE",
    "warning": "#FFF1CD",
    "warn": "#865100",
    "control": "#737f8c"
  },
  "dark": {
    "info": "#103748",
    "goal": "#c0b4ff",
    "goalSurface": "#30274B",
    "warning": "#392F1C",
    "warn": "#f1c47b",
    "control": "#8596a8"
  }
} as const;
export const inkScrim = '#06151f82';

// Balance surfaces share one edge treatment. Keep the hero's white text on dark ink.
const hero = colors.balanceGradient;
export const jadeSurfaces = {
  dark: {
    hero, card: ['#132F27', colors.card, colors.card],
    edge: colors.border, inset: colors.borderSubtle,
    tint: 'rgba(52, 211, 153, 0.12)', label: '#6EE7B7',
  },
  light: {
    hero, card: [lightColors.card, lightColors.card, '#F7FBF9'],
    edge: lightColors.border, inset: lightColors.borderSubtle,
    tint: 'rgba(16, 185, 129, 0.12)', label: '#065F46',
  },
} as const;

export const jadeHeader = {
  width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center',
  backgroundColor: 'rgba(16, 185, 129, 0.12)', borderWidth: 1, borderColor: 'rgba(16, 185, 129, 0.26)',
} as const;
export const roseAction = {
  backgroundColor: 'rgba(239, 68, 68, 0.12)', borderWidth: 1,
  borderColor: 'rgba(239, 68, 68, 0.32)', borderRadius: 16,
} as const;
export const actionTiles = {
  expense: { fill: 'rgba(244, 63, 94, 0.10)', border: 'rgba(244, 63, 94, 0.28)', light: '#BE123C', dark: '#FDA4AF' },
  income: { fill: 'rgba(16, 185, 129, 0.12)', border: 'rgba(16, 185, 129, 0.32)', light: '#047857', dark: '#6EE7B7' },
  transfer: { fill: 'rgba(14, 165, 233, 0.10)', border: 'rgba(14, 165, 233, 0.28)', light: '#0369A1', dark: '#7DD3FC' },
} as const;

export function elevationFor(mode: 'light' | 'dark') {
  return mode === 'light' ? {
    shadowColor: '#064E3B', shadowOpacity: 0.06, shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 }, elevation: 2,
  } : { borderTopColor: 'rgba(52, 211, 153, 0.26)' };
}

export function jadePill(mode: 'dark' | 'light', active: boolean) {
  const palette = surfaceSchemes[mode];
  return {
    borderRadius: 12, borderWidth: active ? 1.5 : 1,
    backgroundColor: active ? palette.activeSurface : palette.cardAlt,
    borderColor: active ? lightColors.addBorder : palette.borderSubtle,
  };
}

export const ambientCanvas = ['#F7FAF8', '#EFF6F2'] as const;
export const warmDebt = {
  hero: ['#422329', '#713726', '#86442C'] as const,
  secondary: '#FFE7CD',
  edge: 'rgba(253, 186, 116, 0.52)',
  dark: { fill: 'rgba(251, 146, 60, 0.16)', border: '#FB923C', ink: '#FED7AA' },
  light: { fill: 'rgba(251, 146, 60, 0.12)', border: '#EA580C', ink: '#913415' },
} as const;

// Foreground and translucent badge fill, in the order light / dark / background.
export const sectionBadges: Record<string, readonly [string, string, string]> = {
  palette: ['#065F46', '#6EE7B7', 'rgba(16,185,129,0.16)'],
  coins: ['#92400E', '#FCD34D', 'rgba(245,158,11,0.16)'],
  'shield-check': ['#1D4ED8', '#93C5FD', 'rgba(59,130,246,0.16)'],
  list: ['#6D28D9', '#D8B4FE', 'rgba(139,92,246,0.16)'],
  archive: ['#0E6278', '#67E8F9', 'rgba(6,182,212,0.16)'],
  info: ['#335B58', '#BAE6DA', 'rgba(100,148,143,0.19)'],
};
