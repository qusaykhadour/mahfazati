# نظام التصميم الفاخر لتطبيق محفظتي

**Luxury Design System & UI Blueprint**

> مقترح تاريخي. مرجع ٤٫٥٫١ المعتمد هو `03-decisions.md` و`src/theme/design-tokens.ts`. التبويبات الحالية هي الرئيسية والحركات والحسابات والديون والتقارير.

## الملخص التنفيذي

الهدف هو نقل «محفظتي» من واجهة مالية جيدة إلى تجربة مصرفية فاخرة، هادئة وواضحة، دون تغيير التموضع الوظيفي للشاشات الخمس: **الرئيسية، الحركات، الموازنات والأهداف، الديون، الحسابات**.

التوجه المقترح هو **Royal Emerald Banking**: خلفيات زمردية عميقة، طبقات واضحة، نصوص عالية التباين، وذهبي معدني لا يتجاوز بصرياً 12% من الشاشة. الأخضر مخصص للدخل والنجاح، والأحمر للمصروف والخطر، ولا يُستخدم اللون وحده لنقل المعنى.

المستودع يعمل حالياً على Expo SDK 58 وReact Native 0.88 وExpo Router، ويتضمن `expo-linear-gradient` و`react-native-svg`، لذلك يمكن تنفيذ هذا النظام دون إدخال مكتبة UI جديدة [1]. كما أن بنية المشروع تحتوي فعلياً على `TabBar.tsx` و`KeyboardAwareModal.tsx` و`TxForm.tsx` و`QuickTemplatesBar.tsx`، وهي نقاط الدمج المباشرة لهذا التصميم [2].

---

# 1. المبادئ البصرية

## 1.1 شخصية المنتج

يجب أن تشعر الواجهة بأنها:

- **خاصة:** البيانات هادئة وغير مكشوفة افتراضياً.
- **مصرفية:** محاذاة دقيقة، أرقام واضحة، وحالات مالية لا تحتمل الالتباس.
- **فاخرة:** الفخامة ناتجة عن المساحات والتفاصيل، لا عن كثرة الذهب.
- **عربية أصيلة:** RTL ليس قلباً آلياً للواجهة، بل ترتيب منطقي يبدأ من اليمين.
- **سريعة:** تسجيل حركة متكررة يجب ألا يتحول إلى نموذج طويل.
- **موثوقة:** كل حذف أو استيراد أو تحويل يشرح أثره قبل التنفيذ.

## 1.2 قاعدة استخدام الذهبي

الذهبي `#D4AF37` لون تمييز، وليس لون واجهة أساسي.

يستخدم في:

- إطار بطاقة الرصيد بسماكة 1px.
- الأيقونة النشطة في التنقل.
- زر رئيسي واحد في الشاشة.
- أرقام أو عناوين منتقاة.
- تقدم أهداف الادخار.
- Focus Ring والعناصر المحددة.

لا يستخدم في:

- فقرات النص.
- جميع حدود البطاقات.
- خلفيات مساحات كبيرة.
- أكثر من زر رئيسي في السياق نفسه.
- الدخل أو المصروف، لأن لهما ألواناً دلالية مستقلة.

**الهدف البصري:** تغطية الذهب بين 6% و12% من الشاشة، بما في ذلك الأيقونات والحدود.

---

# 2. ملف رموز التصميم

المسار المقترح:

`src/theme/design-tokens.ts`

```typescript
import { PixelRatio, Platform } from "react-native";

export type ColorScheme = "dark";
export type LayoutClass = "compact" | "medium" | "expanded";

/**
 * Mahfazati Luxury Design System
 *
 * قواعد أساسية:
 * 1. الذهب Accent فقط، ولا يتجاوز بصرياً 12% من الشاشة.
 * 2. لا يُستخدم اللون وحده لنقل دخل/مصروف/خطر.
 * 3. أحجام اللمس لا تقل عن 48dp.
 * 4. كل القياسات بوحدة dp ما لم يُذكر خلاف ذلك.
 */

export const palette = {
  emerald: {
    1000: "#040A07",
    950: "#07120E",
    900: "#0B1914",
    850: "#0E211A",
    800: "#11261E",
    750: "#152E25",
    700: "#19372B",
    600: "#24513F",
    500: "#317058",
    300: "#73A58E",
    100: "#D9E8E0",
  },

  gold: {
    700: "#9D7D1D",
    600: "#B89326",
    500: "#D4AF37",
    400: "#E3C456",
    300: "#F5D061",
    100: "#FFF4C2",
  },

  neutral: {
    0: "#FFFFFF",
    50: "#F8FAF9",
    100: "#EDF2EF",
    200: "#D9E2DD",
    300: "#B7C8BE",
    400: "#8FA49A",
    500: "#6F847A",
    600: "#4D6158",
    700: "#34463E",
    800: "#202F29",
    900: "#121C17",
    1000: "#050806",
  },

  income: {
    base: "#10B981",
    text: "#34D399",
    soft: "rgba(16, 185, 129, 0.14)",
    border: "rgba(52, 211, 153, 0.32)",
  },

  expense: {
    base: "#F43F5E",
    text: "#FF7187",
    soft: "rgba(244, 63, 94, 0.14)",
    border: "rgba(255, 113, 135, 0.32)",
  },

  warning: {
    base: "#F59E0B",
    text: "#FBBF24",
    soft: "rgba(245, 158, 11, 0.14)",
    border: "rgba(251, 191, 36, 0.32)",
  },

  info: {
    base: "#38BDF8",
    text: "#7DD3FC",
    soft: "rgba(56, 189, 248, 0.14)",
    border: "rgba(125, 211, 252, 0.30)",
  },
} as const;

export const colors = {
  background: {
    canvas: palette.emerald[950],
    base: palette.emerald[900],
    card: palette.emerald[850],
    cardElevated: palette.emerald[750],
    cardPressed: palette.emerald[700],
    modal: "#10271E",
    scrim: "rgba(2, 8, 5, 0.76)",
    navigation: "rgba(11, 25, 20, 0.96)",
  },

  text: {
    primary: "#F5F7F6",
    secondary: "#C4D1CA",
    tertiary: "#9BAEA4",
    disabled: "#6F847A",
    inverse: palette.emerald[950],
    gold: palette.gold[300],
  },

  border: {
    subtle: "rgba(217, 232, 224, 0.08)",
    default: "rgba(217, 232, 224, 0.14)",
    strong: "rgba(217, 232, 224, 0.24)",
    gold: "rgba(212, 175, 55, 0.52)",
    goldSubtle: "rgba(212, 175, 55, 0.22)",
    focus: palette.gold[300],
  },

  accent: {
    primary: palette.gold[500],
    primaryBright: palette.gold[300],
    primaryPressed: palette.gold[600],
    primarySoft: "rgba(212, 175, 55, 0.11)",
    onPrimary: palette.emerald[950],
  },

  semantic: {
    income: palette.income.text,
    incomeBase: palette.income.base,
    incomeSoft: palette.income.soft,
    expense: palette.expense.text,
    expenseBase: palette.expense.base,
    expenseSoft: palette.expense.soft,
    warning: palette.warning.text,
    warningSoft: palette.warning.soft,
    info: palette.info.text,
    infoSoft: palette.info.soft,
    success: palette.income.text,
    danger: palette.expense.text,
  },

  chart: {
    gold: palette.gold[400],
    income: palette.income.text,
    expense: palette.expense.text,
    cyan: "#67E8F9",
    violet: "#C4B5FD",
    orange: "#FDBA74",
    rose: "#FDA4AF",
    grid: "rgba(217, 232, 224, 0.10)",
  },
} as const;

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

export const borderWidth = {
  hairline: 0.5,
  default: 1,
  selected: 1.5,
  focus: 2,
} as const;

export const opacity = {
  disabled: 0.42,
  secondary: 0.72,
  pressed: 0.86,
  overlay: 0.76,
} as const;

export const iconSize = {
  xs: 16,
  sm: 20,
  md: 24,
  lg: 28,
  xl: 32,
  hero: 40,
} as const;

export const touchTarget = {
  minimum: 48,
  comfortable: 52,
  large: 56,
} as const;

export const shadows = {
  none: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },

  card: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.20,
    shadowRadius: 18,
    elevation: 4,
  },

  raised: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.28,
    shadowRadius: 24,
    elevation: 8,
  },

  modal: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.38,
    shadowRadius: 34,
    elevation: 14,
  },

  goldGlow: {
    shadowColor: palette.gold[500],
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 6,
  },
} as const;

export const gradients = {
  balance: [
    palette.emerald[750],
    palette.emerald[850],
    palette.emerald[950],
  ] as const,

  balanceHighlight: [
    "rgba(245, 208, 97, 0.13)",
    "rgba(212, 175, 55, 0.02)",
    "rgba(212, 175, 55, 0)",
  ] as const,

  goldButton: [
    palette.gold[300],
    palette.gold[500],
    palette.gold[600],
  ] as const,

  modal: [
    palette.emerald[750],
    "#10271E",
  ] as const,

  progressGold: [
    palette.gold[300],
    palette.gold[500],
  ] as const,

  progressIncome: [
    "#34D399",
    palette.income.base,
  ] as const,
} as const;

export const typography = {
  fontFamily: {
    regular: Platform.select({
      android: "sans-serif",
      ios: "System",
      default: "System",
    }),
    medium: Platform.select({
      android: "sans-serif-medium",
      ios: "System",
      default: "System",
    }),
    bold: Platform.select({
      android: "sans-serif",
      ios: "System",
      default: "System",
    }),
    mono: Platform.select({
      android: "monospace",
      ios: "Menlo",
      default: "monospace",
    }),
  },

  weight: {
    regular: "400",
    medium: "500",
    semibold: "600",
    bold: "700",
    heavy: "800",
  },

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

export const motion = {
  duration: {
    instant: 80,
    fast: 140,
    normal: 220,
    slow: 320,
    sheet: 380,
  },

  spring: {
    responsive: {
      damping: 22,
      stiffness: 260,
      mass: 0.9,
    },
    gentle: {
      damping: 24,
      stiffness: 180,
      mass: 1,
    },
  },
} as const;

export const breakpoints = {
  compactMax: 599,
  mediumMin: 600,
  expandedMin: 840,
  wideMin: 1200,
} as const;

export const layout = {
  compact: {
    columns: 4,
    gutter: 16,
    margin: 16,
    contentMaxWidth: 560,
    navigation: "bottom" as const,
  },

  medium: {
    columns: 8,
    gutter: 20,
    margin: 24,
    contentMaxWidth: 840,
    navigation: "rail" as const,
  },

  expanded: {
    columns: 12,
    gutter: 24,
    margin: 32,
    contentMaxWidth: 1180,
    navigation: "rail" as const,
  },

  rail: {
    collapsedWidth: 80,
    expandedWidth: 228,
  },

  modal: {
    phoneHorizontalMargin: 16,
    tabletMaxWidth: 620,
    formMaxWidth: 720,
  },

  card: {
    phonePadding: 16,
    tabletPadding: 20,
  },
} as const;

export function getLayoutClass(width: number): LayoutClass {
  if (width >= breakpoints.expandedMin) return "expanded";
  if (width >= breakpoints.mediumMin) return "medium";
  return "compact";
}

export function getLayoutTokens(width: number) {
  return layout[getLayoutClass(width)];
}

export function getTypeScale(width: number) {
  return width >= breakpoints.mediumMin
    ? typography.tablet
    : typography.phone;
}

/**
 * يحترم إعداد تكبير الخط في Android دون السماح لأرقام البطاقات
 * بتدمير التخطيط. النصوص العادية يجب أن تبقى قابلة للتكبير الكامل.
 */
export function accessibleFontSize(
  baseSize: number,
  maxScale = 1.6,
): number {
  const systemScale = PixelRatio.getFontScale();
  return Math.round(baseSize * Math.min(systemScale, maxScale));
}

export const components = {
  button: {
    height: {
      sm: 44,
      md: 52,
      lg: 56,
    },
    horizontalPadding: {
      sm: 14,
      md: 18,
      lg: 22,
    },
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
    borderWidth: 1,
  },

  transactionRow: {
    minimumHeight: 72,
    iconContainer: 44,
    gap: spacing[3],
  },

  tabBar: {
    height: 72,
    horizontalMargin: 12,
    bottomMargin: 8,
    radius: 22,
    icon: 24,
    labelSize: 11,
  },

  modal: {
    radius: radius.modal,
    topRadius: radius.sheetTop,
    handleWidth: 42,
    handleHeight: 4,
    phoneMaxHeightRatio: 0.92,
  },

  progress: {
    trackHeight: 8,
    goalTrackHeight: 10,
    radius: radius.pill,
  },

  badge: {
    minimumHeight: 28,
    horizontalPadding: 10,
    radius: radius.pill,
  },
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

export const theme = {
  palette,
  colors,
  spacing,
  radius,
  borderWidth,
  opacity,
  iconSize,
  touchTarget,
  shadows,
  gradients,
  typography,
  motion,
  breakpoints,
  layout,
  components,
  zIndex,
} as const;

export type MahfazatiTheme = typeof theme;

export default theme;
```

## ملاحظات تطبيق الملف

- لا تُقحم الألوان المباشرة داخل `StyleSheet.create`. كل لون يجب أن يأتي من `theme`.
- استخدم `useWindowDimensions()` لتحديث `getLayoutClass(width)` عند الدوران أو Multi-window.
- لا تختبر اسم جهاز مثل Redmi Pad 2. اعتمد العرض المتاح بالـdp، لأن النافذة قد تكون أصغر من الشاشة الفعلية.
- لا تضع كل خصائص النص ضمن Token واحد ثم تنشره على `Text` دون تحديد الوزن واللون، لأن الوزن دلالي وليس مجرد حجم.
- `expense.base` مناسب للأشكال والمساحات الصغيرة. للنصوص فوق الخلفيات الداكنة استخدم `expense.text` لضمان تباين أفضل.
- قيمة الذهب الأساسية تُستخدم في الحدود والأشكال، بينما `gold.300` تُستخدم عند كتابة نص ذهبي صغير.

## لوحة الوضع الفاتح — «Royal Ivory & Emerald Light» (`v3.7.1`)

الوضع الداكن (`Royal Emerald Banking`) هو أساس الهوية ولم يتغيّر في `v3.7.1`؛ وأُضيف إلى جانبه وضع فاتح **بنفس عائلات اللون** لا بلوحة موازية: عاجي ناعم للخلفية، أبيض للبطاقات، زمردي فحمي للنص، وذهب ملكي للتمييز. كل قيمه في `lightColors` داخل `src/theme/design-tokens.ts` (ونفس المفاتيح حرفياً لمفاتيح `colors` الداكنة — أي مفتاح ناقص = خطأ أنواع).

| الدور | الرمز | الفاتح | الداكن (مرجع) |
|---|---|---|---|
| خلفية الصفحة | `bg` | `#F2F5F3` | `#0B1914` |
| بطاقة | `card` | `#FFFFFF` | `#0E211B` |
| بطاقة ثانية | `cardAlt` | `#E6EEEA` | `#11261E` |
| إطار البطاقة | `cardBorder` / `border` | `#C8D5CE` | `#23473B` (شفاف 14%) |
| نص أساسي | `text` | `#0B1914` | `#F5F7F6` |
| نص ثانوي | `textSub` | `#384E45` | `#C4D1CA` |
| نص خفيف | `muted` | `#4A6157` | `#9BAEA4` |
| زر رئيسي | `primary` / `onPrimary` | `#0F3D2E` / `#FFFFFF` | ذهبي `#F5D061` / `#07120E` |
| ذهب نصّي | `gold` | `#856419` (4.99–5.48:1) | `#F5D061` |
| سطح ذهبي صلب | `goldSurface` / `onGold` | `#D4AF37` / `#0B1914` (8.58:1) | ذهبي / `#0B1914` |
| دخل / مصروف | `income` / `expense` | `#0F7A49` / `#B42318` | `#34D399` / `#FF7187` |
| تحويل | `transfer` | `#6E5415` | `#E3C456` |

**قواعد لا تُكسر في الوضع الفاتح:**

1. **لا بطاقة بلا إطار مرئي**: `borderWidth: 1` بلون `cardBorder`، مع ظل خفيف موحّد `elevation: 2` — البطاقة البيضاء على عاجي `#F2F5F3` تحتاج الحدّ والظل معاً لتنفصل.
2. **لا زر بلا خلفية أو إطار**: الرئيسي زمردي `#0F3D2E` بنص أبيض، والثانوي خلفية `#E6EEEA` وإطار `#B4C6BD`، والـ`ghost` إطار رفيع `border` على خلفية شفافة. الزر الشفاف بلا حدود ممنوع.
3. **الذهب في الفاتح نصّ وحدّ، لا ملء**: النص الذهبي `#856419`، وأي مساحة ذهبية صلبة تستعمل `goldSurface #D4AF37` ونصّها `onGold #0B1914` — لأن `onGold` على `#856419` يقيس 3.30:1 فقط.
4. **الحدود الشعرية زخرفية**: `border`/`borderStrong` لا تصل 3:1 في أي وضع؛ حدود عناصر التحكّم تُقاس على `focus`/`controlBorder` (≥ 3:1) كما في WCAG 1.4.11.
5. **أهداف اللمس 48dp**: `components.button.height.md = 52`، و`Btn small = 48`، و`Field.minHeight = 54`.

**الاتجاه (`RTL`/`LTR`)**: كل شاشة ونافذة تأخذ محاذاتها من `useAppLayout()` في `src/components/ui.tsx` — مشتقّ من `useI18n().locale` وحده، بلا `I18nManager.forceRTL` وبلا لغة الجهاز. يعيد `{ isRTL, dir, row, textAlign, writingDirection, rowStyle, textStyle }`؛ الصف يأخذ `...rowStyle` والنص `...textStyle`، و`rowStyle.direction` مثبّت على `'ltr'` عن قصد حتى لا ينقلب الصف مرتين تحت جذر يفرض الاتجاه.

**الشعار**: `BrandLogo` (`src/components/BrandLogo.tsx`) هو المصدر الوحيد — درع زمردي `#0B1914` بإطار ذهبي `#D4AF37` ومحفظة ذهبية بنفس هندسة `assets/icon.png`، بخلفية شفافة تظهر على الأبيض والزمردي. `Logo.tsx` صار إعادة تصدير له فقط.

---

# 3. التباين وإمكانية الوصول

## 3.1 أزواج الألوان المعتمدة

| الاستخدام | المقدمة | الخلفية | القرار |
|---|---|---|---|
| النص الأساسي | `#F5F7F6` | `#07120E` | معتمد للنصوص كلها |
| النص الثانوي | `#C4D1CA` | `#07120E` | معتمد |
| النص الثالثي | `#9BAEA4` | `#07120E` | للعناوين الثانوية والوصف |
| نص ذهبي | `#F5D061` | `#07120E` | معتمد |
| دخل كنص | `#34D399` | `#07120E` | معتمد |
| مصروف كنص | `#FF7187` | `#07120E` | معتمد |
| زر ذهبي | `#07120E` | `#D4AF37` | معتمد |
| نص على بطاقة | `#F5F7F6` | `#0E211A` | معتمد |

يجب التحقق آلياً من نسب التباين في الاختبارات، لأن الشفافية والتدرجات قد تغير النسبة النهائية.

## 3.2 قواعد الوصول

- أقل مساحة لمس: **48×48dp**.
- النصوص العادية تحترم تكبير الخط حتى 200%.
- أرقام الرصيد يمكن تقييدها إلى 160% مع السماح بالتفاف أو تصغير محكوم.
- لا يُستخدم الأحمر أو الأخضر وحده. أضف دائماً:
  - رمز `+` أو سهم صاعد للدخل.
  - رمز `−` أو سهم هابط للمصروف.
  - تسمية نصية لقارئ الشاشة.
- الرسوم البيانية لها ملخص نصي وجدول بديل.
- البطاقات القابلة للضغط تحمل `accessibilityRole="button"`.
- المبلغ يُقرأ بصيغة كاملة، مثل: “مصروف، اثنان وثمانون دولاراً”.
- عند إخفاء الأرصدة، لا تبقى القيمة الحقيقية في `accessibilityLabel`.
- احترام `Reduce Motion` وإلغاء حركات الأرقام والانتقالات الزخرفية عند تفعيله.

---

# 4. نظام الأيقونات

## 4.1 النمط

- شبكة أساسية: **24×24**.
- مساحة رسم آمنة: **20×20**.
- سماكة الخط: **1.8px** في الحجم 24.
- نهايات مستديرة.
- نصف قطر داخلي: 2px.
- النمط الأساسي: Line Icon.
- الحالة النشطة: خط ذهبي مع سطح ذهبي شفاف بنسبة 10%.
- الحالة غير النشطة: `text.tertiary`.
- لا تخلط أيقونات Line وFilled في شريط التنقل.

## 4.2 مجموعة الأيقونات الأساسية

| الاسم البرمجي | المفهوم |
|---|---|
| `home` | الرئيسية |
| `transactions` | سهمان ماليان متعاكسان |
| `budgets` | دائرة تقدم أو مقياس |
| `debts` | مصافحة أو سجل دين |
| `accounts` | محفظة أو بطاقات |
| `expense` | سهم مائل إلى أسفل |
| `income` | سهم مائل إلى أعلى |
| `transfer` | سهمان أفقيان |
| `cash` | أوراق نقدية مبسطة |
| `bank` | مبنى مصرفي هندسي |
| `wallet` | محفظة رقمية |
| `goal` | هدف دائري |
| `lock` | قفل |
| `receipt` | إيصال |
| `calendar` | تاريخ |
| `filter` | مرشح |
| `search` | بحث |
| `more` | قائمة إضافية |
| `eye` / `eye-off` | إظهار وإخفاء القيم |
| `warning` | تحذير |
| `check` | نجاح |
| `undo` | تراجع |

كل أيقونة جديدة يجب أن تنجح عند 16dp قبل اعتمادها عند 24 أو 32dp.

---

# 5. المكوّنات الأساسية

## 5.1 بطاقة الرصيد الإجمالي الملكية

**الهدف:** أن تكون مركز الشاشة الرئيسية دون أن تبدو كإعلان ذهبي.

### البنية

1. ترويسة صغيرة:
   - “إجمالي الثروة”.
   - زر إظهار/إخفاء.
   - قائمة اختيار العملة المرجعية.
2. المبلغ:
   - حجم 30sp على الهاتف و38sp على التابلت.
   - أرقام لاتينية مع عزل اتجاهي داخل العربية.
3. مقارنة الشهر:
   - صافي التغير.
   - نسبة التغير.
   - أيقونة اتجاه.
4. شريط العملات:
   - شرائح أفقية: SYP، USD، EUR.
   - كل شريحة تعرض الرصيد ونسبته من الإجمالي.
5. الإجراءات:
   - مصروف.
   - دخل.
   - تحويل.

### الشكل

- التدرج: `gradients.balance`.
- الإطار: `1px colors.border.gold`.
- نصف القطر: 22dp.
- Padding: 20dp هاتف، 24dp تابلت.
- لمعة علوية خفيفة لا تتجاوز 13% opacity.
- لا تستخدم ظل ذهبياً دائماً. يظهر `goldGlow` فقط عند التركيز أو الضغط.
- لا يزيد عدد العملات الظاهرة على 3، والباقي داخل “عرض الكل”.

## 5.2 بطاقة الحساب

ارتفاع مريح بين 104 و120dp.

تتكون من:

- أيقونة نوع الحساب داخل حاوية 44dp.
- اسم الحساب.
- نوعه وعملته.
- الرصيد بمحاذاة الطرف المقابل.
- تغير الشهر أو آخر تحديث.
- زر قائمة إضافية 48dp.

الحالات:

- **عادي:** بطاقة أساسية.
- **محدد:** حد ذهبي 1.5px.
- **مؤرشف:** opacity منخفض مع شارة “مؤرشف”.
- **رصيد سالب:** قيمة حمراء مع أيقونة تحذير.
- **مخفي:** نقاط بدلاً من الأرقام، بما في ذلك Accessibility.

على التابلت تظهر الحسابات كشبكة من عمودين أو ثلاثة، لا كصفوف بعرض الشاشة كله.

## 5.3 صف الحركة

- الحد الأدنى للارتفاع: 72dp.
- أيقونة تصنيف 44dp.
- اسم التصنيف أو الطرف.
- الملاحظة المختصرة في السطر الثاني.
- المبلغ والتاريخ في الطرف المقابل.
- دخل: `+` وأخضر.
- مصروف: `−` وأحمر.
- تحويل: سهمان ولون معلوماتي.
- الضغط يفتح التفاصيل.
- السحب ليس مطلوباً للحذف، لأن سلوك السحب أقل وضوحاً في RTL.
- الضغط المطول يدخل وضع التحديد المتعدد الموجود في التطبيق [3].

## 5.4 بطاقة الموازنة

تتكون من:

- اسم التصنيف وأيقونته.
- “المصروف / الحد”.
- النسبة.
- Progress Bar بارتفاع 8dp.
- المبلغ المتبقي.

الألوان:

- أقل من 70%: أخضر هادئ.
- من 70% إلى 89%: ذهبي.
- من 90% إلى 99%: برتقالي.
- 100% فأكثر: أحمر.

يجب ألا يتغير اللون دون تسمية:

- “ضمن الحد”.
- “اقتربت من الحد”.
- “تجاوزت الموازنة”.

## 5.5 بطاقة الهدف

- اسم الهدف.
- القيمة الحالية والهدف النهائي.
- تاريخ الاستحقاق.
- Progress Bar ذهبي بارتفاع 10dp.
- التقدم بالنسبة المئوية.
- زر “إضافة مساهمة”.

عند بلوغ 100%:

- يتحول رمز الهدف إلى Check ذهبي.
- لا تستخدم قصاصات احتفال أو Animation طويل.
- تعرض رسالة قصيرة: “اكتمل الهدف”.

## 5.6 بطاقة الدين

يجب أن تفرق مباشرة بين:

- **لي عنده:** أخضر مع سهم متجه إليّ.
- **عليّ له:** أحمر مع سهم متجه للخارج.

البنية:

- الاسم.
- صافي المبلغ.
- حالة الاستحقاق.
- أقرب موعد.
- Progress للمبلغ المسدد.
- إجراء سريع: “تسجيل دفعة”.

الديون المتأخرة تحصل على شارة نصية حمراء، ولا تتحول البطاقة كلها إلى الأحمر.

---

# 6. الأزرار والحقول

## 6.1 الأزرار

### Primary Gold

- الخلفية: `gradients.goldButton`.
- النص: زمردي عميق.
- الارتفاع: 52dp.
- نصف القطر: 14dp.
- يستخدم مرة واحدة فقط في كل Modal أو سياق.

### Secondary

- خلفية البطاقة المرتفعة.
- حد `border.default`.
- نص أساسي.
- عند التحديد يتحول الحد إلى ذهبي.

### Ghost

- خلفية شفافة.
- نص ثانوي.
- لا يستخدم للإجراء الأساسي.

### Destructive

- خلفية حمراء شفافة.
- نص `expense.text`.
- لا يستخدم كزر افتراضي في النوافذ.
- الحذف النهائي يحتاج خطوة تأكيد واضحة.

## 6.2 الحقول

- ارتفاع 54dp.
- Label ثابت فوق الحقل، وليس Placeholder فقط.
- Placeholder بلون `text.disabled`.
- الحد الافتراضي خافت.
- Focus: حد ذهبي 2px.
- Error: حد أحمر ورسالة تحت الحقل.
- الأرقام المالية تستخدم اتجاه `LTR` مع محاذاة تتبع لغة الواجهة.
- حقل المبلغ أكبر بصرياً من بقية الحقول.
- لا تستخدم Floating Labels لأنها تزيد التعقيد مع العربية وتكبير الخط.

---

# 7. النوافذ المنبثقة

المشروع يحتوي على `KeyboardAwareModal.tsx` و`KeyboardAwareScrollView.tsx`، لذلك الأفضل تطويرهما بدلاً من إنشاء نظام Modal موازٍ [2].

## 7.1 الهاتف

استخدم Bottom Sheet بصرياً:

- يبدأ من الأسفل.
- نصف قطر علوي 28dp.
- Scrim بنسبة 76%.
- Handle بقياس 42×4dp.
- أقصى ارتفاع 92% من المساحة الآمنة.
- العنوان والإغلاق ثابتان.
- المحتوى Scrollable.
- أزرار الحفظ ثابتة فوق لوحة المفاتيح.

## 7.2 التابلت

- نافذة مركزية بعرض 560 إلى 620dp.
- النماذج الكبيرة حتى 720dp.
- نصف القطر: 24dp.
- لا تمتد من طرف إلى طرف.
- التحويلات المعقدة يمكن تقسيمها إلى عمودين:
  - الحساب والمبلغ.
  - العملة والسعر والملاحظات.

## 7.3 ترتيب الإجراءات

في العربية:

- الإجراء الأساسي عند الطرف النهائي المنطقي، لا عبر قيم `left/right` ثابتة.
- استخدم `flexDirection` واعتماد RTL المركزي الموجود في المشروع.
- “إلغاء” Secondary.
- “حفظ” Primary.
- “حذف” منفصل بصرياً ولا يوضع بجانب “حفظ” بنفس الوزن.

---

# 8. التنقل

## 8.1 الهاتف: Bottom Tab Bar

الشاشات الخمس تبقى في موقعها الوظيفي نفسه.

الترتيب العربي من اليمين إلى اليسار:

1. الرئيسية.
2. الحركات.
3. الموازنات.
4. الديون.
5. الحسابات.

في الإنجليزية ينعكس الترتيب البصري تلقائياً مع بقاء المعنى المنطقي.

### الشكل

- الارتفاع: 72dp إضافة إلى Safe Area.
- الخلفية: `colors.background.navigation`.
- حد علوي خافت.
- Blur اختياري فقط إذا لم يسبب هبوطاً في الأداء.
- العنصر النشط:
  - حاوية أيقونة ذهبية شفافة.
  - أيقونة ذهبية.
  - Label ذهبي فاتح.
- العنصر غير النشط:
  - أيقونة ونص ثالثي.
- لا تستخدم زر FAB ضخم في المنتصف، لأنه يقطع التسلسل الوظيفي ويضغط التبويبات الخمسة.

## 8.2 التابلت: Navigation Rail

عند عرض 600dp أو أكثر:

- استبدل Bottom Tab Bar بـNavigation Rail.
- العربية: Rail على اليمين.
- الإنجليزية: Rail على اليسار.
- العرض المطوي: 80dp.
- العرض الموسع: 228dp عندما تسمح النافذة.
- يحتوي أعلى الشريط على الشعار واسم المساحة.
- التبويبات الخمسة في الوسط.
- الإعدادات والقفل في الأسفل.

عند عرض 840dp أو أكثر:

- استخدم Master-Detail.
- القائمة في العمود الأول.
- التفاصيل في العمود الثاني.
- لا تفتح شاشة جديدة كاملة لمجرد عرض حركة أو حساب.

---

# 9. Blueprint الشاشات الخمس

## 9.1 الرئيسية

### الهاتف

1. App Bar:
   - اسم المساحة.
   - زر إخفاء الأرصدة.
   - إشعارات.
2. بطاقة الرصيد الملكية.
3. الإجراءات السريعة: مصروف، دخل، تحويل.
4. ملخص الشهر:
   - الدخل.
   - المصروف.
   - الصافي.
5. الموازنات القريبة من الحد.
6. الحسابات.
7. آخر الحركات.
8. بطاقة أسعار الصرف قابلة للطي.

### التابلت

شبكة 12 عموداً:

- بطاقة الرصيد: 7 أعمدة.
- ملخص الشهر: 5 أعمدة.
- الحسابات: 7 أعمدة.
- الموازنات والتنبيهات: 5 أعمدة.
- آخر الحركات: 8 أعمدة.
- أسعار الصرف: 4 أعمدة.

**قرار مهم:** أسعار الصرف لا تظهر قبل الرصيد أو الإجراءات، لأنها وظيفة مساندة وليست الغرض الرئيسي.

## 9.2 الحركات

### الترويسة

- العنوان.
- بحث.
- Filter.
- Import/Export داخل قائمة إضافية.
- زر إضافة حركة.

### المحتوى

- Quick Templates Bar الحالي يبقى تحت الترويسة، لكن يعاد تصميمه كشرائح صغيرة عالية التباين [2].
- فلاتر نشطة على شكل Chips.
- تجميع الحركات حسب التاريخ.
- Sticky Date Header.
- إجمالي يومي اختياري.
- Undo Snackbar بعد الحذف أو الإضافة السريعة، استناداً إلى السلوك الموجود في الإصدار الحالي [2].

### التابلت

- عمود قائمة بعرض 42%.
- لوحة تفاصيل بعرض 58%.
- اختيار حركة لا ينقل المستخدم إلى صفحة كاملة.
- Multi-select Toolbar يظهر أعلى قائمة الحركات.

## 9.3 الموازنات والأهداف

تبقى شاشة وظيفية واحدة، مع Segmented Control:

- الموازنات.
- الأهداف.

### الموازنات

- بطاقة إجمالي الإنفاق.
- الحالة العامة للشهر.
- قائمة الموازنات مرتبة حسب الأقرب للتجاوز.
- زر “إضافة موازنة”.

### الأهداف

- إجمالي المدخرات نحو الأهداف.
- الأهداف النشطة.
- الأهداف المكتملة في قسم مطوي.
- زر “إضافة هدف”.

### التابلت

- Segmented Control في الأعلى.
- Summary بعرض كامل.
- شبكة بطاقات من عمودين.
- لوحة تفاصيل جانبية عند اختيار بطاقة.

## 9.4 الديون

### أعلى الشاشة

- صافي الديون:
  - “لي”.
  - “عليّ”.
  - “الصافي”.
- Segmented Control:
  - الكل.
  - لي.
  - عليّ.
  - متأخر.

### القائمة

- تجمع حسب الشخص.
- تعرض صافي العلاقة أولاً.
- تفاصيل الديون الفردية تظهر عند التوسيع.
- “تسجيل دفعة” هو الإجراء الأسرع.
- “إضافة دين” هو الإجراء الرئيسي.

### التابلت

- الأشخاص في القائمة.
- كشف حساب الشخص في لوحة التفاصيل.
- Timeline للديون والمدفوعات.
- زر تصدير كشف الشخص.

## 9.5 الحسابات

### أعلى الشاشة

- إجمالي الحسابات.
- توزيع حسب العملة.
- Filter حسب:
  - نقدي.
  - بنك.
  - محفظة رقمية.
  - مؤرشف.

### المحتوى

- الحسابات النشطة.
- شبكة من بطاقتين على الهاتف العريض والتابلت.
- الحسابات المؤرشفة داخل Accordion منفصل.
- الضغط يفتح:
  - الرصيد.
  - حركات الحساب.
  - أداء الشهر.
  - تعديل.
  - أرشفة.

### التابلت

- Grid للحسابات في العمود الأول.
- تفاصيل الحساب والحركات في العمود الثاني.
- لا تعرض بطاقات بعرض شاشة 11 بوصة كاملاً.

---

# 10. App Shortcuts

التطبيق يملك Scheme باسم `mahfazati` ويستخدم Expo Router، ما يسمح بتوجيه الاختصارات إلى مسارات إنشاء الحركة [1][4].

## 10.1 الاختصارات المقترحة

عند الضغط المطول على أيقونة التطبيق:

1. **إضافة مصروف**
   - الرابط: `mahfazati://tx-new?kind=expense&source=shortcut`
2. **إضافة دخل**
   - الرابط: `mahfazati://tx-new?kind=income&source=shortcut`
3. **تحويل بين الحسابات**
   - الرابط: `mahfazati://tx-new?kind=transfer&source=shortcut`
4. **فتح البحث**
   - الرابط: `mahfazati://transactions?focus=search&source=shortcut`

لا تتجاوز أربعة اختصارات، لأن القائمة تصبح أقل وضوحاً وقد يقتطع Android العناصر الأقل أولوية.

## 10.2 مسار المصروف أو الدخل في أربع تفاعلات

1. ضغط مطول على أيقونة التطبيق.
2. اختيار “إضافة مصروف” أو “إضافة دخل”.
3. إدخال المبلغ أو اختيار Template محفوظ.
4. الضغط على “حفظ”.

لتحقيق ذلك:

- النوع محدد مسبقاً من الرابط.
- الحساب الافتراضي هو آخر حساب استُخدم لهذا النوع.
- التصنيف الافتراضي هو آخر تصنيف أو Template مختار.
- التاريخ هو الآن.
- العملة تأتي من الحساب.
- لوحة الأرقام تحصل على Focus فور انتهاء المصادقة.
- الحقول المتقدمة مطوية.
- بعد الحفظ يظهر Undo Snackbar لمدة 5 ثوانٍ.
- إذا كان التطبيق مقفلاً، يمر المستخدم عبر `LockGate` ثم يُستأنف الاختصار نفسه، لا الصفحة الرئيسية.

## 10.3 مواصفات Android التقنية

لأن مكتبة اختصارات ليست ضمن اعتماديات المستودع الحالية [1]، الخيار الأكثر تحكماً هو Config Plugin محلي ينشئ:

- `res/xml/shortcuts.xml`.
- تعريف `android.app.shortcuts` داخل Activity الرئيسية.
- Intent لكل Shortcut.
- أيقونات Monochrome واضحة.
- Deep Links متوافقة مع Expo Router.

بنية XML المقترحة:

```xml
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
    <shortcut
        android:shortcutId="add_expense"
        android:enabled="true"
        android:icon="@drawable/ic_shortcut_expense"
        android:shortcutShortLabel="@string/shortcut_expense_short"
        android:shortcutLongLabel="@string/shortcut_expense_long">
        <intent
            android:action="android.intent.action.VIEW"
            android:data="mahfazati://tx-new?kind=expense&amp;source=shortcut" />
        <categories android:name="android.shortcut.conversation" />
    </shortcut>

    <shortcut
        android:shortcutId="add_income"
        android:enabled="true"
        android:icon="@drawable/ic_shortcut_income"
        android:shortcutShortLabel="@string/shortcut_income_short"
        android:shortcutLongLabel="@string/shortcut_income_long">
        <intent
            android:action="android.intent.action.VIEW"
            android:data="mahfazati://tx-new?kind=income&amp;source=shortcut" />
    </shortcut>

    <shortcut
        android:shortcutId="add_transfer"
        android:enabled="true"
        android:icon="@drawable/ic_shortcut_transfer"
        android:shortcutShortLabel="@string/shortcut_transfer_short"
        android:shortcutLongLabel="@string/shortcut_transfer_long">
        <intent
            android:action="android.intent.action.VIEW"
            android:data="mahfazati://tx-new?kind=transfer&amp;source=shortcut" />
    </shortcut>
</shortcuts>
```

ملاحظة: يجب اختبار روابط الاختصار في حالات:

- التطبيق مغلق.
- التطبيق في الخلفية.
- التطبيق مقفول بـPIN.
- فتح بالبصمة.
- عدم وجود مستخدم أو مساحة مختارة.
- إعادة إنشاء Activity على أجهزة Xiaomi.

---

# 11. RTL والأرقام والعملات

## 11.1 قواعد الاتجاه

- استخدم `start/end` منطقياً، ولا تكرر `left/right` في المكوّنات.
- ترتيب الأيقونة والنص يتبع لغة الواجهة.
- الأسهم التي تعبّر عن “التالي” تنعكس.
- الأسهم المالية لا تنعكس إذا كانت دلالتها ارتفاعاً أو انخفاضاً.
- الرسوم الزمنية تبقى من الأقدم إلى الأحدث من اليسار إلى اليمين، حتى داخل العربية، مع شرح واضح.
- Navigation Rail يظهر يميناً في العربية ويساراً في الإنجليزية.
- لا تقلب شعار التطبيق أو أيقونات العملات.

## 11.2 عرض الأموال

المبالغ تحتاج مكوّناً موحداً:

`MoneyText`

مسؤولياته:

- عزل اتجاه الرقم.
- تنسيق الفواصل العشرية.
- منع كسر العملة عن المبلغ.
- إخفاء القيمة بأمان.
- توفير `accessibilityLabel`.
- إضافة علامة `+` للدخل و`−` للمصروف.
- التحكم بعدد المنازل العشرية حسب العملة.
- عدم تصغير الخط إلى أقل من 20sp داخل بطاقة الرصيد.

مثال بصري عربي:

`12,450.00 USD`

ولا يُعرض:

`USD 12,450.00` داخل العربية إلا إذا كان ذلك اختيار المستخدم.

---

# 12. الحركة والتفاعل

- ضغط البطاقة: Scale إلى 0.985 خلال 140ms.
- فتح Modal: 320 إلى 380ms.
- تبديل Tab: 180 إلى 220ms.
- تحديث Progress: 320ms.
- Undo Snackbar: دخول 220ms، بقاء 5 ثوانٍ.
- Skeleton Loading يستخدم لمعاناً ضعيفاً جداً، أو Pulse دون حركة أفقية طويلة.
- لا تحرك الرصيد عند كل دخول للتطبيق.
- لا تستخدم Confetti.
- Haptic خفيف عند:
  - نجاح الحفظ.
  - بلوغ هدف.
  - اختيار Tab.
- Haptic تحذيري عند:
  - محاولة حذف.
  - فشل PIN.
- يجب تعطيل Haptic الزائد أثناء إدخال كل رقم.

---

# 13. الحالات المطلوبة لكل شاشة

كل شاشة ومكوّن بيانات يجب أن يملك الحالات التالية:

| الحالة | المعالجة |
|---|---|
| Loading | Skeleton مطابق للشكل النهائي |
| Empty | شرح قصير وزر إجراء واحد |
| Error | سبب مفهوم وزر إعادة المحاولة |
| Offline | لا يظهر كخطأ للوظائف المحلية |
| Locked | إخفاء كامل للمعلومات |
| Hidden amounts | استبدال الأرقام وإخفاؤها عن قارئ الشاشة |
| Partial data | عرض المتاح مع تنبيه غير حاجب |
| Destructive confirmation | شرح ما سيُحذف وهل يمكن التراجع |
| Success | Snackbar قصير مع Undo عند الإمكان |

مثال الحالة الفارغة للديون:

> لا توجد ديون مسجلة  
> أضف ما لك أو ما عليك، وتابع الدفعات ومواعيد الاستحقاق.

الزر: **إضافة دين**

---

# 14. هيكل المكوّنات المقترح

```text
src/
  theme/
    design-tokens.ts
    ThemeProvider.tsx
    useResponsiveTheme.ts
    accessibility.ts

  components/
    primitives/
      AppText.tsx
      AppIcon.tsx
      Surface.tsx
      Divider.tsx
      MoneyText.tsx
      ProgressBar.tsx

    buttons/
      PrimaryButton.tsx
      SecondaryButton.tsx
      IconButton.tsx
      SegmentedControl.tsx

    cards/
      RoyalBalanceCard.tsx
      AccountCard.tsx
      TransactionRow.tsx
      BudgetCard.tsx
      GoalCard.tsx
      DebtCard.tsx
      RateCard.tsx

    forms/
      Field.tsx
      MoneyInput.tsx
      SelectField.tsx
      DateField.tsx
      SearchField.tsx

    overlays/
      AppModal.tsx
      AppBottomSheet.tsx
      ConfirmDialog.tsx
      UndoSnackbar.tsx

    navigation/
      ResponsiveNavigation.tsx
      BottomTabBar.tsx
      TabletNavigationRail.tsx
      TabletDetailPane.tsx
```

الهدف ليس إعادة كتابة المشروع مرة واحدة، بل نقل عناصر `ui.tsx` تدريجياً إلى Primitives صغيرة. وجود `TabBar.tsx` و`TxForm.tsx` و`KeyboardAwareModal.tsx` الحالي يجعل هذه الهجرة قابلة للتنفيذ دون كسر كل الشاشات دفعة واحدة [2].

---

# 15. خطة التطبيق

## المرحلة الأولى: الأساس، 3 إلى 4 أيام

| المهمة | الملفات | الناتج |
|---|---|---|
| إضافة Design Tokens | `src/theme/design-tokens.ts` | مصدر تصميم موحد |
| إنشاء AppText وMoneyText | `components/primitives` | نص وأموال متسقة |
| إنشاء Surface وButton | `components/primitives`, `buttons` | أساس البطاقات والإجراءات |
| إزالة الألوان المباشرة | الملفات الأكثر استخداماً | اتساق بصري |

## المرحلة الثانية: التنقل والبطاقات، 4 إلى 6 أيام

| المهمة | الناتج |
|---|---|
| إعادة تصميم `TabBar.tsx` | Bottom Tab فاخر |
| إضافة Responsive Navigation | Bottom Bar أو Rail حسب العرض |
| إنشاء RoyalBalanceCard | مركز رئيسية جديد |
| إنشاء بطاقات الحساب والحركة | نظام قوائم موحد |
| إعادة تصميم الموازنات والأهداف والديون | لغة بصرية واحدة |

## المرحلة الثالثة: النماذج والنوافذ، 4 إلى 5 أيام

| المهمة | الناتج |
|---|---|
| ترقية KeyboardAwareModal | Bottom Sheet هاتف وDialog تابلت |
| تبسيط TxForm | إدخال سريع وحقول متقدمة مطوية |
| توحيد الحقول | Focus وError وRTL صحيح |
| إضافة App Shortcuts | مصروف ودخل وتحويل |

## المرحلة الرابعة: التابلت والوصول، 4 إلى 6 أيام

| المهمة | الناتج |
|---|---|
| Navigation Rail | تجربة تابلت حقيقية |
| Master-Detail | الحركات والديون والحسابات |
| اختبار الخط 200% | وصول أفضل |
| اختبار TalkBack | تسميات وترتيب تنقل صحيح |
| اختبار Redmi Pad 2 | Portrait وLandscape وSplit Screen |

---

# 16. بوابة قبول التصميم

لا يعتبر النظام منفذاً بالكامل قبل اجتياز الآتي:

- [ ] لا يوجد لون مباشر داخل الشاشات الرئيسية خارج Theme Tokens.
- [ ] الذهب لا يهيمن على مساحة أي شاشة.
- [ ] كل نص أساسي يحقق WCAG AA.
- [ ] كل هدف لمس 48dp على الأقل.
- [ ] الشاشات الخمس تحتفظ بوظيفتها وموقعها.
- [ ] Bottom Tab يحتوي التبويبات الخمسة دون اقتطاع.
- [ ] Navigation Rail يظهر على عرض 600dp فأكثر.
- [ ] Rail يمين العربية ويسار الإنجليزية.
- [ ] النوافذ لا تغطيها لوحة المفاتيح.
- [ ] تكبير الخط إلى 200% لا يخفي إجراءات الحفظ.
- [ ] القيم المخفية لا تُقرأ عبر TalkBack.
- [ ] الحركات تميز الدخل والمصروف بالرمز والنص واللون.
- [ ] Shortcut المصروف والدخل يستأنف بعد PIN أو البصمة.
- [ ] إضافة حركة متكررة تتم خلال أربع تفاعلات.
- [ ] الوضع الأفقي لا يمدد البطاقات إلى عرض غير مقروء.
- [ ] يوجد جدول أو ملخص نصي بديل لكل رسم بياني.
- [ ] اختُبرت الواجهة عند 360dp و600dp و840dp و1200dp.
- [ ] اختُبرت على جهاز Xiaomi فعلي، لا Emulator فقط.

---

# 17. القرار التصميمي النهائي

أفضل تطوير للتطبيق ليس إضافة مؤثرات ثلاثية الأبعاد أو تحويل كل العناصر إلى ذهب. الشكل المصرفي الفاخر يأتي من:

1. طبقات زمردية محسوبة.
2. تسلسل بصري واضح.
3. أرقام مالية ممتازة القراءة.
4. إجراءات قليلة ومباشرة.
5. استجابة حقيقية للهاتف والتابلت.
6. تعامل صحيح مع RTL.
7. حالات أمان وخصوصية واضحة.
8. نظام مكوّنات يمنع اختلاف كل شاشة عن الأخرى.

ينبغي تنفيذ **Design Tokens وMoneyText وSurface والتنقل المتجاوب أولاً**، ثم بطاقة الرصيد وبطاقات القوائم، وبعدها النوافذ والتابلت. هذا الترتيب يعطي تحسناً مرئياً سريعاً دون إعادة كتابة وظائف الحسابات أو التخزين.

## المصادر

[1] مستودع Mahfazati، `package.json`:  
https://raw.githubusercontent.com/qusaykhadour/mahfazati/main/package.json

[2] مكونات المشروع الحالية:  
https://github.com/qusaykhadour/mahfazati/tree/main/src/components

[3] خصائص التطبيق والتحديد المتعدد ودعم الأجهزة اللوحية:  
https://github.com/qusaykhadour/mahfazati

[4] إعداد Expo وScheme ودعم التابلت:  
https://raw.githubusercontent.com/qusaykhadour/mahfazati/main/app.json

# الخطوات التالية

1. أضف `src/theme/design-tokens.ts` كما هو.
2. أنشئ `AppText.tsx` و`MoneyText.tsx` و`Surface.tsx`.
3. انقل `TabBar.tsx` إلى نظام Bottom Bar وNavigation Rail متجاوب.
4. أعد بناء بطاقة الرصيد الرئيسية باستخدام `expo-linear-gradient`.
5. طبّق `AccountCard` و`TransactionRow` قبل بقية البطاقات.
6. حوّل `KeyboardAwareModal` إلى Bottom Sheet هاتف وDialog تابلت.
7. أضف Config Plugin لاختصارات Android.
8. اختبر العرض عند 360 و600 و840 و1200dp، ثم على Redmi Pad 2 فعلي.