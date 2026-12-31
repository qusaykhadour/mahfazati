// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing, ReduceMotion, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';
import { borderWidth, motion, radius, spacing } from '../theme/design-tokens';
import { useMotionReady, useReducedMotionSetting } from './JadeMotion';

const easeOutCubic = Easing.out(Easing.cubic);

/** The outline is decorative; the original button owns the hit area and accessibility. */
export function BiometricPulseRing({ children, color = motion.emeraldGlow, active = true, stretch = false }: {
  children: React.ReactNode;
  color?: string;
  active?: boolean;
  stretch?: boolean;
}) {
  const ready = useMotionReady();
  const reduced = useReducedMotionSetting();
  const pulse = useSharedValue(0);
  const animate = ready && !reduced && active;

  React.useLayoutEffect(() => {
    pulse.value = 0;
    if (animate) {
      pulse.value = withRepeat(withTiming(1, {
        duration: motion.duration.biometricPulse, easing: easeOutCubic, reduceMotion: ReduceMotion.System,
      }), -1, true, undefined, ReduceMotion.System);
    }
    return () => cancelAnimation(pulse);
  }, [animate, pulse]);

  const ring = useAnimatedStyle(() => ({
    opacity: motion.lock.pulseOpacity * (1 - pulse.value),
    transform: [
      { scaleX: 1 + motion.lock.pulseScaleX * pulse.value },
      { scaleY: 1 + motion.lock.pulseScaleY * pulse.value },
    ],
  }));
  return (
    <View style={{ maxWidth: '100%', alignSelf: stretch ? 'stretch' : 'center' }}>
      {animate ? (
        <Animated.View testID="biometric-pulse-ring" pointerEvents="none" accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[{
            position: 'absolute', top: -spacing[1], bottom: -spacing[1], left: -spacing[1], right: -spacing[1],
            borderWidth: borderWidth.selected, borderColor: color, borderRadius: radius.button + spacing[1],
          }, ring]}
        />
      ) : null}
      {children}
    </View>
  );
}

/** Consume each visual event once, including events received while movement is disabled. */
export function PinShakeContainer({ children, errorTrigger, style }: {
  children: React.ReactNode;
  errorTrigger: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotionSetting();
  const previous = React.useRef(errorTrigger);
  const offset = useSharedValue(0);
  React.useLayoutEffect(() => {
    const changed = previous.current !== errorTrigger;
    previous.current = errorTrigger;
    offset.value = 0;
    if (changed && !reduced) {
      const [first, ...rest] = motion.lock.shakeOffsets;
      const step = (to: number) => withTiming(to, {
        duration: motion.duration.fast / motion.lock.shakeOffsets.length,
        easing: easeOutCubic, reduceMotion: ReduceMotion.System,
      });
      offset.value = withSequence(step(first), ...rest.map(step));
    }
    return () => cancelAnimation(offset);
  }, [errorTrigger, reduced, offset]);

  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }] }));
  return <Animated.View style={[style, shake]}>{children}</Animated.View>;
}
