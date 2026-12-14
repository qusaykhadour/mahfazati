import React from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useDir } from './rtl';
import { AppKeyboardContainer } from './AppKeyboardContainer';
import { useI18n } from '../lib/i18n';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../lib/store';
import { themeOf, type Theme } from '../lib/theme';
import { screenBottomPadding } from '../lib/keyboard-insets';
import { notifyFieldFocus } from '../lib/keyboard-focus';
import {
  AA,
  OPAQUE_BLACK,
  TEXT_MAX_SCALE,
  MONEY_MAX_SCALE,
  accessibleFontSize,
  borderWidth,
  breakpoints,
  colors,
  components,
  contrastRatio,
  contrastRules,
  contrastRulesLight,
  contrastSurfaces,
  contrastSurfacesLight,
  contrastViolations,
  getContentMaxWidth,
  getLayoutClass,
  getLayoutTokens,
  getRailWidth,
  getTypeScale,
  gradients,
  iconSize,
  isMasterDetailWidth,
  isTabletWidth,
  layout,
  layoutForLocale,
  lightColors,
  meetsAA,
  motion,
  opacity,
  palette,
  radius,
  shadows,
  spacing,
  surfaceSchemes,
  touch,
  typography,
  zIndex,
} from '../theme/design-tokens';

/**
 * نوع عقد التخطيط الاتجاهي — معرّف في design-tokens وأُعيد تصديره هنا
 * حتى يستورد الوكيل/الشاشة كل ما تحتاجه من ui.tsx وحده.
 */
import type { AppLayout } from '../theme/design-tokens';
export type { AppLayout };

// جسر التوافق: الشاشات تستطيع تبنّي الرموز تدريجياً دون تغيير أي استيراد
// قائم — تُستورد من ui.tsx كما هي، وبدون إعادة تسمية أو حذف أي صدْرة قديمة.
// ملاحظة: `tokens` هو الاسم المختصر لـ`colors` (الداكن) — نفس القيم تماماً.
// من يحتاج الفاتح يستعمل `lightColors` هنا أو `useTheme()` (يحترم اختيار المستخدم).
export {
  AA,
  OPAQUE_BLACK,
  TEXT_MAX_SCALE,
  MONEY_MAX_SCALE,
  accessibleFontSize,
  borderWidth,
  breakpoints,
  colors as tokens,
  components,
  contrastRatio,
  contrastRules,
  contrastRulesLight,
  contrastSurfaces,
  contrastSurfacesLight,
  contrastViolations,
  getContentMaxWidth,
  getLayoutClass,
  getLayoutTokens,
  getRailWidth,
  getTypeScale,
  gradients,
  iconSize,
  isMasterDetailWidth,
  isTabletWidth,
  layout,
  layoutForLocale,
  lightColors,
  meetsAA,
  motion,
  opacity,
  palette,
  radius,
  shadows,
  spacing,
  surfaceSchemes,
  touch,
  typography,
  zIndex,
};

/**
 * ثيم الشاشة الحالية.
 * الشكل `Theme` نفسه الذي تعتمد عليه كل الشاشات، لكن مصدره الآن
 * رموز Royal Emerald عبر `themeOf()` — فلا يمكن أن يتسرّب ثيم قديم
 * (رمادي/أسود) من أي مسار، حتى في الجلسات القديمة.
 */
export function useTheme(): Theme {
  const stored = useStore().theme;
  return themeOf(stored?.name === 'light' ? 'light' : 'dark');
}

/**
 * عقد التخطيط الاتجاهي الموحّد — المصدر الوحيد: `layoutForLocale()` في
 * `src/theme/design-tokens.ts`، والمدخل الوحيد: `useI18n().locale`.
 *
 * لا `I18nManager` ولا لغة جهاز ولا `forceRTL`: لغة التطبيق وحدها.
 * الكائنان `rowStyle`/`textStyle` جاهزان (كانا كذلك في الذاكرة) ومرجعهما
 * ثابت ما دامت اللغة لم تتغيّر — فاستخدامهما في dependencies آمن.
 *
 * `rowStyle.direction` مثبّت على 'ltr' بقصد: الجذر **LTR دائماً** (لا يُمرَّر
 * `'rtl'` كـ`direction` لأي حاوية)، والترتيب العربي يأتي من `flexDirection`
 * وحده. لو ورث الصفّ `rtl` لانقلب `row-reverse` مرّتين فرجع لليسار.
 */
export function useAppLayout(): AppLayout {
  const { locale } = useI18n();
  return React.useMemo(() => layoutForLocale(locale), [locale]);
}

/**
 * حاوية صفّية تفرض الاتجاه من اللغة تلقائياً.
 * بديل `View` + `flexDirection` يدوي في كل شاشة — ومن هنا لا ينقلب صفّ مرّتين.
 */
export function Row({
  children,
  style,
  gap,
  align = 'center',
  justify,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  gap?: number;
  align?: ViewStyle['alignItems'];
  justify?: ViewStyle['justifyContent'];
}) {
  const layout = useAppLayout();
  return (
    <View style={[layout.rowStyle, { alignItems: align, justifyContent: justify, gap }, style]}>
      {children}
    </View>
  );
}

export function Screen({
  children,
  scroll = true,
  padded = true,
  style,
  keyboardAvoiding = false,
  footer,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
  /**
   * v3.8.1: النماذج (الحساب/الحركة) تمرّر true حتى يبقى زر الحفظ مرئياً وقابلاً
   * للضغط عند فتح الكيبورد — خصوصاً على التابلت الأفقي 1280x800 مع شريط الإيماءات.
   * `behavior="padding"` على أندرويد (mode = resize في app.json) وiOS كما هو متعارف.
   */
  keyboardAvoiding?: boolean;
  /**
   * 🔒 v3.9.3 — شريط إجراءات ثابت أسفل الشاشة، خارج منطقة التمرير.
   *
   * العطل الميداني (لقطات 104–110 و186–198): زر «حفظ الحركة» في نموذج التحويل كان
   * يقع تحت حدّ الشاشة، فيحتاج تمريراً لا ينجح دائماً — والتحويل بلا زر حفظ يعني
   * أن المسار كله مستحيل. الشريط الثابت يجعله قابلاً للوصول دائماً على كل المقاسات،
   * ويبقى مرئياً فوق لوحة المفاتيح لأن `app.json` يستعمل `softwareKeyboardLayoutMode:
   * "resize"` فتنكمش النافذة ويبقى الشريط آخر عنصر مرن فيها.
   */
  footer?: React.ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // سقف المحتوى على التابلت: 0 على الهاتف تعني «بلا سقف» فلا يتغيّر شيء هناك
  const { width } = useWindowDimensions();
  const cap = getContentMaxWidth(width);
  const capped = cap > 0;
  // إطاران: داخل ScrollView يقتصر على العرض، وخارجه يأخذ flex:1 أيضاً
  // حتى لا ينهار أي محتوى يعتمد على flex:1 (شاشات splash/settings بلا تمرير).
  const contentFrame: ViewStyle | null = capped
    ? { width: '100%', maxWidth: cap, alignSelf: 'center' }
    : null;
  const fixedFrame: ViewStyle | null = capped
    ? { width: '100%', maxWidth: cap, alignSelf: 'center', flex: 1 }
    : null;
  const frame = scroll ? contentFrame : fixedFrame;
  const inner = padded ? (
    <View style={[{ padding: 18, gap: 14 }, frame, style]}>{children}</View>
  ) : frame ? (
    <View style={frame}>{children}</View>
  ) : (
    <>{children}</>
  );

  // 📏 v3.9.2: الهامش السفلي = ارتفاع شريط التبويبات + المنطقة الآمنة + 40dp.
  // كان `max(130, insets.bottom + 24)` فيغطي الشريط آخر عنصر في الشاشات الطويلة
  // (خيار «تصدير الحركات CSV» وتذييل الإصدار في الإعدادات). الحساب الآن في
  // `screenBottomPadding` (نقي ومُختبَر)، وكل شاشة تمرّ من `Screen` ترثه.
  const bottomPad = screenBottomPadding(insets.bottom);

  const body = (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
      <View style={{ flex: 1 }}>
        {scroll ? (
          /*
           * v3.9.1: كل شاشات `Screen` القابلة للتمرير تستعمل الغلاف الموحّد
           * `AppKeyboardContainer` (KeyboardAvoidingView + ScrollView + المنطقة الآمنة
           * + تمرير الحقل المركَّز). لذلك لا يوجد بعدها أي `ScrollView` عارٍ في الشاشات.
           */
          <AppKeyboardContainer minBottomPadding={footer ? 8 : bottomPad} extraBottom={0}>
            {inner}
          </AppKeyboardContainer>
        ) : (
          <View style={{ flex: 1 }}>{inner}</View>
        )}
      </View>
      {/*
       * 🔒 v3.9.3 — الشريط الثابت: لا يمرّ مع المحتوى، فلا يمكن أن يخرج عن الشاشة،
       * ولا يغطي شريط الإيماءات (يحترم `insets.bottom`).
       */}
      {footer ? (
        <View
          style={{
            paddingHorizontal: 18,
            paddingTop: 8,
            paddingBottom: Math.max(insets.bottom, 12),
            borderTopWidth: 1,
            borderTopColor: theme.border,
            backgroundColor: theme.bg,
            gap: 8,
          }}
        >
          {footer}
        </View>
      ) : null}
    </View>
  );

  // `keyboardAvoiding` صار بلا عمل: الحاوية تتولّى الأمر لكل شاشات التمرير بنفسها،
  // وإضافة `KeyboardAvoidingView` ثانية كانت ستقصّ المحتوى مرتين. التوقيع يبقى كما
  // هو كي لا تنكسر النداءات القائمة (`TxForm`, `account-form`, ...).
  void keyboardAvoiding;
  return body;
}

/**
 * ظلّ البطاقة — أقرب ما يكون للواقع في كل وضع:
 * - الفاتح (Royal Ivory): ظلّ خفيف موحّد `elevation: 2` + إطار 1px، لأن
 *   البطاقة البيضاء على عاجي #F2F5F3 تحتاج حدّاً وظلاً معاً لتفصل.
 * - الداكن: كما كان (بلا elevation، offset أعمق وradius أقل).
 * `theme.cardElevation` يسمح للثيم بتجاوز الرقم بلا تعديل المكوّن.
 */
export function cardShadow(theme: Theme): ViewStyle {
  return theme.name === 'light'
    ? {
        shadowColor: theme.shadow,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 1,
        shadowRadius: 8,
        elevation: theme.cardElevation ?? 2,
      }
    : {
        shadowColor: theme.shadow,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 1,
        shadowRadius: 14,
        elevation: theme.cardElevation ?? 0,
      };
}

export function SettingsButton({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      style={{
        width: touch.min,
        height: touch.min,
        borderRadius: radius.pill,
        backgroundColor: theme.card,
        borderWidth: borderWidth.default,
        borderColor: theme.border,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontSize: 17 }}>⚙️</Text>
    </Pressable>
  );
}

/**
 * ترويسة الشاشة: العنوان على جهة اللغة (يمين في العربية) وأيقونة الترس على الجهة
 * المقابلة. الترس موجود افتراضياً في كل شاشة لأن تبويب «الإعدادات» أُزيل من
 * الشريط السفلي — بدونه لا تصل شاشات الحسابات/الديون/المدخرات/التقارير للإعدادات.
 *
 * لماذا `flexDirection` من اللغة وليس `row` معتمداً على الجذر:
 * منصّة أندرويد لا تعكس `row` عندما `I18nManager.isRTL === false`. لذلك الصف هنا
 * يُبنى من لغة التطبيق: `row-reverse` في العربية فيصبح العنوان أقصى اليمين
 * والترس أقصى اليسار.
 *
 * ولا يُوضع الاتجاه `rtl` على هذه الحاوية ولا على أي حاوية: اتجاه الحاوية ثابت `'ltr'`
 * (من `rowStyle`) لأن تمرير `'rtl'` يجعل Yoga يعكس الصف ثم يعكسه `row-reverse`
 * مرة ثانية ⇒ انعكاس مزدوج. النتيجة المرئية واحدة على أندرويد وiOS والويب.
 */
export function Header({
  title,
  subtitle,
  right,
  showSettings = true,
  onSettings,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  showSettings?: boolean;
  onSettings?: () => void;
}) {
  const theme = useTheme();
  const layout = useAppLayout();
  const { textAlign: align, writingDirection } = layout;
  const router = useRouter();
  return (
    <View
      style={[
        styles.headerRow,
        layout.rowStyle,
        {
          justifyContent: 'space-between',
          marginBottom: 2,
        },
      ]}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text
          style={{
            color: theme.text,
            fontSize: 26,
            fontWeight: '900',
            textAlign: align,
            writingDirection,
          }}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            style={{
              color: theme.muted,
              fontSize: 12.5,
              textAlign: align,
              writingDirection,
            }}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {showSettings ? (
        <SettingsButton onPress={onSettings ?? (() => router.push('/settings'))} />
      ) : null}
    </View>
  );
}

export function BackBar({ title, onBack }: { title: string; onBack: () => void }) {
  const theme = useTheme();
  const layout = useAppLayout();
  const { textAlign: align, writingDirection, isRTL } = layout;
  // زرّ الرجوع أول العناصر في الشجرة: مع row-reverse يصبح أقصى اليمين في العربية
  // (جهة العودة في RTL) وأقصى اليسار في الإنجليزية — بلا أي شرط على المنصّة،
  // وبلا أي اتجاه `rtl` على الحاوية حتى لا ينعكس الصف مرّتين.
  return (
    <View
      style={[
        styles.headerRow,
        layout.rowStyle,
        {
          justifyContent: 'space-between',
          marginBottom: 6,
        },
      ]}
    >
      <Pressable
        onPress={onBack}
        hitSlop={12}
        style={{
          width: touch.min,
          height: touch.min,
          borderRadius: radius.pill,
          backgroundColor: theme.card,
          borderWidth: borderWidth.default,
          borderColor: theme.border,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* سهم رجوع زخرفي: يُقلَب بصرياً حسب اللغة، ولا يُقرأ كنصّ فقرة */}
        <Text
          style={{
            color: theme.text,
            fontSize: 18,
            fontWeight: '800',
            textAlign: 'center',
            transform: [{ scaleX: isRTL ? 1 : -1 }],
          }}
        >
          ›
        </Text>
      </Pressable>
      <Text
        style={{
          color: theme.text,
          fontSize: 20,
          fontWeight: '900',
          textAlign: align,
          writingDirection,
          flex: 1,
        }}
      >
        {title}
      </Text>
    </View>
  );
}

/**
 * بطاقة المحتوى — حاوية عمودية لا تفرض صفّاً.
 * في الوضع الفاتح: خلفية #FFFFFF من الثيم + إطار 1px (`cardBorder` = #C8D5CE)
 * + ظلّ خفيف elevation 2 (انظر `cardShadow`). في الداكن: كما كان بلا تغيير.
 */
export function Card({
  children,
  style,
  tone,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: 'default' | 'primary';
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        cardShadow(theme),
        {
          backgroundColor: tone === 'primary' ? theme.primary : theme.card,
          borderColor: tone === 'primary' ? theme.primary : (theme.cardBorder ?? theme.border),
          borderWidth: components.card.borderWidth,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  const theme = useTheme();
  const layout = useAppLayout();
  const { textAlign: alignText, writingDirection } = layout;
  return (
    <View
      style={[
        styles.headerRow,
        layout.rowStyle,
        {
          justifyContent: 'space-between',
          marginTop: 8,
          marginBottom: -2,
        },
      ]}
    >
      <Text
        style={{
          color: theme.text,
          fontWeight: '900',
          fontSize: 16.5,
          textAlign: alignText,
          writingDirection,
          flex: 1,
        }}
      >
        {children}
      </Text>
      {right}
    </View>
  );
}

type BtnVariant = 'primary' | 'soft' | 'ghost' | 'danger';

export function Btn({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  style,
  small,
}: {
  label: string;
  onPress: () => void;
  variant?: BtnVariant;
  icon?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}) {
  const theme = useTheme();
  const layout = useAppLayout();
  const writingDirection = layout.writingDirection;
  /** ghost: خلفية شفافة + إطار رفيع — قبل v3.7.1 كان بلا خلفية ولا إطار (غير مرئي) */
  const ghost = variant === 'ghost';
  // soft زرٌّ ثانوي بخلفية رملية/زمردية خفيفة (`cardAlt`) بدل خلفية البطاقة نفسها:
  // في الوضع الفاتح كان أبيض على أبيض فيبدو غير مرئي، وفي الداكن كان باهتاً على البطاقة.
  const bg =
    variant === 'primary'
      ? theme.primary
      : variant === 'soft'
        ? theme.cardAlt
        : variant === 'danger'
          ? theme.expenseSoft
          : 'transparent';
  const fg =
    variant === 'primary'
      ? theme.onPrimary
      : variant === 'danger'
        ? theme.expense
        : theme.text;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled === true }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.btn,
        // ترتيب الأيقونة/النص يتبع اللغة: في العربية الأيقونة يمين النص
        layout.rowStyle,
        small && {
          paddingVertical: 10,
          paddingHorizontal: 14,
          borderRadius: radius.input,
          minHeight: touch.min,
        },
        variant === 'primary' && cardShadow(theme),
        {
          backgroundColor: bg,
          // soft وghost يحتاجان إطاراً مرئياً — ghost بلا خلفية ولا إطار = زرّ خفيّ
          borderColor: variant === 'soft' || ghost ? theme.border : bg,
          opacity: disabled ? 0.45 : pressed ? 0.78 : 1,
        },
        style,
      ]}
    >
      {icon ? (
        <Text style={{ color: fg, fontSize: small ? 14 : 15, textAlign: 'center' }}>{icon}</Text>
      ) : null}
      <Text
        style={{
          color: fg,
          fontWeight: '800',
          fontSize: small ? 13 : 15,
          textAlign: 'center',
          writingDirection,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * حقل إدخال موحّد (يُصدَّر أيضاً باسم `Input`).
 * - `textAlign` و`writingDirection` من `useAppLayout()` — لا من المنصّة.
 * - الفاتح: خلفية بيضاء `theme.card` وإطار `theme.cardBorder` (#C8D5CE) فوق
 *   خلفية الصفحة العاجية، فيظهر الحقل كحقل بنكي واضح لا كمساحة رمادية.
 * - الداكن: كما كان (`theme.cardAlt` + `theme.border`).
 */
export function Field({
  label,
  style,
  inputStyle,
  onFocus,
  ...props
}: TextInputProps & { label?: string; style?: StyleProp<ViewStyle>; inputStyle?: StyleProp<TextStyle> }) {
  const theme = useTheme();
  const { textAlign: alignText, writingDirection } = useAppLayout();
  const light = theme.name === 'light';
  /**
   * 📍 v3.9.2: كل حقل يُعلن التركيز لغلاف لوحة المفاتيح (`AppKeyboardContainer`)
   * كي يُمرَّر إلى الرؤية حتى لو كانت اللوحة مفتوحة أصلاً — فلا يبقى زر الحفظ أو
   * «متابعة» تحت اللوحة بعد الانتقال بين الحقول. لا يمسّ `onFocus` القادم من المستدعي.
   */
  const handleFocus = React.useCallback(
    (event: Parameters<NonNullable<TextInputProps['onFocus']>>[0]) => {
      notifyFieldFocus();
      onFocus?.(event);
    },
    [onFocus]
  );
  return (
    <View style={[{ gap: 6 }, style]}>
      {label ? (
        <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText, writingDirection }}>
          {label}
        </Text>
      ) : null}
      <TextInput
        placeholderTextColor={theme.muted}
        {...props}
        onFocus={handleFocus}
        style={[
          {
            backgroundColor: light ? theme.card : theme.cardAlt,
            borderColor: theme.cardBorder ?? theme.border,
            color: theme.text,
            borderWidth: borderWidth.default,
            borderRadius: radius.input,
            paddingHorizontal: 14,
            paddingVertical: spacing[3],
            minHeight: components.input.minimumHeight,
            fontSize: 15.5,
            textAlign: alignText,
            writingDirection,
          },
          inputStyle,
        ]}
      />
    </View>
  );
}

export interface Option<T extends string> {
  value: T;
  label: string;
  emoji?: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const theme = useTheme();
  const layout = useAppLayout();
  const writingDirection = layout.writingDirection;
  return (
    <View
      style={[
        // ترتيب الخيارات يتبع اللغة: أول خيار على اليمين في العربية.
        // `rowStyle` يحمل `direction: 'ltr'` + `flexDirection` من اللغة،
        // فلا يُمرَّر الاتجاه `rtl` كـ`direction` (سبب الانعكاس المزدوج) أبداً.
        layout.rowStyle,
        {
          backgroundColor: theme.cardAlt,
          borderRadius: 15,
          padding: 4,
          gap: 4,
        },
      ]}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            style={[
              {
                flex: 1,
                paddingVertical: 9,
                // v3.8.1: هدف لمس 48dp (معيار Google Play Accessibility) — كان
                // الضغط العمودي وحده يعطي ~37dp على الخط القياسي
                minHeight: 48,
                borderRadius: 11,
                backgroundColor: active ? theme.card : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
              },
              active && cardShadow(theme),
            ]}
          >
            <Text
              style={{
                color: active ? theme.text : theme.muted,
                fontWeight: active ? '800' : '600',
                fontSize: 13.5,
                textAlign: 'center',
                writingDirection,
              }}
            >
              {option.emoji ? `${option.emoji} ` : ''}
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({
  label,
  active,
  onPress,
  color,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
  color?: string;
}) {
  const theme = useTheme();
  const { writingDirection } = useDir();
  const accent = color ?? theme.primary;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active === true }}
      accessibilityLabel={label}
      style={{
        paddingVertical: 9,
        paddingHorizontal: 13,
        // v3.8.1: هدف لمس 48dp (معيار Google Play Accessibility) — كان 40dp
        minHeight: 48,
        justifyContent: 'center',
        borderRadius: radius.pill,
        borderWidth: borderWidth.default,
        borderColor: active ? accent : theme.border,
        backgroundColor: active ? accent + '1F' : theme.card,
      }}
    >
      <Text
        style={{
          color: active ? accent : theme.muted,
          fontWeight: '700',
          fontSize: 12.5,
          textAlign: 'center',
          writingDirection,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Empty({ emoji, text, hint }: { emoji: string; text: string; hint?: string }) {
  const theme = useTheme();
  const { writingDirection } = useDir();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 26, gap: 7 }}>
      <View
        style={{
          width: 58,
          height: 58,
          borderRadius: 20,
          backgroundColor: theme.cardAlt,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 2,
        }}
      >
        <Text style={{ fontSize: 26 }}>{emoji}</Text>
      </View>
      <Text
        style={{ color: theme.text, fontWeight: '800', textAlign: 'center', fontSize: 15, writingDirection }}
      >
        {text}
      </Text>
      {hint ? (
        <Text
          style={{
            color: theme.muted,
            fontSize: 12.5,
            textAlign: 'center',
            lineHeight: 19,
            writingDirection,
          }}
        >
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function ProgressBar({ value, color }: { value: number; color?: string }) {
  const theme = useTheme();
  const { rowStyle } = useAppLayout();
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <View
      style={[
        {
          height: components.progress.trackHeight,
          borderRadius: radius.pill,
          backgroundColor: theme.cardAlt,
          overflow: 'hidden',
        },
        // الشريط يمتلئ من جهة اللغة: يمين في العربية — عبر `flexDirection` وحده
        // (`direction: 'ltr'` مثبّت في `rowStyle`، ولا 'rtl' على أي حاوية)
        rowStyle,
      ]}
    >
      <View
        style={{
          width: `${clamped * 100}%`,
          backgroundColor: color ?? theme.primary,
          borderRadius: radius.pill,
        }}
      />
    </View>
  );
}

export function Divider() {
  const theme = useTheme();
  return <View style={{ height: 1, backgroundColor: theme.border }} />;
}

/**
 * وسم/شريحة صغيرة (يُصدَّر أيضاً باسم `Badge`).
 * `borderColor` اختياري: حين يُمرَّر يُرسم إطار 1px — استخدم `theme.badgeBorder`
 * (ذهبي في الثيمين) لوسم يحتاج تعريفاً على خلفية بلون قريب منه.
 * الارتفاع الأدنى 28dp من `components.badge` — لا هدف لمس هنا.
 */
export function Tag({
  label,
  color,
  bg,
  borderColor,
}: {
  label: string;
  color: string;
  bg: string;
  borderColor?: string;
}) {
  const { writingDirection } = useDir();
  return (
    <View
      style={{
        paddingHorizontal: components.badge.horizontalPadding,
        paddingVertical: 4,
        minHeight: components.badge.minimumHeight,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: components.badge.radius,
        backgroundColor: bg,
        ...(borderColor ? { borderWidth: borderWidth.default, borderColor } : null),
      }}
    >
      <Text style={{ color, fontSize: 10.5, fontWeight: '800', textAlign: 'center', writingDirection }}>
        {label}
      </Text>
    </View>
  );
}

// ── أسماء موحّدة (aliases بلا حذف أي اسم قديم) ────────────────
// الشاشات الجديدة تستعمل Button/Input/SectionHeader/Badge، والشاشات القديمة
// تبقى على Btn/Field/SectionTitle/Tag — نفس المكوّن، مرجع واحد.
export const Button = Btn;
export const Input = Field;
export const SectionHeader = SectionTitle;
export const Badge = Tag;

const styles = StyleSheet.create({
  headerRow: { alignItems: 'center', gap: spacing[3] },
  card: { borderRadius: radius.card, borderWidth: borderWidth.default, padding: spacing[4] },
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    // كل زر هدف لمس >= 48dp (touch.min)؛ الافتراضي 52dp (comfortable)
    minHeight: touch.comfortable,
    paddingVertical: 13,
    paddingHorizontal: components.button.horizontalPadding.md,
    borderRadius: radius.button,
    borderWidth: borderWidth.default,
  },
});
