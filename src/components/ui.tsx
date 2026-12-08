import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useDir } from './rtl';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../lib/store';
import { themeOf, type Theme } from '../lib/theme';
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
  contrastSurfaces,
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
  meetsAA,
  motion,
  opacity,
  palette,
  radius,
  shadows,
  spacing,
  touch,
  typography,
  zIndex,
} from '../theme/design-tokens';

// جسر التوافق: الشاشات تستطيع تبنّي الرموز تدريجياً دون تغيير أي استيراد
// قائم — تُستورد من ui.tsx كما هي، وبدون إعادة تسمية أو حذف أي صدْرة قديمة.
// ملاحظة: `tokens` هو الاسم المختصر لـ`colors` — نفس القيم تماماً.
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
  contrastSurfaces,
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
  meetsAA,
  motion,
  opacity,
  palette,
  radius,
  shadows,
  spacing,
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

export function Screen({
  children,
  scroll = true,
  padded = true,
  style,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const inner = padded ? <View style={[{ padding: 18, gap: 14 }, style]}>{children}</View> : children;

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={{ paddingBottom: 130 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {inner}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{inner}</View>
      )}
    </View>
  );
}

export function cardShadow(theme: Theme): ViewStyle {
  return theme.name === 'light'
    ? {
        shadowColor: theme.shadow,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 1,
        shadowRadius: 18,
        elevation: 3,
      }
    : {
        shadowColor: theme.shadow,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 1,
        shadowRadius: 14,
        elevation: 0,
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
 * لماذا `flexDirection` صريح من اللغة وليس `row` معتمداً على الجذر:
 * منصّة أندرويد لا تعكس `row` عندما `I18nManager.isRTL === false`، و`direction`
 * على الجذر لا يكفي وحده. لذلك الصف هنا يُبنى من لغة التطبيق: `row-reverse` في
 * العربية فيصبح العنوان وأيقونة العودة أقصى اليمين والترس أقصى اليسار.
 *
 * و`direction: 'ltr'` على هذا الصف وحده مقصودة: تثبيت الترتيب الفيزيائي حتى لا
 * ينقلب مرّتين إن كان الجذر يفرض `direction: 'rtl'` (Yoga) بينما الويب يتجاهله.
 * أي أن النتيجة المرئية واحدة على أندرويد وiOS والويب.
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
  const { isRTL, align, writingDirection } = useDir();
  const router = useRouter();
  return (
    <View
      style={[
        styles.headerRow,
        {
          direction: 'ltr',
          flexDirection: isRTL ? 'row-reverse' : 'row',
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
  const { isRTL, align, writingDirection } = useDir();
  // زرّ الرجوع أول العناصر في الشجرة: مع row-reverse يصبح أقصى اليمين في العربية
  // (جهة العودة في RTL) وأقصى اليسار في الإنجليزية — بلا أي شرط على المنصّة.
  return (
    <View
      style={[
        styles.headerRow,
        {
          direction: 'ltr',
          flexDirection: isRTL ? 'row-reverse' : 'row',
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
        <Text style={{ color: theme.text, fontSize: 18, fontWeight: '800', transform: [{ scaleX: isRTL ? 1 : -1 }] }}>›</Text>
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
          borderColor: tone === 'primary' ? theme.primary : theme.border,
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
  const { isRTL, align: alignText, writingDirection } = useDir();
  return (
    <View
      style={[
        styles.headerRow,
        {
          direction: 'ltr',
          flexDirection: isRTL ? 'row-reverse' : 'row',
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
  const { isRTL, writingDirection } = useDir();
  const bg =
    variant === 'primary'
      ? theme.primary
      : variant === 'soft'
        ? theme.card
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
      style={({ pressed }) => [
        styles.btn,
        // ترتيب الأيقونة/النص يتبع اللغة: في العربية الأيقونة يمين النص
        { direction: 'ltr', flexDirection: isRTL ? 'row-reverse' : 'row' },
        small && { paddingVertical: 9, paddingHorizontal: 14, borderRadius: radius.input },
        variant === 'primary' && cardShadow(theme),
        {
          backgroundColor: bg,
          borderColor: variant === 'soft' ? theme.border : bg,
          opacity: disabled ? 0.45 : pressed ? 0.78 : 1,
        },
        style,
      ]}
    >
      {icon ? <Text style={{ color: fg, fontSize: small ? 14 : 15 }}>{icon}</Text> : null}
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

export function Field({
  label,
  style,
  inputStyle,
  ...props
}: TextInputProps & { label?: string; style?: StyleProp<ViewStyle>; inputStyle?: StyleProp<TextStyle> }) {
  const theme = useTheme();
  const { align: alignText, writingDirection } = useDir();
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
        style={[
          {
            backgroundColor: theme.cardAlt,
            borderColor: theme.border,
            color: theme.text,
            borderWidth: borderWidth.default,
            borderRadius: radius.input,
            paddingHorizontal: 14,
            paddingVertical: spacing[3],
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
  const { isRTL, writingDirection } = useDir();
  return (
    <View
      style={{
        // ترتيب الخيارات يتبع اللغة: أول خيار على اليمين في العربية
        direction: 'ltr',
        flexDirection: isRTL ? 'row-reverse' : 'row',
        backgroundColor: theme.cardAlt,
        borderRadius: 15,
        padding: 4,
        gap: 4,
      }}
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
                borderRadius: 11,
                backgroundColor: active ? theme.card : 'transparent',
                alignItems: 'center',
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
      style={{
        paddingVertical: 9,
        paddingHorizontal: 13,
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
  const { isRTL } = useDir();
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <View
      style={{
        height: components.progress.trackHeight,
        borderRadius: radius.pill,
        backgroundColor: theme.cardAlt,
        overflow: 'hidden',
        // الشريط يمتلئ من جهة اللغة: يمين في العربية
        direction: 'ltr',
        flexDirection: isRTL ? 'row-reverse' : 'row',
      }}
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

export function Tag({ label, color, bg }: { label: string; color: string; bg: string }) {
  const { writingDirection } = useDir();
  return (
    <View
      style={{
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: radius.pill,
        backgroundColor: bg,
      }}
    >
      <Text style={{ color, fontSize: 10.5, fontWeight: '800', writingDirection }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: { alignItems: 'center', gap: spacing[3] },
  card: { borderRadius: radius.card, borderWidth: borderWidth.default, padding: spacing[4] },
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 13,
    paddingHorizontal: components.button.horizontalPadding.md,
    borderRadius: radius.button,
    borderWidth: borderWidth.default,
  },
});
