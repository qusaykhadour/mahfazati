import React from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Text } from './AppText';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { useAppLayout } from './ui';
import { useResponsiveLayout } from './ResponsiveNavigation';
import { motion, touch } from '../theme/design-tokens';
import { TAB_ITEMS, type TabItem } from '../lib/tabs';
import { AppIcon } from './AppIcon';
import { hapticTabSwitch } from '../lib/haptics';
import { useReducedMotionSetting } from './JadeMotion';
import {
  capsuleBaseStyle,
  useNavCapsuleStore,
  useNavCapsuleStyle,
  useNavCapsuleTransition,
  type CapsuleRect,
} from './NavCapsule';

// التبويبات معرّفة في وحدة نقية قابلة للاختبار: src/lib/tabs.ts

const AnimatedLabel = Animated.createAnimatedComponent(Text);

/**
 * زر تبويب واحد داخل الشريط السفلي: الأيقونة والتسمية فوق الكبسولة المنزلقة
 * (خلفيتهما شفافة دائماً؛ الكبسولة وحدها هي الخلفية المتحركة).
 */
function TabButton({
  item,
  active,
  label,
  locale,
  layout,
  onPress,
  onLayout,
}: {
  item: TabItem;
  active: boolean;
  label: string;
  locale: string;
  layout: ReturnType<typeof useAppLayout>;
  onPress: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const theme = useStore().theme;
  const reduced = useReducedMotionSetting();
  const progress = useSharedValue(active ? 1 : 0);
  React.useEffect(() => {
    progress.value = reduced
      ? (active ? 1 : 0)
      : withTiming(active ? 1 : 0, { duration: motion.duration.base, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System });
    return () => { cancelAnimation(progress); };
  }, [active, reduced, progress]);
  // v4.6.0 (قرار المالك): خلفية التبويب النشط صارت الكبسولة المنزلقة؛
  // backgroundColor: active ? theme.activeSurface : 'transparent' القديم أُزيل.
  const activeInk = theme.onActiveSurface ?? theme.primary;
  const labelStyle = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], [theme.muted, activeInk]),
  }));
  const inkStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  return (
    <Pressable
      onPress={onPress}
      onLayout={onLayout}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={{
        flex: 1, minHeight: 69, minWidth: touch.min, alignItems: 'center',
        justifyContent: 'center', gap: 5, marginTop: 4, borderRadius: 16,
        backgroundColor: 'transparent', zIndex: 1,
      }}
    >
      <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
        <AppIcon name={item.icon} size={24} color={theme.muted} />
        <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
          style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }, inkStyle]}>
          <AppIcon name={item.icon} size={24} color={activeInk} />
        </Animated.View>
      </View>
      <AnimatedLabel numberOfLines={1} maxFontSizeMultiplier={1.35} adjustsFontSizeToFit minimumFontScale={0.75}
        style={[layout.textStyle, labelStyle, { textAlign: 'center', width: '100%', alignSelf: 'center',
          paddingHorizontal: 0, includeFontPadding: false, lineHeight: 18,
          fontSize: locale === 'en' ? 11 : 12, fontWeight: active ? '700' : '500' }]}>{label}</AnimatedLabel>
    </Pressable>
  );
}

/**
 * الشريط السفلي — **الهاتف فقط**.
 *
 * على اللوحي (`>= 600dp`) يُرجع `null` عمداً: التنقّل هناك يتولاه
 * `NavigationRail` داخل `ResponsiveNavigation`، فلا يظهر الشريط والـ Rail معاً
 * أبداً.
 *
 * v4.6.0: كبسولة نشطة واحدة تنزلق بنابض `motion.spring` بين التبويبات الخمسة.
 * موضعها يُقاس من `onLayout` لكل زر نسبةً إلى حاوية الشريط — في RTL تُنتج
 * القياسات الموضع من اليمين، وفي LTR من اليسار، بلا قلب ثانٍ. الحالة في مزوّد
 * ثابت فوق `Stack` فلا تنقطع عند تبديل الشاشة. Reduce Motion: قفزة فورية.
 *
 * الاتجاه: `rowStyle` من `useAppLayout()` — صف فيزيائي `direction: 'ltr'` مع
 * `row-reverse` في العربية، فيبدأ التبويب الأول («الرئيسية») من **أقصى اليمين**
 * وينتهي الأخير على اليسار، ويُعكس ذلك في الإنجليزية. لا اعتماد على Yoga.
 */
export function TabBar() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const theme = useStore().theme;
  const { t, locale } = useI18n();
  const layout = useAppLayout();
  const { isRail } = useResponsiveLayout();
  const { isRTL } = layout;
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotionSetting();
  const [rects, setRects] = React.useState<Record<string, CapsuleRect>>({});
  const onItemLayout = React.useCallback((route: string, event: LayoutChangeEvent) => {
    const { x, y, width: w, height: h } = event.nativeEvent.layout;
    setRects((previous) => {
      const old = previous[route];
      if (old && old.x === x && old.y === y && old.width === w && old.height === h) return previous;
      return { ...previous, [route]: { x, y, width: w, height: h } };
    });
  }, []);
  const isTabActive = (route: string) => pathname === route || (pathname === '/savings' && route === '/accounts');
  const activeRoute = TAB_ITEMS.find((item) => isTabActive(item.route))?.route ?? '';
  const capsule = useNavCapsuleStore();
  const signature = `bar:${isRTL ? 'rtl' : 'ltr'}:${locale}:${width}x${height}`;
  useNavCapsuleTransition(capsule, { activeKey: activeRoute, rects, signature, reduced });
  const capsuleStyle = useNavCapsuleStyle(capsule);

  if (isRail) return null;
  return (
    <View accessibilityRole="tablist" style={{
      ...layout.rowStyle, position: 'absolute', bottom: 0, left: 0, right: 0,
      paddingBottom: insets.bottom + 6, paddingHorizontal: 3,
      borderTopWidth: 1, borderTopColor: theme.border, backgroundColor: theme.card,
    }}>
      <Animated.View pointerEvents="none"
        style={[capsuleBaseStyle(theme.activeSurface ?? theme.addSurface ?? theme.primary, theme.addBorder), capsuleStyle]} />
      {TAB_ITEMS.map(item => {
        const active = isTabActive(item.route);
        const label = t(item.key);
        return (
          <TabButton
            key={item.route}
            item={item}
            active={active}
            label={label}
            locale={locale}
            layout={layout}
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
  );
}
