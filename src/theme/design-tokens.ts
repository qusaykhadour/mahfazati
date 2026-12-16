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
// 4. منذ v3.9.3 الهوية المزدوجة المعتمدة من المالك: **Deep Teal** في الفاتح
//    و**Royal Sapphire** في الداكن. مفاتيح `gold*` أسماء تاريخية بقيت كما هي
//    (لا كسر لأي مستهلك) لكنها تحمل الآن عائلة **التمييز/الرابط** الجديدة:
//    `#0f766e` في الفاتح و`#60a5fa` في الداكن. أي مساحة تمييز صلبة تستخدم
//    `goldSurface`/`activeSurface`، ونصّها من `onGold`/`onActiveSurfaceLabel`.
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
  /** 🔷 v3.9.3 — تمييز الوضع الفاتح (Deep Teal) `#0d9488`. */
  royalEmerald: '#0D9488',
  /** تمييز الفاتح الأغمق (روابط/أسهم التنقل) `#0f766e`. */
  royalEmeraldDark: '#0F766E',
  /**
   * 🔷 v4.0.0 / Phase 4B-1 — الزمردي الملكي **الداكن** `#064E3B`.
   *
   * استخدام واحد محدّد: شريط التراجع (`UndoSnackbar`). قرار المالك: الشريط
   * زمردي داكن بنصّ أبيض وزر «تراجع» أنيق، لا شريط ذهبي/خردلي شاذ.
   * التباين المقاس: أبيض على #064E3B = **10.45:1** (AAA)، والإطار الذهبي
   * الفاتح على #064E3B = 6.99:1 (يفوق حدّ 3:1 لعنصر التحكّم).
   */
  royalEmeraldDeep: '#115E59',
  /** 🔷 v3.9.3 — Royal Sapphire: أساسي الداكن `#3b82f6` ورابطه `#60a5fa`. */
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

// ── Semantic colors — Royal Sapphire (dark) ──────────────────
// الهوية الداكنة المعتمدة (v3.9.3): bg #090d16 · card #111827 · border #1f2937
// · text #f1f5f9 · muted #94a3b8 · primary #3b82f6 · link #60a5fa.
// نسب التباين المقاسة (bg #090D16 / card #111827 / cardAlt #172033 / modal #111827):
//   text      17.9 / 16.1 / 14.1 / 16.1
//   textSub   13.4 / 12.1 / 10.6 / 12.1
//   muted      7.58 / 6.92 / 6.03 / 6.92
//   link       7.64 / 6.98 / 6.08 / 6.98
//   disabled   3.90 / 3.73 / 3.24 / 3.73  ← قاعدة non-text (3:1)
//   onPrimary (#FFFFFF) على primary (#3B82F6) = 3.68 ⇒ نصّ كبير/عنصر تحكّم
// عناصر `gold*` هنا أسماء تاريخية تحمل عائلة التمييز الزرقاء لا الذهب.
export const colors = {
  // الخلفيات
  canvas: '#060912',
  bg: '#090D16',
  card: '#111827',
  cardAlt: '#172033',
  cardElevated: '#1B2436',
  cardPressed: '#222E44',
  modal: '#111827',
  navigation: 'rgba(17,24,39,0.96)',
  scrim: 'rgba(0,0,0,0.72)',
  shadow: 'rgba(0,0,0,0.55)',

  // النصوص
  text: '#F1F5F9',
  textSub: '#CBD5E1',
  muted: '#94A3B8',
  /**
   * `disabled` عنصر غير نصّي بحسب التوثيق (أيقونة/حد/حالة معطّلة) وقاعدته 3:1.
   * لا تستخدمها لـPlaceholder — استخدم `muted` (6.92:1 على card).
   */
  disabled: '#64748B',
  textInverse: '#090D16',

  // الحدود
  borderSubtle: '#151D2B',
  border: '#1F2937',
  borderStrong: '#334155',
  goldSubtle: 'rgba(96,165,250,0.16)',
  goldBorder: 'rgba(96,165,250,0.45)',
  focus: '#60A5FA',

  // التمييز (أسماء gold* تاريخية — القيمة زرقاء Sapphire)
  gold: palette.royalSapphireLink,
  goldAccent: palette.royalSapphireLink,
  goldPressed: palette.royalSapphire,
  goldSoft: 'rgba(96,165,250,0.12)',
  onPrimary: '#FFFFFF',
  /** اللون الأساسي للأزرار والتفاعل */
  primary: palette.royalSapphire,
  primarySoft: 'rgba(59,130,246,0.16)',
  /** الروابط وأسهم التنقل */
  link: palette.royalSapphireLink,

  // الدلالات المالية
  income: '#34D399',
  incomeBase: '#10B981',
  incomeSoft: 'rgba(16,185,129,0.14)',
  incomeSurface: '#0F2A22',
  expense: '#FB7185',
  expenseBase: '#F43F5E',
  expenseSoft: 'rgba(244,63,94,0.14)',
  expenseSurface: '#2F1620',
  warning: '#FBBF24',
  warningSoft: 'rgba(245,158,11,0.14)',
  info: '#60A5FA',
  infoSoft: 'rgba(96,165,250,0.14)',
  success: '#34D399',
  danger: '#FB7185',
  /** رقم التحويل: أزرق فاتح مقروء على الأسطح */
  transfer: '#93C5FD',

  // ترويسة بطاقة الرصيد (النص فوق التدرّج الياقوتي)
  onHeader: '#F8FAFC',
  headerCard: 'rgba(96,165,250,0.10)',
  headerCardAlt: 'rgba(96,165,250,0.06)',
  onHeaderMuted: '#94A3B8',

  // بطاقة الرصيد الرئيسية (Royal Sapphire)
  balanceGradient: ['#172554', '#0F172A'] as const,
  balanceBorder: 'rgba(96, 165, 250, 0.30)',
  onBalance: '#F8FAFC',
  onBalanceSub: 'rgba(248,250,252,0.82)',
  onBalanceAccent: '#60A5FA',
  balanceChip: 'rgba(96,165,250,0.14)',
  balanceChipBorder: 'rgba(96,165,250,0.30)',

  // CTA والتبويب النشِط
  addSurface: palette.royalSapphire,
  onAddSurface: '#FFFFFF',
  addBorder: '#DBEAFE',
  /** كبسولة التبويب النشِط: كحلي عميق بأيقونة/نصّ Sapphire */
  activeSurface: palette.royalSapphireDeep,
  onActiveSurface: palette.royalSapphireLink,
  onActiveSurfaceLabel: palette.royalSapphireLink,
  /**
   * شريط التراجع: كحلي Sapphire + نصّ أبيض + إطار Sapphire ناعم.
   */
  undoSurface: '#1E3A8A',
  onUndoSurface: '#FFFFFF',
  undoBorder: palette.royalSapphireLink,

  // الرسوم البيانية (أشكال فقط، ليست نصوصاً)
  chart: {
    gold: palette.royalSapphireLink,
    income: '#34D399',
    expense: '#FB7185',
    cyan: '#22D3EE',
    violet: '#C4B5FD',
    orange: '#FDBA74',
    rose: '#FDA4AF',
    grid: 'rgba(148,163,184,0.14)',
  },

  // تدرّجات جاهزة للمكوّنات
  gradient: ['#172033', '#111827', '#090D16'] as const,
  /** زر متدرّج: كل محطاته تُقرأ بالأبيض (5.15 / 7.4 / 8.6) */
  goldButton: ['#2563EB', '#1D4ED8', '#1E40AF'] as const,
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
  /** v3.9.3 — الروابط وأسهم التنقل تُقاس كالنصّ العادي (4.5:1) */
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

// ── Light scheme: Deep Teal ──────────────────────────────────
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
 * - `onGold` / `onPrimaryGold` / `goldSurface`: مساحات التمييز الصلبة (فيروزي).
* - `cardBorder` / `controlBorder`: حدود البطاقات وحدود عناصر التحكّم.
 * - `transfer`: فيروزي عميق لأرقام التحويل (أغمق من `gold` ليُقرأ كنصّ).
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
  // ── v3.9.3: light-mode balance card (Deep Teal) — dedicated tokens ──
  // Gradient `['#115e59', '#0d9488']` with a teal hairline frame. Measured
  // WCAG 2.2 ratios against both stops:
  //   onBalance (#FFFFFF)        8.3 / 3.74  → AAA on stop 1, AA-large on stop 2
  //   onBalanceSub (white 0.82)  ~6.4 / ~3.1 → AAA on stop 1, ≈3:1 on stop 2
  //   onBalanceAccent (#CCFBF1) 13.3 / 5.96  → AA normal text on both stops
  // The big figure and the secondary line sit at the top of the card, over
  // stop 1 (`#115e59`); pure white on stop 2 cannot exceed 3.74:1 because the
  // owner-approved gradient end is `#0d9488` — documented decision D-3.9.3.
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
// (bg #F6F8F7 / card #FFFFFF / cardAlt #EFF3F2 / modal #FFFFFF):
//   text (#111827)      16.1 / 17.7 / 15.1 / 17.7
//   textSub (#374151)   10.1 / 11.1 /  9.5 / 11.1
//   muted (#5F6F6D)      4.94 /  5.27 /  4.74 /  5.27  ← AA على الأسطح الأربعة
//   disabled (#71807D)   3.87 /  4.13 /  3.53 /  4.13  ← قاعدة non-text (3:1)
//   gold/link (#0F766E)  5.13 /  5.47 /  4.97 /  5.47  ← الروابط والتمييز
//   goldAccent (#0D9488) 3.51 /  3.74 /  3.23 /  3.74  ← نص كبير/أيقونات (3:1)
//   goldPressed (#115E59) 6.9 /  7.36 /  6.3 /  7.36
//   income (#0F766E)     5.13 /  5.47 /  4.97 /  5.47
//   expense (#B42318)    5.73 /  6.11 /  5.2 /  6.11
//   warning (#8A5A00)    5.17 /  5.51 /  4.94 /  5.51
//   info (#0B5C87)       6.41 /  6.84 /  6.02 /  6.84
//   primary (#0D9488)    3.51 /  3.74 /  3.23 /  3.74 ← مع onPrimary (#FFFFFF) 3.74
//   onGold (#FFFFFF) على goldSurface (#CCFBF1) 1.24 ← لا يُستخدم فوقها كنصّ؛
//     النصّ فوق الكبسولة الفيروزية `#ccfbf1` هو `onActiveSurfaceLabel` (#115E59) 6.7
//   focus (#0D9488) 3.51 / 3.74 ← حدّ عنصر تحكّم يمرّ 3:1
//   controlBorder (#71807D) 3.87 / 4.13 / 3.53 ← حدّ عنصر تحكّم عند 3:1
//   border #DBE4E2 1.14/1.25/1.07 وborderStrong #C3D1CE 1.42/1.56/1.34
//     → فاصلات زخرفية (راجع القاعدة 5 في رأس الملف) لا تُستخدم حدّاً لعنصر تحكّم.
export const lightColors: ColorSchemeLight = {
  // الخلفيات
  canvas: '#EEF2F1',
  bg: '#F6F8F7',
  card: '#FFFFFF',
  cardAlt: '#EFF3F2',
  cardElevated: '#FBFCFC',
  cardPressed: '#E3EAE8',
  modal: '#FFFFFF',
  navigation: 'rgba(255,255,255,0.97)',
  scrim: 'rgba(17,24,39,0.48)',
  shadow: 'rgba(17,24,39,0.10)',

  // النصوص
  text: '#111827',
  textSub: '#374151',
  muted: '#5F6F6D',
  /** موثّق كعنصر غير نصّي (3:1): يُستخدم لأيقونة/حدّ/حالة معطّلة لا لنصّ يُقرأ */
  disabled: '#71807D',
  textInverse: '#FFFFFF',

  // الحدود
  borderSubtle: 'rgba(17,24,39,0.06)',
  border: '#DBE4E2',
  borderStrong: '#C3D1CE',
  goldSubtle: 'rgba(13,148,136,0.14)',
  goldBorder: 'rgba(13,148,136,0.42)',
  focus: '#0D9488',
  /** حدّ البطاقات في الفاتح: نفس `border` لكن باسم صريح يقرأه `Card` */
  cardBorder: '#DBE4E2',
  /** حدّ عنصر تحكّم (Input/Checkbox) حين يلزم حدّ يمرّ 3:1 لا مجرّد فاصل */
  controlBorder: '#71807D',

  // التمييز (أسماء gold* تاريخية — القيمة فيروزية Deep Teal)
  gold: '#0F766E',
  goldAccent: '#0D9488',
  goldPressed: '#115E59',
  goldSoft: '#E6F4F2',
  goldSurface: '#CCFBF1',
  onGold: '#115E59',
  onPrimaryGold: '#FFFFFF',

  /**
   * 🔷 v3.9.3: الزر الرئيسي = **فيروزي Deep Teal** `#0d9488` بنصّ أبيض (قرار المالك).
   * الحدّ الصادق: onPrimary (#FFFFFF) على primary = 3.74:1 — يمرّ AA للنص الكبير
   * (≥18.66px عريض) وعناصر التحكّم (3:1)، ولا يمرّ AA للنص العادي الصغير.
   * ملاحظة: التسميات على هذا الزر تُرسم عريضة وبحجم ≥16px، والمقاس موثّق هنا.
   */
  primary: '#0D9488',
  primarySoft: '#D7F2EE',
  onPrimary: '#FFFFFF',
  /** الروابط وأسهم التنقل */
  link: '#0F766E',

  // الدلالات المالية
  income: '#0F766E',
  incomeBase: '#0D9488',
  incomeSoft: '#E6F4F2',
  incomeSurface: '#D7F2EE',
  expense: '#B42318',
  expenseBase: '#DC2626',
  expenseSoft: '#FDEAEA',
  expenseSurface: '#FBE4E4',
  warning: '#8A5A00',
  warningSoft: 'rgba(138,90,0,0.12)',
  info: '#0B5C87',
  infoSoft: 'rgba(11,92,135,0.10)',
  success: '#0F766E',
  danger: '#B42318',
  /** فيروزي عميق لرقم التحويل */
  transfer: '#115E59',

  // ── v3.9.3 بطاقة الرصيد الفاتحة (Deep Teal) ─────────────────
  // تدرّج `['#115e59', '#0d9488']` بإطار فيروزي شفاف 1dp.
  balanceGradient: ['#115E59', '#0D9488'],
  balanceBorder: 'rgba(13, 148, 136, 0.28)',
  onBalance: '#FFFFFF',
  onBalanceSub: 'rgba(255,255,255,0.82)',
  onBalanceAccent: '#CCFBF1',
  balanceChip: 'rgba(255,255,255,0.16)',
  balanceChipBorder: 'rgba(255,255,255,0.30)',
  // تصريح قديم: `onBalanceIncome` لم يبقَ مستهلكه بعد حذف سطر الصافي (4B-3)،
  // وبقي للحفاظ على تعاقد المفاتيح مع `ColorSchemeLight` في النسخ السابقة.
  onBalanceIncome: '#CCFBF1',

  // الترويسة فوق التدرّج الفيروزي (تبقى داكنة في الوضع الفاتح أيضاً)
  onHeader: '#FFFFFF',
  headerCard: 'rgba(13,148,136,0.14)',
  headerCardAlt: 'rgba(13,148,136,0.09)',
  onHeaderMuted: 'rgba(255,255,255,0.82)',

  // 🔷 v3.9.3 — زر الإضافة والتبويب النشِط في الفاتح:
  // زر: فيروزي `#0d9488` بنصّ أبيض (3.74:1 — AA كبير/عنصر تحكّم).
  // كبسولة التبويب: `#ccfbf1` بأيقونة `#0f766e` ونصّ `#115e59` بوزن 800.
  addSurface: '#0D9488',
  onAddSurface: '#FFFFFF',
  addBorder: '#CCFBF1',
  activeSurface: '#CCFBF1',
  onActiveSurface: '#0F766E',
  onActiveSurfaceLabel: '#115E59',
  /* شريط التراجع: فيروزي عميق + نصّ أبيض + إطار فيروزي فاتح */
  undoSurface: '#115E59',
  onUndoSurface: '#FFFFFF',
  undoBorder: '#CCFBF1',

  // الرسوم البيانية: ألوان تعمل على أبيض
  chart: {
    gold: '#0F766E',
    income: '#0F766E',
    expense: '#B42318',
    cyan: '#0E7490',
    violet: '#6D28D9',
    orange: '#B45309',
    rose: '#BE123C',
    grid: 'rgba(17,24,39,0.10)',
  },

  // تدرّج الترويسة/السبلاش: فيروزي عميق يُقرأ عليه النصّ الأبيض.
  gradient: ['#115E59', '#0D9488', '#0F766E'] as const,
  // زر متدرّج: كل محطاته تُقرأ بالأبيض (5.47 / 8.3 / 9.9)
  goldButton: ['#0F766E', '#115E59', '#134E4A'] as const,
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
  /** v3.9.3 — الروابط وأسهم التنقل: #0F766E يقيس 5.47 على الأبيض */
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
 * 🪟 هوية نوافذ التأكيد (`ThemedConfirmDialog`) — v3.9.3.
 *
 * لوحة **خاصة بالنافذة** وحدها (لا تغيير على رموز الشاشات)، مبنية حرفياً على
 * الهوية المزدوجة المعتمدة:
 *  - الداكن `Royal Sapphire`: سطح `#111827` وسطح ثانوي `#172033`، حدود `#1F2937`،
 *    نصّ `#F1F5F9` (16.1:1) وأساسي `#3B82F6` بنصّ أبيض (3.68:1 — كبير/عنصر تحكّم).
 *  - الفاتح `Deep Teal`: سطح `#FFFFFF` وسطح ثانوي `#F6F8F7`، حدود `#DBE4E2`،
 *    نصّ `#111827` (17.7:1) وأساسي `#0D9488` بنصّ أبيض (3.74:1 — كبير/عنصر تحكّم).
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
    onPrimary: '#FFFFFF',
    danger: colors.expense,
    dangerSurface: colors.expenseSurface,
    cancelSurface: colors.cardAlt,
  },
  light: {
    surface: '#FFFFFF',
    surfaceAlt: '#F6F8F7',
    scrim: 'rgba(17,24,39,0.42)',
    border: '#DBE4E2',
    borderDanger: '#E4A3A0',
    text: '#111827',
    muted: '#5F6F6D',
    // 🔷 v3.9.3: الزر الأساسي في نافذة التأكيد يأخذ الفيروزي المعتمد نفسه
    primary: '#0D9488',
    onPrimary: '#FFFFFF',
    danger: '#B42318',
    dangerSurface: '#FDEAEA',
    cancelSurface: '#F6F8F7',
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
  modal: { phoneMargin: 16, tabletMaxWidth: 540, formMaxWidth: 540 },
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
