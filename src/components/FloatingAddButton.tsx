// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React, { useContext, useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { motion } from '../theme/design-tokens';
import { AppIcon } from './AppIcon';
import { MotionPress, useMotionReady, useReducedMotionSetting } from './JadeMotion';
import { ProtectedContentContext } from './ProtectedContent';
import { getTopModalLayer, subscribeModalLayers } from '../lib/modal-layers';
import { phoneTabOverlay } from '../lib/keyboard-insets';
import { useResponsiveLayout } from './ResponsiveNavigation';
import { useTheme } from './ui';

/**
 * v4.6.0 / M2 — زر الإضافة العائم لوجهتَي الرئيسية والحركات.
 *
 * - الضغط: `MotionPress` → `motion.press.scale` بنابض `motion.spring`.
 * - الدخول: مقياس نابض متزن من 0.85 إلى 1 مرة واحدة؛ Reduce Motion: ظهور فوري.
 * - الموضع: عند نهاية العمود وفق اتجاه اللغة، فوق الشريط السفلي أو الهامش
 *   الآمن على اللوحي (`Navigation Rail` قائم كما هو).
 * - يختفي أثناء النوافذ (`modal-layers`) وتغطية القفل/الخصوصية (`ProtectedContent`).
 */
export function FloatingAddButton({
  onPress,
  label,
}: {
  onPress: () => void;
  label: string;
}) {
  const theme = useTheme();
  const reduced = useReducedMotionSetting();
  const motionReady = useMotionReady();
  const { isRail, isRTL } = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const covered = useContext(ProtectedContentContext);
  const topLayer = React.useSyncExternalStore(subscribeModalLayers, getTopModalLayer, getTopModalLayer);
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  const enteredRef = React.useRef(false);

  useEffect(() => {
    // قبل اكتمال القراءة الأولى لتقليل الحركة: نثبت على الظهور المستقر دون وميض إقلاع.
    if (!motionReady) {
      enteredRef.current = true;
      return;
    }
    if (reduced) {
      cancelAnimation(scale);
      cancelAnimation(opacity);
      scale.value = 1;
      opacity.value = 1;
      return;
    }
    if (enteredRef.current) return;
    enteredRef.current = true;
    // أول دخول فقط: مقياس نابض متزن + تلاشٍ زمني قصير.
    scale.value = 0.85;
    opacity.value = 0;
    scale.value = withSpring(1, { ...motion.spring, reduceMotion: ReduceMotion.System });
    opacity.value = withTiming(1, { duration: motion.duration.fast, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System });
    return () => {
      cancelAnimation(scale);
      cancelAnimation(opacity);
    };
  }, [motionReady, reduced, scale, opacity]);

  const entrance = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  if (covered || topLayer !== 'root') return null;
  const bottom = isRail ? Math.max(insets.bottom, 16) + 24 : phoneTabOverlay(insets.bottom) + 18;

  return (
    <Animated.View pointerEvents="box-none" style={[
      styles.anchor,
      {
        bottom,
        // نهاية الاتجاه: يسار الشاشة عربياً ويمينها إنجليزياً.
        left: isRTL ? 18 : undefined,
        right: isRTL ? undefined : 18,
      },
      entrance,
    ]}>
      <MotionPress
        testID="floating-add-button"
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={{
          width: 54,
          height: 54,
          borderRadius: motion.radius.card,
          backgroundColor: theme.primary,
          borderWidth: 1,
          borderColor: theme.addBorder,
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: theme.shadow,
          shadowOpacity: 0.35,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 6 },
          elevation: 8,
        }}
      >
        <AppIcon name="plus" color={theme.onPrimary} size={26} />
      </MotionPress>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', zIndex: 20 },
});
