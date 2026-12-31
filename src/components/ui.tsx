import { BalanceCounter, MotionPress, useMotionReady, useReducedMotionSetting } from './JadeMotion';
import Animated, {
  Easing, ReduceMotion, cancelAnimation, interpolateColor, useAnimatedStyle, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import { ambientCanvas, sectionBadges, warmDebt, elevationFor, jadeHeader, jadeSurfaces, roseAction } from '../theme/design-tokens';
import { CURRENCIES } from '../lib/money';
import { useUpdates } from '../lib/update-state';
import React from 'react';
import {
  Dimensions,
  Keyboard,
  type KeyboardEvent,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useDir } from './rtl';
import { AppKeyboardContainer } from './AppKeyboardContainer';
import { AppIcon, resolveAppIconName, type AppIconName } from './AppIcon';
import { EmptyStateArt, type EmptyArtKind } from './EmptyStateArt';
import { Text, TextInput } from './AppText';
import { useI18n } from '../lib/i18n';
import { useScreenInsets } from './useScreenInsets';
import { useStore } from '../lib/store';
import { themeOf, type Theme } from '../lib/theme';
import { countTextParts, moneyDisplayParts, moneyTextParts } from '../lib/money';
import { HIDDEN_AMOUNT } from '../lib/privacy';
import type { Currency } from '../lib/types';
import { phoneTabOverlay, screenBottomPadding } from '../lib/keyboard-insets';
import { KeyboardField, KeyboardScrollView } from './KeyboardScrollView';
import {
  AA,
  tilePalette,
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

export function AmbientCanvas({ mode }: { mode: Theme['name'] }) {
  return mode === 'light' ? <LinearGradient pointerEvents="none" colors={ambientCanvas}
    start={{ x: 0.15, y: 0 }} end={{ x: 0.85, y: 1 }} style={StyleSheet.absoluteFill} /> : null;
}

/** Measure the native host, never the animated child: adjustResize may already have cleared the IME. */
export function KeyboardSlideFrame({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const ready = useMotionReady();
  const reduced = useReducedMotionSetting();
  const host = React.useRef<React.ComponentRef<typeof View>>(null);
  const bounds = React.useRef({ width: 0, height: 0, top: 0 });
  const keyboard = React.useRef<KeyboardEvent['endCoordinates'] | null>(null);
  const target = React.useRef<number | null>(null);
  const canSlide = React.useRef(false);
  const viewport = useSharedValue(-1);

  React.useLayoutEffect(() => {
    canSlide.current = ready && !reduced;
    if (!canSlide.current && target.current !== null) {
      cancelAnimation(viewport);
      viewport.value = target.current;
    }
  }, [ready, reduced, viewport]);

  const syncHeight = React.useCallback((snap = false) => {
    const { top, height } = bounds.current;
    if (height <= 0) return;
    const frame = keyboard.current;
    let overlap = 0;
    if (frame && Number.isFinite(frame.height) && frame.height > 0) {
      const keyboardTop = Number.isFinite(frame.screenY) && frame.screenY > 0
        ? frame.screenY : Dimensions.get('screen').height - frame.height;
      overlap = Math.min(frame.height, Math.max(0, top + height - keyboardTop));
    }
    const next = Math.max(0, height - overlap);
    // The will/did pair and a simultaneous native resize often describe the same destination.
    if (!snap && next === target.current) return;
    const animate = !snap && canSlide.current && target.current !== null;
    target.current = next;
    viewport.value = animate ? withTiming(next, {
      duration: motion.duration.slow,
      easing: Easing.out(Easing.cubic),
      reduceMotion: ReduceMotion.System,
    }) : next;
  }, [viewport]);

  const onLayout = React.useCallback(({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    const previous = bounds.current;
    const rotated = previous.width > 0 && previous.width !== layout.width;
    if (rotated) keyboard.current = Keyboard.metrics?.() ?? null;
    const measured = { width: layout.width, height: layout.height, top: previous.top };
    bounds.current = measured;
    syncHeight(rotated);
    host.current?.measureInWindow((_x, top) => {
      if (!host.current || bounds.current !== measured || !Number.isFinite(top) || top === measured.top) return;
      measured.top = top;
      syncHeight(rotated);
    });
  }, [syncHeight]);

  React.useLayoutEffect(() => {
    keyboard.current = Keyboard.metrics?.() ?? null;
    const show = (event: KeyboardEvent) => { keyboard.current = event.endCoordinates; syncHeight(); };
    const hide = () => { keyboard.current = null; syncHeight(); };
    const subscriptions = [
      Keyboard.addListener('keyboardWillShow', show), Keyboard.addListener('keyboardDidShow', show),
      Keyboard.addListener('keyboardWillHide', hide), Keyboard.addListener('keyboardDidHide', hide),
      Keyboard.addListener('keyboardWillChangeFrame', show),
    ];
    return () => {
      subscriptions.forEach(sub => sub.remove());
      cancelAnimation(viewport);
    };
  }, [syncHeight, viewport]);

  const slide = useAnimatedStyle<ViewStyle>(() => ({ height: viewport.value < 0 ? '100%' : viewport.value }));
  return (
    <View ref={host} collapsable={false} onLayout={onLayout} pointerEvents="box-none" style={{ flex: 1 }}>
      <Animated.View testID="keyboard-slide" pointerEvents="box-none" style={[{ flexShrink: 0 }, style, slide]}>
        {children}
      </Animated.View>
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
  form = false,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Move the form and its fixed actions together above the keyboard. */
  keyboardAvoiding?: boolean;
  /** Keep tablet forms within a readable, reachable column. */
  form?: boolean;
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
  const insets = useScreenInsets();
  // سقف المحتوى على التابلت: 0 على الهاتف تعني «بلا سقف» فلا يتغيّر شيء هناك
  const { width } = useWindowDimensions();
  const contentCap = getContentMaxWidth(width);
  const cap = form && width >= breakpoints.mediumMin ? layout.modal.formMaxWidth : contentCap > 0 ? contentCap + 2 * spacing[6] : 0;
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
      <View style={[{ paddingHorizontal: width >= breakpoints.mediumMin ? spacing[6] : spacing[5], paddingTop: form ? 12 : 0, gap: form ? 14 : 18 }, frame, style]}>{children}</View>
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
  const slideForm = form || keyboardAvoiding;

  const body = (
    <>
      <View style={{ flex: 1 }}>
        {scroll && slideForm ? (
          // The outer frame owns avoidance. Keep field tracking without a second viewport.
          <KeyboardScrollView style={{ flex: 1 }} automaticallyAdjustKeyboardInsets={false}
            contentContainerStyle={{ flexGrow: 1, paddingBottom: footer ? spacing[2] : bottomPad }}>
            {inner}
          </KeyboardScrollView>
        ) : scroll ? (
          <AppKeyboardContainer minBottomPadding={footer ? 8 : bottomPad} extraBottom={0}
              bottomOverlay={!form && !footer && width < breakpoints.mediumMin ? phoneTabOverlay(insets.bottom) : 0}>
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
            flexShrink: 0,
            paddingHorizontal: 18,
            paddingTop: 8,
            paddingBottom: Math.max(insets.bottom, 12),
            borderTopWidth: 1,
            borderTopColor: theme.border,
            backgroundColor: theme.bg,
            gap: 8,
          }}
        >
          <View style={[{ gap: 8 }, contentFrame]}>{footer}</View>
        </View>
      ) : null}
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg, paddingTop: insets.top }}>
      <AmbientCanvas mode={theme.name} />
      {slideForm ? <KeyboardSlideFrame>{body}</KeyboardSlideFrame> : body}
    </View>
  );
}

/**
 * ظلّ البطاقة — أقرب ما يكون للواقع في كل وضع:
 * - الفاتح (Royal Ivory): ظلّ خفيف موحّد `elevation: 2` + إطار 1px، لأن
 *   البطاقة البيضاء على عاجي #F2F5F3 تحتاج حدّاً وظلاً معاً لتفصل.
 * - الداكن: كما كان (بلا elevation، offset أعمق وradius أقل).
 * `theme.cardElevation` يسمح للثيم بتجاوز الرقم بلا تعديل المكوّن.
 */
export function cardShadow(theme: Theme): ViewStyle {
  return elevationFor(theme.name);
}

export function UpdateDot() {
  const { version } = useUpdates();
  const theme = useTheme();
  return version ? <View pointerEvents="none" style={{ position: 'absolute', right: 7, top: 6,
    width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: theme.bg,
    backgroundColor: theme.primary }} /> : null;
}

export function SettingsButton({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  const { t } = useI18n();
  const { version } = useUpdates();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={t(version ? 'update.settingsBadge' : 'settings.title')}
      style={jadeHeader}
    >
      <AppIcon name="settings" size={20} color={theme.text} />
      <UpdateDot />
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
  const { width } = useWindowDimensions();
  return (
    <View
      style={[
        styles.headerRow,
        layout.rowStyle,
        {
          justifyContent: 'space-between',
          minHeight: 65, gap: 10,
        },
      ]}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Text
          style={{
            color: theme.text,
            fontSize: width >= breakpoints.mediumMin ? 30 : layout.isRTL ? 26 : 23,
            fontWeight: '700',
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
      {showSettings && width < breakpoints.mediumMin ? (
        <SettingsButton onPress={onSettings ?? (() => router.push('/settings'))} />
      ) : null}
    </View>
  );
}

export function BackBar({ title, onBack }: { title: string; onBack: () => void }) {
  const theme = useTheme();
  const { t } = useI18n();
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
        accessibilityRole="button"
        accessibilityLabel={t('common.back')}
        hitSlop={12}
        style={jadeHeader}
      >
        <AppIcon name={isRTL ? 'chevron-right' : 'chevron-left'} color={theme.text} />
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
export function IconTile({ name, tone = 0, section }: { name: AppIconName; tone?: number; section?: string }) {
  const theme = useTheme();
  const palette = tilePalette[theme.name === 'light' ? 'light' : 'dark'];
  const index = !section ? tone % 5 : ['coins', 'refresh-cw', 'landmark'].includes(section) ? 3
    : ['shield-check', 'lock-keyhole', 'activity', 'layers'].includes(section) ? 1
    : ['list', 'chart-pie', 'bell'].includes(section) ? 2 : 0;
  const badge = section && sectionBadges[section];
  const [ink, surface] = badge ? [badge[theme.name === 'dark' ? 1 : 0], badge[2]] : [
    [theme.primary, theme.primarySoft],
    [theme.transfer, palette.info],
    [palette.goal, palette.goalSurface],
    [palette.warn, palette.warning],
    [theme.muted, theme.cardAlt],
  ][index];
  return (
    <View style={{ width: 38, height: 38, borderRadius: radius.iconTile, backgroundColor: surface,
      alignItems: 'center', justifyContent: 'center' }}>
      <AppIcon name={name} size={21} color={ink} />
    </View>
  );
}

export function Card({
  children,
  style,
  tone,
  form = false,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: 'default' | 'primary';
  form?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: tone === 'primary' ? theme.primary : theme.card,
          borderColor: tone === 'primary' ? theme.primary : (theme.cardBorder ?? theme.border),
          borderWidth: components.card.borderWidth,
        },
        cardShadow(theme), style,
        form ? { width: '100%', maxWidth: 540, alignSelf: 'center' } : null,
      ]}
    >
      {children}
    </View>
  );
}

/**
 * 💠 v4.0.0 / Phase 4A-4 — السطح الملكي الموحّد (`Royal Ivory` / `Royal Emerald`).
 *
 * قالب واحد لكل بطاقة ملكية في التطبيق: بطاقة ملخّص المدخرات، بطاقة كل حساب
 * (نقداً/دولار/أي عملة)، وبطاقة ملخّص الديون. قبل 4A-4 كانت كل شاشة تبني
 * تدرّجها وإطارها بنفسها فتختلف الحواشي والظلال والإطار بين شاشة وأخرى.
 *
 * الهوية (من `design-tokens.ts` حصراً — لا لون يدوي هنا):
 *  - الفاتح (Deep Teal): سطح أبيض `#ffffff` + إطار `#dbe4e2` بعرض 1dp.
 *  - الداكن (Royal Sapphire): سطح `#111827` + إطار `#1f2937` بعرض 1dp.
 *  - بطاقة الرصيد الرئيسية وحدها تحمل التدرّج (`RoyalBalanceCard`).
 */
export function RoyalPanel({
  children,
  style,
  gap = 6,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  gap?: number;
}) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const gradient = jadeSurfaces[theme.name].card;
  const edge = theme.cardBorder ?? theme.border;
  return (
    <LinearGradient
      colors={gradient}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        {
          borderColor: edge,
          borderWidth: 1,
          borderRadius: radius.card,
          padding: width >= 600 ? spacing[5] : spacing[4],
          gap,
        },
        cardShadow(theme),
        style,
      ]}
    >
      {children}
    </LinearGradient>
  );
}

/**
 * ألوان النصّ فوق `RoyalPanel` — مصدر واحد يستهلكه كل من يرسم على السطح الملكي،
 * فلا يكتب أي مكوّن لوناً يدوياً على التدرّج.
 */
export function useRoyalInk(): {
  title: string;
  figure: string;
  secondary: string;
  note: string;
  /** خلفية شارة/زر داخل السطح الملكي (شفافة مركّبة، تُقرأ عليها نصوص `title`) */
  badgeBg: string;
  badgeBorder: string;
} {
  const theme = useTheme();
  /**
   * v3.9.3: البطاقات الملكية صارت أسطحاً محايدة (أبيض/`#111827`)، فحبرها من
   * الثيم: النصّ الأساسي `text`، والثانوي `muted`، والتمييز `link`.
   */
  return {
    title: theme.link ?? theme.gold,
    figure: theme.text,
    secondary: theme.link ?? theme.gold,
    note: theme.muted,
    badgeBg: theme.cardAlt,
    badgeBorder: theme.cardBorder ?? theme.border,
  };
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
          minHeight: 40, gap: 8,
        },
      ]}
    >
      <Text
        style={{
          color: theme.text,
          fontWeight: '600',
          fontSize: 18,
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

/**
 * `emerald` (v4.0.0 / Phase 4A-1): زيادة/إضافة موحّدة بلون الزمردي الملكي في
 * الوضعين — لا تعتمد `theme.primary` لأنه ذهبي في الداكن فيختلّ توحيد الهوية.
 */
type BtnVariant = 'primary' | 'soft' | 'ghost' | 'danger' | 'emerald' | 'warm';

export function Btn({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  style,
  small,
  busy,
}: {
  label: string;
  onPress: () => void;
  variant?: BtnVariant;
  icon?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
  busy?: boolean;
}) {
  const theme = useTheme();
  const layout = useAppLayout();
  const writingDirection = layout.writingDirection;
  const palette = jadeSurfaces[theme.name];
  const destructive = variant === 'danger' || icon === 'trash2' || icon === 'trash';
  const primary = !destructive && (variant === 'primary' || variant === 'emerald');
  const bg = primary ? theme.addSurface : palette.tint;
  const warm = variant === 'warm' ? warmDebt[theme.name] : undefined;
  const fg = warm ? warm.ink : primary ? (theme.onAddSurface ?? theme.onPrimary)
    : destructive ? theme.expense : palette.label;

  return (
    <MotionPress
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled === true, busy }}
      accessibilityLabel={label}
      style={[
        styles.btn,
        // ترتيب الأيقونة/النص يتبع اللغة: في العربية الأيقونة يمين النص
        layout.rowStyle,
        small && {
          paddingVertical: 10,
          paddingHorizontal: 14,
          borderRadius: radius.button,
          minHeight: touch.min,
        },
        {
          backgroundColor: bg, borderWidth: primary ? 1.5 : 1,
          borderColor: primary ? theme.addBorder : palette.edge,
          opacity: disabled ? 0.55 : 1,
        },
        style,
        primary && { minHeight: 50 },
        warm && { minHeight: 50, backgroundColor: warm.fill, borderWidth: 1.5, borderColor: warm.border },
        destructive && roseAction,
      ]}
    >
      {icon ? (
        <AppIcon name={resolveAppIconName(icon)} color={fg} size={20} />
      ) : null}
      <Text
        style={{
          color: fg,
          fontWeight: '700',
          fontSize: small ? 14 : 16,
          textAlign: 'center',
          writingDirection,
          flexShrink: 1,
        }}
      >
        {label}
      </Text>
    </MotionPress>
  );
}

export function ProtectedNotice({ label }: { label: string }) {
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  return <View style={[roseAction, rowStyle, { padding: 12, alignItems: 'center', gap: 10 }]}>
    <AppIcon name="lock-keyhole" color={theme.expense} size={19} />
    <Text style={[textStyle, { flex: 1, color: theme.expense, fontWeight: '600' }]}>{label}</Text>
  </View>;
}

export function SoftButton(props: Omit<React.ComponentProps<typeof Btn>, 'variant'>) {
  return <Btn {...props} variant="soft" />;
}


/**
 * ⊕ v4.0.0 / Phase 4A-1 — زر الإضافة الدائري الموحّد (`+`).
 *
 * كان كل شاشة ترسم زرّها بنفسها: `accounts`/`debts` بـ`theme.primary` (أسود
 * عملياً في الفاتح؟ لا: زمردي، لكن ذهبي في الداكن)، و`settings` أسود، و`savings`
 * زمردي بإطار ذهبي. النتيجة ثلاث هويات لزرّ واحد. هذا المكوّن مصدرٌ واحد:
 *  - السطح زمردي بحسب الوضع، والحد ذهبي في الفاتح وأبيض في الداكن، والأيقونة بيضاء.
 *    التباين الداكن 3.77:1، أقل من AA للنص العادي، وموثق في رموز التصميم.
 *  - هدف لمس `touch.min` = 48dp دائماً، ودور «زر» مع تسمية وصول صريحة.
 *  - الشكل دائري (`radius.pill`). النصّ `+` يبقى محرفاً بسيطاً فلا يتأثر بالاتجاه.
 */
export function AddButton({
  onPress,
  label,
  size = 40,
  glyph = '+',
  style,
}: {
  onPress: () => void;
  /** تسمية الوصول — وصف الإجراء («إضافة حساب») وليست الرمز */
  label: string;
  size?: number;
  glyph?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const layout = useAppLayout();
  return (
    <MotionPress
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        jadeHeader,
        { width: size, height: size, flexShrink: 0 },
        style,
      ]}
    >
      {glyph === '+' ? <AppIcon name="plus" color={theme.text} size={22} /> : <Text
        style={{
          color: theme.text,
          fontSize: Math.round(size * 0.42),
          lineHeight: Math.round(size * 0.52),
          fontWeight: '900',
          textAlign: 'center',
          writingDirection: layout.writingDirection,
        }}
      >
        {glyph}
      </Text>}
    </MotionPress>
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
}: TextInputProps & { keyboardGroup?: string; label?: string; style?: StyleProp<ViewStyle>; inputStyle?: StyleProp<TextStyle> }) {
  const theme = useTheme();
  const { textAlign: alignText, writingDirection } = useAppLayout();
  const light = theme.name === 'light';
  const [focused, setFocused] = React.useState(false);
  const handleFocus = React.useCallback(
    (event: Parameters<NonNullable<TextInputProps['onFocus']>>[0]) => {
      setFocused(true);
      onFocus?.(event);
    },
    [onFocus]
  );
  return (
    <KeyboardField style={[{ gap: 6, flexShrink: 0 }, style]}>
      {label ? (
        <Text style={{ color: theme.muted, fontSize: 12.5, textAlign: alignText, writingDirection }}>
          {label}
        </Text>
      ) : null}
      <TextInput
        placeholderTextColor={theme.muted}
        {...props}
        onFocus={handleFocus}
        onBlur={(event) => { setFocused(false); props.onBlur?.(event); }}
        accessibilityLabel={props.accessibilityLabel ?? label}
        style={[
          {
            backgroundColor: theme.cardAlt,
            borderColor: jadeSurfaces[theme.name].inset,
            color: theme.text,
            borderWidth: borderWidth.default,
            borderRadius: radius.input,
            paddingHorizontal: 14,
            paddingVertical: spacing[3],
            minHeight: components.input.minimumHeight,
            fontSize: 16,
            textAlign: alignText,
            writingDirection,
          },
          (props.keyboardType === 'decimal-pad' || props.keyboardType === 'numeric') &&
          { fontSize: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
        inputStyle,
          focused ? { borderColor: surfaceSchemes[light ? 'light' : 'dark'].focus } : null,
        ]}
      />
    </KeyboardField>
  );
}

export interface Option<T extends string> {
  value: T;
  label: string;
  emoji?: string;
  icon?: AppIconName;
  warm?: boolean;
  /** Option-specific availability (e.g. an unenrolled biometric method). */
  disabled?: boolean;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  disabled = false,
}: {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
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
          borderRadius: 13,
          padding: 4,
          gap: 4,
        },
      ]}
    >
      {options.map((option) => {
        const active = option.value === value;
        const warm = active && option.warm ? warmDebt[theme.name] : undefined;
        const optionDisabled = disabled || option.disabled === true;
        return (
          <Pressable
            key={option.value}
            onPress={() => { if (!optionDisabled) onChange(option.value); }}
            disabled={optionDisabled}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: active, disabled: optionDisabled }}
            style={[
              layout.rowStyle,
              {
                flex: 1,
                gap: spacing[1],
                flexWrap: 'wrap',
                paddingVertical: 9,
                // v3.8.1: هدف لمس 48dp (معيار Google Play Accessibility) — كان
                // الضغط العمودي وحده يعطي ~37dp على الخط القياسي
                minHeight: 48,
                borderRadius: 12,
                // 🔷 4A-4: التبويب النشِط زمردي ملكي موحّد (`#047857`) بنصّ أبيض —
                // لا رمادي باهت ولا ذهب ولا خلفية بطاقة.
                backgroundColor: active
                  ? (theme.activeSurface ?? theme.addSurface ?? theme.primary)
                  : theme.cardAlt,
                borderWidth: active ? 1.5 : 1,
                borderColor: active ? lightColors.addBorder : jadeSurfaces[theme.name].inset,
                alignItems: 'center',
                justifyContent: 'center',
              },
              warm && { backgroundColor: warm.fill, borderColor: warm.border },
              optionDisabled ? { opacity: 0.45 } : null,

            ]}
          >
            {option.icon || option.emoji ? <AppIcon name={option.icon ?? resolveAppIconName(option.emoji!)} color={active ? (theme.onActiveSurface ?? theme.onPrimary) : theme.muted} /> : null}
            <Text
              style={{
                color: warm ? warm.ink : active ? (theme.onActiveSurface ?? theme.onPrimary) : theme.muted,
                fontWeight: active ? '700' : '500',
                fontSize: 14,
                textAlign: 'center',
                writingDirection,
              }}
            >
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
  nowrap = false,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
  color?: string;
  /**
   * 🔷 Phase 4B-8 — يمنع كسر النصّ على سطرين داخل القرص (`مكتب / متجر`).
   * الافتراضي `false` كي لا يُقتطع اسم تصنيف طويل في بقية الشاشات.
   */
  nowrap?: boolean;
}) {
  const theme = useTheme();
  const { writingDirection } = useDir();
  const reduced = useReducedMotionSetting();
  const accent = color ?? theme.primary;
  /**
   * 🔷 4A-4: القرص النشِط واحد في كل الشاشات — زمردي `#047857` ونصّه أبيض.
   * `color` يبقى مدخلاً (لون التصنيف) لكنه لا يغيّر شكل التفعيل، كي لا يُقرأ
   * القرص النشِط بلون فاتح باهت أو لون تصنيف شاذ.
   */
  const activeBg = theme.activeSurface ?? theme.addSurface ?? accent;
  const activeFg = theme.onActiveSurface ?? theme.onPrimary;
  // v4.6.0 / M2 — انتقال التحديد بنابض `motion.spring` (لون الخلفية والحد).
  const selected = useSharedValue(active === true ? 1 : 0);
  React.useEffect(() => {
    selected.value = reduced
      ? (active ? 1 : 0)
      : withSpring(active ? 1 : 0, { ...motion.spring, reduceMotion: ReduceMotion.System });
  }, [active, reduced, selected]);
  const selectedStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(selected.value, [0, 1], [theme.cardAlt, activeBg]),
    borderColor: interpolateColor(selected.value, [0, 1], [jadeSurfaces[theme.name].inset, lightColors.addBorder]),
  }));
  return (
    <Animated.View style={[{ borderRadius: 12, borderWidth: active ? 1.5 : 1 }, selectedStyle]}>
    <MotionPress
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active === true }}
      accessibilityLabel={label}
      style={{
        paddingVertical: 9,
        // المساحة الأفقية تمنح `nowrap` متنفَّساً بدل أن يُقصّ النصّ
        paddingHorizontal: nowrap ? 14 : 13,
        // v3.8.1: هدف لمس 48dp (معيار Google Play Accessibility) — كان 40dp
        minHeight: 48,
        justifyContent: 'center',
        borderRadius: 12,
      }}
    >
      <Text
        numberOfLines={nowrap ? 1 : undefined}
        style={{
          color: active ? activeFg : theme.muted,
          fontWeight: '700',
          fontSize: 14,
          textAlign: 'center',
          writingDirection,
        }}
      >
        {label}
      </Text>
    </MotionPress>
    </Animated.View>
  );
}

export function Empty({ emoji, text, hint, art }: { emoji: string; text: string; hint?: string; art?: EmptyArtKind }) {
  const theme = useTheme();
  const { writingDirection } = useDir();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 26, paddingHorizontal: 10, gap: 7, borderRadius: radius.card, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card }}>
      {art ? (
        <EmptyStateArt kind={art} mode={theme.name} style={{ marginBottom: 2 }} />
      ) : (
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
          <AppIcon name={resolveAppIconName(emoji)} color={theme.muted} />
        </View>
      )}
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
  const hidden = useStore().db.settings.hideAmounts === true;
  if (hidden) return <View style={{ height: components.progress.trackHeight, backgroundColor: theme.cardAlt, borderRadius: radius.pill }} />;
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
 * 💱 v4.0.0 / Phase 4B-1 — مكوّن المبلغ الوحيد في الواجهة (فصلٌ بصري حقيقي).
 *
 * العطل الذي يمنعه: `Chrome` يعيد ترتيب الكتلة العربية المختلطة فيقلب `0 ل.س`
 * إلى `ل.س 0`، ولا يكفي محرف العزل `U+2066…U+2069` وحده (الدستور يمنعه).
 * الحلّ فيزيائي: **رقمٌ في `<Text>` ورمزٌ في `<Text>` آخر** داخل صفّ `View`
 * بـ`row-reverse` في العربية — فيُرسم الرقم في الجهة الأولى من القراءة ثم مسافة
 * `gap` صريحة ثم رمز العملة، بلا أي محرف غير مرئي في الشجرة.
 *
 * اتجاه الصفّ:
 *  - العربية: `row-reverse` والابن الأول هو الرقم ⇒ الرقم يميناً والرمز يساره،
 *    فيُقرأ «0 ل.س» و«+125,000 ل.س» و«$0.00» صحيحة (الرمز النقدي اللاتيني
 *    يقع فيزيائياً في الجهة نفسها التي يطلبها `$0.00`).
 *  - الإنجليزية: `row`؛ والرمز النقدي (`$`) يُقدَّم على الرقم كي يبقى `$0.00`.
 *
 * المحاذاة تُختار صراحةً بـ`align` (افتراضياً بداية سطر اللغة).
 */
export function MoneyText({
  amount,
  currency,
  hidden,
  sign,
  forceSign,
  prefix,
  color,
  align = 'start',
  numberOfLines = 1,
  fitNumber = false,
  unitSize,
  style,
  textStyle,
  animate = false,
}: {
  amount: number;
  animate?: boolean;
  currency: Currency;
  hidden?: boolean;
  sign?: boolean;
  forceSign?: '+' | '-';
  prefix?: string;
  color?: string;
  /** موضع الكتلة داخل حاويتها: بداية القراءة (افتراضي) أو المركز أو النهاية */
  align?: 'start' | 'center' | 'end';
  /** عدد الأسطر المسموح لكل من الرقم والرمز (افتراضي ١) */
  numberOfLines?: number;
  /** تصغير الرقم تلقائياً ليتّسع بدل قطعه (الأرقام الكبيرة في البطاقات) */
  fitNumber?: boolean;
  unitSize?: number;
  /** أنماط حاوية الصفّ (الحجم/الهامش) */
  style?: StyleProp<ViewStyle>;
  /** أنماط نصّي الرقم والرمز (الحجم/الوزن/اللون) */
  textStyle?: StyleProp<TextStyle>;
}) {
  const theme = useTheme();
  const { isRTL } = useAppLayout();
  const privacy = useStore().db.settings.hideAmounts === true;
  const rawParts = moneyTextParts(amount, currency, { hidden: hidden || privacy, sign, forceSign, prefix });
  // v4.6.0 / M4 — كل كتلة معزولة bidi، والرمز العربي يفصله NBSP عن الرقم.
  const parts = moneyDisplayParts(rawParts);
  const justify = align === 'center' ? 'center' : align === 'end' ? 'flex-end' : 'flex-start';
  const ink = color ?? theme.text;
  const [available, setAvailable] = React.useState(0);
  const preferred = StyleSheet.flatten(textStyle)?.fontSize ?? 14;
  // RN Web ignores adjustsFontSizeToFit. Reserve the currency label before sizing the number.
  const measure = Platform.OS === 'web' && fitNumber && !parts.hidden && rawParts.number.length > 6;
  const digitWidth = measure ? [...rawParts.number].reduce((w, c) => w + (c === ',' || c === '.' ? 0.32 : 0.69), 0) : 0;
  // القياس يعتمد على الرمز الخام كي لا تدخل محارف العزل غير المرئية في الحجز.
  const reserved = (unitSize ?? preferred) * (rawParts.symbol.length * 0.78) + 7;
  const fitted = measure && available ? Math.max(11, Math.min(preferred, Math.floor((available - reserved) / digitWidth))) : preferred;
  const stacked = measure && available > 0 && available < reserved + digitWidth * 11;

  if (parts.hidden) {
    return (
      <View style={[{ direction: 'ltr', flexDirection: isRTL ? 'row-reverse' : 'row', justifyContent: justify }, style]}>
        <Text style={[{ fontWeight: '800' }, textStyle, { color: theme.muted }]}>{HIDDEN_AMOUNT}</Text>
      </View>
    );
  }

  const digits = (
    <Text
      key="n"
      numberOfLines={numberOfLines}
      adjustsFontSizeToFit={fitNumber}
      style={[
        { flexShrink: 1, minWidth: 0 },
        {
          color: ink,
          // الرقم وحده لاتيني الاتجاه: يمنع bidi من مسّه داخل سياق عربي
          writingDirection: 'ltr',
          fontVariant: ['tabular-nums'],
        },
        textStyle,
        measure && { fontSize: fitted },
      ]}
    >
      {parts.number}
    </Text>
  );
  const numberNode = animate && !prefix && !forceSign && !sign ?
    <BalanceCounter key={'n-' + currency} amount={amount} decimals={CURRENCIES[currency].decimals}
      hidden={hidden || privacy} style={[{ color: ink }, textStyle]}>{digits}</BalanceCounter> : digits;
  const symbolNode = (
    <Text key="s" numberOfLines={numberOfLines} style={[{ color: ink }, textStyle, { flexShrink: 0 }, unitSize ? { fontSize: unitSize, lineHeight: Math.ceil(unitSize * 1.4) } : null]}>
      {parts.symbol}
    </Text>
  );
  const separatorNode = parts.separator ? (
    <Text key="sep" numberOfLines={1} style={[{ color: ink }, textStyle, { flexShrink: 0 },
      unitSize ? { fontSize: unitSize, lineHeight: Math.ceil(unitSize * 1.4) } : null]}>
      {parts.separator}
    </Text>
  ) : null;
  /** في الإنجليزية فقط يُقدَّم الرمز النقدي ($ € ¥ ₺) على الرقم */
  const children = !isRTL && parts.symbolFirst
    ? [symbolNode, numberNode]
    : separatorNode ? [numberNode, separatorNode, symbolNode] : [numberNode, symbolNode];

  return (
    <View
      key={measure ? 'measured' : 'regular'}
      onLayout={measure ? event => setAvailable(Math.floor(event.nativeEvent.layout.width)) : undefined}
      style={[
        {
          direction: 'ltr',
          flexDirection: isRTL ? 'row-reverse' : 'row',
          flexWrap: stacked ? 'wrap' : 'nowrap',
          alignItems: 'baseline',
          justifyContent: justify,
          gap: 4,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/**
 * 🔢 v4.0.0 / Phase 4B-1 — العدّاد العربي الموحّد (`0 حساب` · `13 تصنيفاً`).
 *
 * نفس مبدأ `MoneyText`: رقمٌ في `<Text>` وكلمةٌ في `<Text>` آخر داخل صفّ
 * `row-reverse` في العربية، فلا يُعاد ترتيبهما أبداً (`0حساب` أو `حساب 0`).
 * للجُمل التي يحتاج فيها العدّاد داخل نصّ واحد تبقى `countLabel()` في money.ts.
 */
export function CountText({
  count,
  unit,
  color,
  align = 'start',
  style,
  textStyle,
}: {
  count: number;
  unit: string;
  color?: string;
  align?: 'start' | 'center' | 'end';
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}) {
  const theme = useTheme();
  const { isRTL } = useAppLayout();
  const parts = countTextParts(count, unit);
  if (!parts.unit) return null;
  const justify = align === 'center' ? 'center' : align === 'end' ? 'flex-end' : 'flex-start';
  const ink = color ?? theme.text;
  return (
    <View
      style={[
        {
          direction: 'ltr',
          flexDirection: isRTL ? 'row-reverse' : 'row',
          alignItems: 'baseline',
          justifyContent: justify,
          gap: 4,
        },
        style,
      ]}
    >
      <Text style={[{ color: ink, writingDirection: 'ltr', fontVariant: ['tabular-nums'] }, textStyle]}>
        {parts.number}
      </Text>
      <Text style={[{ color: ink }, textStyle]}>{parts.unit}</Text>
    </View>
  );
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
    gap: 8,
    // كل زر هدف لمس >= 48dp (touch.min)؛ الافتراضي 52dp (comfortable)
    minHeight: 50,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: radius.button,
    borderWidth: borderWidth.default,
  },
});
