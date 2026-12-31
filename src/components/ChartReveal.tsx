// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React, { useId, useLayoutEffect } from 'react';
import Animated, {
  cancelAnimation, Easing, ReduceMotion, useAnimatedProps, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { ClipPath, Defs, G, Rect } from 'react-native-svg';
import { motion } from '../theme/design-tokens';
import { useMotionReady, useReducedMotionSetting } from './JadeMotion';

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** Clip only the plot, never the axes. Time flows left to right in both locales. */
export function ChartReveal({ width, height, children }: React.PropsWithChildren<{
  width: number;
  height: number;
}>) {
  const id = `chart-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const ready = useMotionReady();
  const reduced = useReducedMotionSetting();
  const still = !ready || reduced;
  const progress = useSharedValue(still ? 1 : 0);
  const clip = useAnimatedProps(() => ({ width: width * progress.value }));

  useLayoutEffect(() => {
    // Never rewind a visible plot when motion becomes available or layout changes.
    progress.value = still ? 1 : withTiming(1, {
      duration: motion.duration.chartReveal,
      easing: Easing.out(Easing.cubic),
      reduceMotion: ReduceMotion.System,
    });
    return () => cancelAnimation(progress);
  }, [progress, still]);

  if (still) return <>{children}</>;
  return <>
    <Defs>
      <ClipPath id={id}>
        <AnimatedRect x={0} y={0} height={height} animatedProps={clip} />
      </ClipPath>
    </Defs>
    <G clipPath={`url(#${id})`}>{children}</G>
  </>;
}
