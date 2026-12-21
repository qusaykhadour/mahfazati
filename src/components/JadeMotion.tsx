// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React, { createContext, useContext, useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, TextInput, View,
  type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { FadeInDown, ReduceMotion, useAnimatedProps, useAnimatedStyle,
  useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { withinDeadline } from '../lib/startup-deadline';
import { LinearGradient } from 'expo-linear-gradient';
import { warmDebt, elevationFor, jadeSurfaces, radius, typography } from '../theme/design-tokens';

const Reduced = createContext(true);
const enter = FadeInDown.duration(240).reduceMotion(ReduceMotion.System);
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const NumberInput = Animated.createAnimatedComponent(TextInput);

export function MotionProvider({ children }: React.PropsWithChildren) {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let mounted = true;
    let changed = false;
    let sub: { remove(): void } | undefined;
    try {
      sub = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
        changed = true;
        if (mounted) setReduced(value);
      });
    } catch { /* The one-time query can still succeed. */ }
    void withinDeadline(() => AccessibilityInfo.isReduceMotionEnabled(), 1000)
      .then(value => { if (mounted && !changed) setReduced(value); })
      .catch(() => { /* Keep motion disabled when accessibility is unavailable. */ });
    return () => {
      mounted = false;
      try { sub?.remove(); } catch { /* Native listener already detached. */ }
    };
  }, []);
  return <Reduced.Provider value={reduced}>{children}</Reduced.Provider>;
}

export function MotionPress({ style, children, ...props }: Omit<React.ComponentProps<typeof Pressable>,
  'style' | 'children' | 'onPressIn' | 'onPressOut'> & { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const reduced = useContext(Reduced);
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: reduced ? 1 : scale.value }] }));
  function press(value: number) {
    scale.value = reduced ? 1 : withSpring(value, { stiffness: 400, damping: 27, mass: 0.7,
      reduceMotion: ReduceMotion.System });
  }
  return <AnimatedPressable {...props} onPressIn={() => press(0.97)} onPressOut={() => press(1)}
    style={[style, animated]}>{children}</AnimatedPressable>;
}

export function JadeCard({ mode, children, style, hero, warm, selected }: React.PropsWithChildren<{
  mode: 'light' | 'dark'; style?: StyleProp<ViewStyle>; hero?: boolean; warm?: boolean; selected?: boolean;
}>) {
  const reduced = useContext(Reduced);
  const palette = jadeSurfaces[mode];
  return <Animated.View entering={reduced ? undefined : enter} style={[{ padding: hero ? 20 : 16, backgroundColor: palette.card[1] }, style,
    !hero && elevationFor(mode), {
    overflow: 'hidden', borderRadius: hero ? 22 : radius.cardLarge, borderWidth: 1,
    borderColor: warm ? warmDebt.edge : hero ? 'rgba(52, 211, 153, 0.35)' : selected ? palette.label : palette.edge,
  }]}>
    <LinearGradient pointerEvents="none" colors={warm ? warmDebt.hero : hero ? palette.hero : palette.card}
      start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.85 }} style={StyleSheet.absoluteFill} />
    {hero && <LinearGradient pointerEvents="none" colors={['rgba(255,255,255,0.09)', 'rgba(255,255,255,0)']}
      style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 48 }} />}
    {children}
  </Animated.View>;
}

export function counterDigits(minor: number, decimals: number) {
  'worklet';
  const n = Math.round(minor);
  const raw = String(Math.abs(n)).padStart(decimals + 1, '0');
  const whole = raw.slice(0, raw.length - decimals);
  let value = n < 0 ? '-' : '';
  for (let i = 0; i < whole.length; i++) {
    if (i && (whole.length - i) % 3 === 0) value += ',';
    value += whole[i];
  }
  return decimals ? value + '.' + raw.slice(-decimals) : value;
}

// The final MoneyText remains the layout and accessibility source. No React work per frame.
export function BalanceCounter({ amount, decimals, style, children }: React.PropsWithChildren<{
  amount: number; decimals: number; style: StyleProp<TextStyle>;
}>) {
  const reduced = useContext(Reduced);
  if (reduced || Platform.OS === 'web' || !Number.isSafeInteger(amount)) return <>{children}</>;
  return <RollingAmount amount={amount} decimals={decimals} style={style}>{children}</RollingAmount>;
}

function RollingAmount({ amount, decimals, style, children }: React.PropsWithChildren<{
  amount: number; decimals: number; style: StyleProp<TextStyle>;
}>) {
  const current = useSharedValue(0);
  useEffect(() => {
    current.value = withTiming(amount, { duration: 420, reduceMotion: ReduceMotion.System });
  }, [amount, current]);
  const props = useAnimatedProps(() => {
    const text = counterDigits(current.value, decimals);
    return { text, defaultValue: text };
  });
  const final = useAnimatedStyle(() => ({ opacity: current.value === amount ? 1 : 0 }));
  const rolling = useAnimatedStyle(() => ({ opacity: current.value === amount ? 0 : 1 }));
  return <View style={{ flexShrink: 1, minWidth: 0 }} pointerEvents="none">
    <Animated.View style={final}>{children}</Animated.View>
    <NumberInput editable={false} accessible={false} importantForAccessibility="no-hide-descendants"
      caretHidden underlineColorAndroid="transparent" animatedProps={props}
      style={[StyleSheet.absoluteFill, style, { padding: 0, fontFamily: typography.fontFamily.latin,
        fontVariant: ['tabular-nums'], writingDirection: 'ltr', textAlign: 'left' }, rolling]} />
  </View>;
}
