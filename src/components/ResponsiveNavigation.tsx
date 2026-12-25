import { KeyboardScrollView } from './KeyboardScrollView';
import { LockAction } from './LockAction';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Text } from './AppText';
import Animated, { Easing, ReduceMotion, cancelAnimation, interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { StyleProp, ViewStyle } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useScreenInsets } from './useScreenInsets';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { BrandLogo } from './BrandLogo';
import { AppIcon, resolveAppIconName } from './AppIcon';
import { hapticTabSwitch } from '../lib/haptics';
import { AmbientCanvas, useAppLayout } from './ui';
import { TAB_ITEMS, type TabItem } from '../lib/tabs';
import { phoneTabOverlay, screenBottomPadding } from '../lib/keyboard-insets';
import { useReducedMotionSetting } from './JadeMotion';
import {
  capsuleBaseStyle,
  useNavCapsuleStore,
  useNavCapsuleStyle,
  useNavCapsuleTransition,
  type CapsuleRect,
} from './NavCapsule';
import {
  breakpoints,
  getLayoutClass,
  getRailWidth,
  getContentMaxWidth,
  isMasterDetailWidth,
  layout,
  motion,
  radius,
  spacing,
  touch,
  type LayoutClass,
} from '../theme/design-tokens';

const AnimatedRailLabel = Animated.createAnimatedComponent(Text);

/**
 * التنقّل المتجاوب للهاتف واللوحي — `v3.6.0`، مراجَع في `v3.7.1`.
 *
 * القاعدة الواحدة:
 * - Below 600dp: bottom navigation, retaining the same content tree.
 * - 600..1199dp: an 80dp Arabic or 104dp English rail; split panes only when net space permits.
 * - From 1200dp: a 216dp rail, with the same net-space check.
 *
 * الاتجاه (RTL/LTR) — **موضع فيزيائي صريح، لا اعتماد على Yoga**:
 * الحاوية تحمل `direction: 'ltr'` ثابتة (من `rowStyle` في `useAppLayout`)، والترتيب
 * الفيزيائي يأتي من `flexDirection: 'row-reverse'` في العربية و`'row'` في
 * الإنجليزية. أول عنصر في التدفّق هو الـ Rail، فيقع **يمين الشاشة في العربية
 * ويسارها في الإنجليزية** حتى لو تغيّرت لغة الجهاز أو أوقف النظام انعكاس الواجهة.
 * حدود الـ Rail وظلّه صريحة فيزيائياً أيضاً (`borderLeft/borderRight`) لا منطقية.
 *
 * لا `I18nManager.forceRTL` مطلقاً: اللغة قرار داخلي للتطبيق، والتخطيط يتبعه.
 */

// ── الخطّاف الموحّد ───────────────────────────────────────────

export interface ResponsiveLayoutState {
  /** عرض النافذة بـ dp — يتغيّر فوراً عند دوران Redmi Pad 2 */
  width: number;
  height: number;
  layoutClass: LayoutClass;
  /** لوحي = 600dp أو أكثر (يبدأ عنده الـ Rail) */
  isTablet: boolean;
  /** هل نعرض Navigation Rail بدل الشريط السفلي؟ */
  isRail: boolean;
  /** Both minimum pane widths, gap and margins fit after subtracting the rail. */
  isMasterDetail: boolean;
  /** 0 on phones, 80/104 medium, 216 expanded. */
  railWidth: number;
  /** سقف عرض عمود المحتوى على الشاشات العريضة (0 = بلا سقف) */
  contentMaxWidth: number;
  isRTL: boolean;
}

/**
 * القراءة الوحيدة المطلوبة من أي شاشة: كل قيم التخطيط مشتقّة من عرض النافذة
 * الحقيقي (`useWindowDimensions`) لا من ثابت محسوب مرة واحدة، فيتفاعل التخطيط
 * مع الدوران وتغيير حجم النافذة فوراً. الاتجاه من `useAppLayout()` أي من لغة
 * التطبيق وحدها.
 */
export function useResponsiveLayout(): ResponsiveLayoutState {
  const { width, height } = useWindowDimensions();
  const { isRTL } = useAppLayout();
  return useMemo(() => {
    const layoutClass = getLayoutClass(width);
    const tokens = layout[layoutClass];
    const isRail = tokens.navigation === 'rail';
    return {
      width,
      height,
      layoutClass,
      isTablet: width >= breakpoints.mediumMin,
      isRail,
      isMasterDetail: isRail && isMasterDetailWidth(width, !isRTL),
      railWidth: getRailWidth(width, !isRTL),
      contentMaxWidth: getContentMaxWidth(width, !isRTL),
      isRTL,
    };
  }, [width, height, isRTL]);
}

// ── عنصر الـ Rail ────────────────────────────────────────────

/**
 * عنصر تنقّل واحد في الـ Rail: هدف لمس >= 48dp دائماً (حتى في الوضع المطوي)،
 * و`accessibilityRole="tab"` مع `accessibilityState.selected` كي يعلن TalkBack
 * التبويب الحالي. في الوضع المطوي يظهر الرمز وحده، والاسم الكامل يبقى متاحاً
 * عبر `accessibilityLabel` (بديل التلميح/tooltip على أندرويد).
 *
 * الصف صريح الاتجاه (`rowStyle`): المؤشّر الذهبي ثم الأيقونة ثم التسمية — فيكون
 * المؤشّر على حدّ البداية (يمين في العربية) في الحالتين.
 */
export function RailItem({
  item,
  active,
  expanded,
  onPress,
  onLayout,
  capsule = false,
}: {
  item: Pick<TabItem, 'icon' | 'key'>;
  active: boolean;
  expanded: boolean;
  onPress: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
  /** v4.6.0: العناصر الخمسة داخل كبسولة منزلقة واحدة؛ خلفيتها شفافة دائماً. */
  capsule?: boolean;
}) {
  const theme = useStore().theme;
  const { t } = useI18n();
  const layout = useAppLayout();
  const reduced = useReducedMotionSetting();
  const label = t(item.key);
  /**
   * 🎨 v3.9.3 — ألوان الـRail من الثيم وحده (بلا رقم سداسي هنا):
   * سطح التفعيل `activeSurface`، أيقونته `onActiveSurface`، وتسميته
   * `onActiveSurfaceLabel`، والباهت `muted`.
   */
  const activeSurface = theme.activeSurface ?? theme.addSurface ?? theme.primary;
  const activeInk = theme.onActiveSurface ?? theme.onPrimary;
  const activeLabel = theme.onActiveSurfaceLabel ?? activeInk;
  const inactiveInk = theme.muted;
  const progress = useSharedValue(active ? 1 : 0);
  React.useEffect(() => {
    progress.value = reduced
      ? (active ? 1 : 0)
      : withTiming(active ? 1 : 0, { duration: motion.duration.base, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System });
    return () => { cancelAnimation(progress); };
  }, [active, reduced, progress]);
  const labelColor = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], [inactiveInk, activeLabel]),
  }));
  const inkOpacity = useAnimatedStyle(() => ({ opacity: progress.value }));

  return (
    <Pressable
      onPress={onPress}
      onLayout={onLayout}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={({ pressed }) => ({
        ...layout.rowStyle,
        flexDirection: expanded ? layout.rowStyle.flexDirection : 'column',
        alignItems: 'center',
        justifyContent: expanded ? 'flex-start' : 'center',
        gap: expanded ? 10 : 5,
        minHeight: 56,
        minWidth: touch.min,
        paddingHorizontal: expanded ? 12 : 0,
        paddingVertical: 12,
        borderRadius: 16,
        backgroundColor: capsule
          ? 'transparent'
          : active
            ? activeSurface
            : pressed
              ? theme.cardAlt
              : 'transparent',
      })}
    >
      <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
        <AppIcon name={item.icon} color={inactiveInk} />
        <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
          style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0,
            alignItems: 'center', justifyContent: 'center' }, inkOpacity]}>
          <AppIcon name={item.icon} color={activeInk} />
        </Animated.View>
      </View>
      <AnimatedRailLabel
        maxFontSizeMultiplier={1.35}
        style={[{
          ...layout.textStyle,
          minWidth: 0,
          flexShrink: 1,
          fontWeight: active ? '700' : '500',
          fontSize: expanded ? 16 : 12,
          maxWidth: '100%',
          textAlign: expanded ? layout.textStyle.textAlign : 'center',
        }, labelColor]}
      >
        {label}
      </AnimatedRailLabel>
    </Pressable>
  );
}

// ── شريط التنقّل الجانبي ─────────────────────────────────────

/**
 * الـ Rail نفسه: عمود على **حدّ فيزيائي صريح** (يمين في العربية، يسار في
 * الإنجليزية)، سطح من الثيم، وشعار `BrandLogo` في أعلاه، وحافّة مرئية عند جهة
 * المحتوى فقط عبر خصائص فيزيائية محسوبة من `isRTL` — لا الخصائص المنطقية
 * (البداية/النهاية) حتى لا يعتمد الموضع على انعكاس Yoga.
 */
export function NavigationRail() {
  const router = useRouter();
  const pathname = usePathname();
  const lockNow = React.useContext(LockAction);
  const insets = useScreenInsets();
  const theme = useStore().theme;
  const { t, locale } = useI18n();
  const layout = useAppLayout();
  const { railWidth, layoutClass } = useResponsiveLayout();
  const expanded = layoutClass === 'expanded';
  const { isRTL } = layout;
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotionSetting();
  const [rects, setRects] = useState<Record<string, CapsuleRect>>({});
  const onItemLayout = React.useCallback((route: string, event: LayoutChangeEvent) => {
    const { x, y, width: w, height: h } = event.nativeEvent.layout;
    setRects((previous) => {
      const old = previous[route];
      if (old && old.x === x && old.y === y && old.width === w && old.height === h) return previous;
      return { ...previous, [route]: { x, y, width: w, height: h } };
    });
  }, []);
  const activeRoute = TAB_ITEMS.find((item) => pathname === item.route
    || (pathname === '/savings' && item.route === '/accounts'))?.route ?? '';
  const capsule = useNavCapsuleStore();
  const signature = `rail:${isRTL ? 'rtl' : 'ltr'}:${expanded ? 'expanded' : 'collapsed'}:${railWidth}:${locale}:${width}x${height}`;
  useNavCapsuleTransition(capsule, { activeKey: activeRoute, rects, signature, reduced });
  const capsuleStyle = useNavCapsuleStyle(capsule);
  const capsuleSurface = theme.activeSurface ?? theme.addSurface ?? theme.primary;

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={t('nav.primary')}
      style={{
        width: railWidth,
        flexShrink: 0,
        backgroundColor: theme.card,
        borderColor: theme.border,
        // الحافّة عند جهة المحتوى: يسار الشريط في العربية ويمينه في الإنجليزية
        borderLeftWidth: isRTL ? 1 : 0,
        borderRightWidth: isRTL ? 0 : 1,
        paddingTop: Math.max(insets.top, spacing[6]),
        paddingBottom: Math.max(insets.bottom, spacing[4]),
        paddingHorizontal: expanded ? 16 : 5,
        gap: 8,
        direction: layout.dir,
        zIndex: 10,
      }}
    >
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{flexGrow:1, gap:8}}>
      <View style={[layout.rowStyle,{gap:7,alignItems:'center',justifyContent:'center',marginBottom:28}]}>
        <BrandLogo size={44} />
        {expanded && <Text style={[layout.textStyle,{fontSize:21,fontWeight:'600',color:theme.text}]}>{t('home.title')}</Text>}
      </View>
      <View style={{ gap: 8, position: 'relative', width: '100%' }}>
        <Animated.View pointerEvents="none"
          style={[capsuleBaseStyle(capsuleSurface, theme.addBorder), capsuleStyle, { borderRadius: 16 }]} />
        {TAB_ITEMS.map((item) => {
          const active = pathname === item.route || (pathname === '/savings' && item.route === '/accounts');
          return (
            <RailItem
              key={item.route}
              item={item}
              active={active}
              expanded={expanded}
              capsule
              onLayout={(event) => onItemLayout(item.route, event)}
              onPress={() => {
                if (active) return;
                hapticTabSwitch();
                router.replace(item.route);
              }}
            />
          );
        })}
      </View>
      <View style={{flex:1}} />
      <RailItem item={{key:'tab.settings',icon:'settings'}} active={pathname === '/settings'}
        expanded={expanded} onPress={() => { if (pathname === '/settings') return; router.push('/settings'); }} />
      <RailItem item={{key:lockNow ? 'nav.lockNow' : 'nav.configureLock',icon:'lock-keyhole'}}
        active={false} expanded={expanded} onPress={lockNow ?? (() => router.push({pathname:'/settings',params:{panel:'security'}}))} />
      </ScrollView>
    </View>
  );
}

// ── حاوية المحتوى ────────────────────────────────────────────

/**
 * الحاوية التي تستخدمها الشاشات: الـ Rail + عمود المحتوى.
 *
 * The content tree stays mounted across navigation breakpoints. The outer
 * frame includes the content cap plus two 24dp margins on tablets.
 *
 * الترتيب الفيزيائي: `direction: 'ltr'` ثابتة + `flexDirection` من اللغة
 * (`row-reverse` عربياً و`row` إنجليزياً)، فالـ Rail أول عنصر في التدفّق ويقع
 * يميناً؛ وفي الإنجليزية يقع يساراً.
 */
export function ResponsiveNavigation({
  children,
  contentStyle,
  overlay,
}: {
  children: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  /** طبقة عائمة (زر الإضافة) فوق المحتوى وتحت الشريط/الهامش الآمن. */
  overlay?: React.ReactNode;
}) {
  const { isRail, contentMaxWidth } = useResponsiveLayout();
  const layout = useAppLayout();
  const { isRTL } = layout;
  const theme = useStore().theme;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.bg,
        // موضع الـ Rail فيزيائي صريح: `direction` مثبّت على 'ltr' (لا انعكاس Yoga)
        // والترتيب من `flexDirection` وحده — `row-reverse` في العربية فيقع الـ Rail
        // (أول عنصر) يمين الشاشة، و`row` في الإنجليزية فيقع يسارها.
        direction: 'ltr',
        flexDirection: isRTL ? 'row-reverse' : 'row',
      }}
    >
      <AmbientCanvas mode={theme.name} />
      {isRail ? <NavigationRail /> : null}
      <View style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
        <View
          style={[
            { flex: 1, width: '100%', alignSelf: 'center', direction: layout.dir },
            contentMaxWidth > 0 ? { maxWidth: contentMaxWidth + 2 * spacing[6] } : null,
            contentStyle,
          ]}
        >
          {children}
        </View>
        {overlay}
      </View>
    </View>
  );
}

// ── Master-Detail ────────────────────────────────────────────

/**
 * At 1280dp: 216 rail + 24 margin + 384 master + 24 gap + 608 detail + 24 margin.
 *
 * الترتيب فيزيائي صريح: `direction: 'ltr'` ثابتة + `flexDirection` من اللغة،
 * فالقائمة أول عنصر في التدفّق ⇒ يمين في العربية ويسار في الإنجليزية، والفاصل
 * بينهما `borderLeft` في العربية و`borderRight` في الإنجليزية (لا الخصائص
 * المنطقية حتى لا يتغيّر مع Yoga).
 */
export function MasterDetailView({
  master,
  detail,
  style,
}: {
  master: React.ReactNode;
  detail: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const layout = useAppLayout();
  const { isRTL } = layout;
  const { isMasterDetail } = useResponsiveLayout();

  return (
    <View
      style={[
        {
          flex: 1,
          paddingHorizontal: isMasterDetail ? spacing[6] : 0,
          gap: isMasterDetail ? spacing[6] : 0,
          // ترتيب فيزيائي صريح: `direction` مثبّت 'ltr' والانعكاس من `flexDirection`
          // وحده — القائمة (أول عنصر) يمين في العربية ويسار في الإنجليزية.
          direction: 'ltr',
          flexDirection: isRTL ? 'row-reverse' : 'row',
        },
        style,
      ]}
    >
      <View
        style={{
          flexBasis: isMasterDetail ? 384 : 0,
          flexGrow: isMasterDetail ? 0 : 1,
          flexShrink: 1,
          minWidth: isMasterDetail ? 320 : 0,
          maxWidth: isMasterDetail ? 384 : undefined,

          // كل عمود يعيد إعلان اتجاهه: الحاوية صفّ فيزيائي بـ`direction: 'ltr'`
          direction: layout.dir,
        }}
      >
        {master}
      </View>
      <View
        style={{
          flex: 1,
          minWidth: 400,
          display: isMasterDetail ? 'flex' : 'none',

          direction: layout.dir,
        }}
      >
        {detail}
      </View>
    </View>
  );
}

/** Reserve top space outside scrolling content so it cannot scroll under the status bar. */
export function usePaneLayout() {
  const layout = useAppLayout();
  const insets = useScreenInsets();
  const { isMasterDetail, isRail } = useResponsiveLayout();
  return {
    bottomOverlay: isRail ? 0 : phoneTabOverlay(insets.bottom),
    frame: { flex: 1, paddingTop: insets.top },
    content: {
      direction: layout.dir,
      paddingHorizontal: isMasterDetail ? 0 : isRail ? spacing[6] : spacing[5],
      paddingBottom: isRail ? Math.max(insets.bottom, spacing[4]) + spacing[6] : screenBottomPadding(insets.bottom),
    },
  };
}

export function PaneScroll({
  children,
  style,
  contentStyle,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const pane = usePaneLayout();
  return (
    <View style={pane.frame}>
      <KeyboardScrollView
        bottomOverlay={pane.bottomOverlay}
        style={[{ flex: 1 }, style]}
        contentContainerStyle={[pane.content, { gap: 18 }, contentStyle]}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </KeyboardScrollView>
    </View>
  );
}

/**
 * شاشة فارغة للعمود الثاني قبل أي اختيار: بديل خفيف بلا استيراد من `ui.tsx`
 * (الملف مملوك لوكيل آخر) حتى لا ينكسر هذا المكوّن بأي تغيير هناك.
 */
export function MasterDetailPlaceholder({
  emoji,
  text,
  hint,
}: {
  emoji: string;
  text: string;
  hint?: string;
}) {
  const theme = useStore().theme;
  const layout = useAppLayout();
  return (
    <View
      style={{
        direction: layout.dir,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: spacing[10],
        gap: spacing[2],
      }}
    >
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: radius.modal,
          backgroundColor: theme.cardAlt,
          borderWidth: 1,
          borderColor: theme.border,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <AppIcon name={resolveAppIconName(emoji)} color={theme.muted} />
      </View>
      <Text
        style={{
          color: theme.text,
          fontWeight: '800',
          fontSize: 15,
          textAlign: 'center',
          writingDirection: layout.writingDirection,
        }}
      >
        {text}
      </Text>
      {hint ? (
        <Text
          style={{
            color: theme.muted,
            fontSize: 12.5,
            lineHeight: 19,
            textAlign: 'center',
            writingDirection: layout.writingDirection,
          }}
        >
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
