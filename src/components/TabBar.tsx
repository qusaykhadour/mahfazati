import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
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
import { capsuleBaseStyle, NavActiveOutline, useNavCapsuleTransition } from './NavCapsule';

// التبويبات معرّفة في وحدة نقية قابلة للاختبار: src/lib/tabs.ts

const AnimatedLabel = Animated.createAnimatedComponent(Text);

/** The selected button keeps its own outline while the capsule travels. */
function TabButton({
  item,
  active,
  label,
  locale,
  layout,
  onPress,
}: {
  item: TabItem;
  active: boolean;
  label: string;
  locale: string;
  layout: ReturnType<typeof useAppLayout>;
  onPress: () => void;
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
  const activeInk = theme.onActiveSurface ?? theme.primary;
  const labelStyle = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], [theme.muted, activeInk]),
  }));
  const inkStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={{
        flex: 1, minHeight: 69, minWidth: touch.min, alignItems: 'center',
        justifyContent: 'center', gap: 5, borderRadius: 16,
        backgroundColor: 'transparent', zIndex: 1,
      }}
    >
      {active && <NavActiveOutline color={theme.addBorder ?? theme.primary} />}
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
 * Measure only the equal-width row inside the border, gutters and safe area.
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
  const reduced = useReducedMotionSetting();
  const { activeIndex, onLayout, ready, capsuleStyle } = useNavCapsuleTransition({
    visibleTabs: TAB_ITEMS, pathname, isRTL, reduced, enabled: !isRail,
  });

  if (isRail) return null;
  return (
    <View accessibilityRole="tablist" style={{
      position: 'absolute', bottom: 0, left: 0, right: 0,
      paddingBottom: insets.bottom + 6, paddingHorizontal: 3, paddingTop: 4,
      borderTopWidth: 1, borderTopColor: theme.border, backgroundColor: theme.card,
    }}>
      <View testID="nav-tab-group" onLayout={onLayout}
        style={{ direction: 'ltr', flexDirection: isRTL ? 'row-reverse' : 'row' }}>
        {ready && <Animated.View testID="nav-capsule" pointerEvents="none"
          style={[capsuleBaseStyle(theme.activeSurface ?? theme.addSurface ?? theme.primary, theme.addBorder), capsuleStyle]} />}
        {TAB_ITEMS.map((item, index) => {
          const active = activeIndex === index;
          return (
            <TabButton
              key={item.route}
              item={item}
              active={active}
              label={t(item.key)}
              locale={locale}
              layout={layout}
              onPress={() => {
                if (active) return;
                hapticTabSwitch();
                router.replace(item.route);
              }}
            />
          );
        })}
      </View>
    </View>
  );
}
