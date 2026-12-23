// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { useRef } from 'react';
import { View } from 'react-native';
export default { View, createAnimatedComponent: (component: unknown) => component };
export const ReduceMotion = { System: 'system' };
export const FadeInDown = { duration: () => ({ reduceMotion: () => undefined }) };
export const useReducedMotion = () => false;
export const useSharedValue = (value: unknown) => useRef({ value }).current;
export const useAnimatedStyle = (build: () => object) => build();
export const useAnimatedProps = useAnimatedStyle;
export const useDerivedValue = (build: () => unknown) => ({ value: build() });
export const withTiming = (value: number) => value;
export const withSpring = withTiming;
export const withDelay = (_delay: number, value: unknown) => value;
export const withSequence = (...values: unknown[]) => values[values.length - 1];
export const cancelAnimation = () => undefined;
export const runOnJS = <T extends (...args: never[]) => unknown>(fn: T) => fn;
export const interpolate = (value: number, input: readonly number[], output: readonly number[]) => {
  const last = input.length - 1;
  if (last < 0) return value;
  if (value <= input[0]) return output[0];
  if (value >= input[last]) return output[last];
  for (let i = 1; i <= last; i++) {
    if (value <= input[i]) {
      const span = input[i] - input[i - 1] || 1;
      return output[i - 1] + ((value - input[i - 1]) / span) * (output[i] - output[i - 1]);
    }
  }
  return output[last];
};
export const interpolateColor = (
  value: number,
  input: readonly number[],
  output: readonly string[],
) => {
  const last = input.length - 1;
  if (last < 0) return output[0];
  return value >= input[last] ? output[last] : output[0];
};
export const Easing = {
  out: (fn: unknown) => fn,
  cubic: (value: number) => value,
  inOut: (fn: unknown) => fn,
  linear: (value: number) => value,
  quad: (value: number) => value,
};
