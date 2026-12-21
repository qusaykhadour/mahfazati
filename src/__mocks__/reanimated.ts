// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { useRef } from 'react';
import { View } from 'react-native';
export default { View, createAnimatedComponent: (component: unknown) => component };
export const ReduceMotion = { System: 'system' };
export const FadeInDown = { duration: () => ({ reduceMotion: () => undefined }) };
export const useReducedMotion = () => false;
export const useSharedValue = (value: number) => useRef({ value }).current;
export const useAnimatedStyle = (build: () => object) => build();
export const useAnimatedProps = useAnimatedStyle;
export const withTiming = (value: number) => value;
export const withSpring = withTiming;
