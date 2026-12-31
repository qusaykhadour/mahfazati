// Copyright © 2026 Qusay Khadour. All Rights Reserved.
// src/components/WalletMark.tsx
//
// شعار البداية الخطّي المتحرك — المرحلة البصرية الأولى (موافقة المالك 2026-12-25).
// محفظة تُرسم خطّياً فوق سطح الحبر، بنقطة إبزيم ذهبية وتوهج زمردي هادئ.
// SplashIntro animates the mark; the boot cover and lock use its final frame.
// أيقونة المشغّل وBrandLogo لا تتغيّر. العلامة ثابتة الاتجاه في اللغتين
// (كأيقونة المشغّل)؛ النصوص تحتها تبقى بعقد useAppLayout القائم.
// الألوان من design-tokens حصراً، وكل الحركات من رموز motion وحدها.
// تقليل الحركة: استقرار فوري بلا رسم ولا توهج متحرك. قبل جاهزية القراءة
// يبقى الشعار على إطاره الأول المخفي — حاوية SplashIntro نفسها مخفية حتى
// ذلك الحين، فلا وميض إقلاع بارد ولا إعادة تشغيل عند تبدّل التفضيل حياً.

import React, { useLayoutEffect, useRef } from 'react';
import { Dimensions, Platform, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import Animated, {
  Easing, ReduceMotion, cancelAnimation, useAnimatedProps, useSharedValue,
  withDelay, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { colors, inkHero, motion } from '../theme/design-tokens';
import { useMotionReady, useReducedMotionSetting } from './JadeMotion';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const easeOutCubic = Easing.out(Easing.cubic);

// Select once to keep hook order stable, even in partial React Native mocks.
const useMarkDimensions = typeof useWindowDimensions === 'function'
  ? useWindowDimensions
  : () => Dimensions?.get?.('window') ?? { height: 844 };

// Anchor to the viewport, not the changing height of the title and PIN controls.
export function useWalletMarkInset() {
  const { height } = useMarkDimensions();
  return Math.max(20, Math.round(height / 8));
}

const strokeProps = {
  fill: 'none', stroke: inkHero.mark, strokeWidth: motion.art.splash.stroke,
  strokeLinecap: 'round', strokeLinejoin: 'round',
} as const;
const glowProps = { cx: 48, cy: 50, r: 40 } as const;
const dotProps = { cx: 68, cy: 50, fill: colors.onBalanceAccent } as const;

/** أطوال المسارات مقاسة هندسياً (تقريب لأعلى + 1) لتغذية الرسم الخطّي. */
const LEN = { card: 52, body: 216, clasp: 55 } as const;
const D = {
  card: 'M 30 26 L 30 21 A 4 4 0 0 1 34 17 L 62 17 A 4 4 0 0 1 66 21 L 66 26',
  body: 'M 24 26 L 72 26 A 10 10 0 0 1 82 36 L 82 64 A 10 10 0 0 1 72 74 L 24 74 A 10 10 0 0 1 14 64 L 14 36 A 10 10 0 0 1 24 26 Z',
  clasp: 'M 82 42 L 68 42 A 8 8 0 0 0 68 58 L 82 58',
} as const;

/** خط واحد يُرسم من طوله الكامل إلى صفر. لا قراءة ولا كتابة أثناء التصيير. */
function DrawStroke({ d, length, delay, duration, ready, reduced }: {
  d: string; length: number; delay: number; duration: number;
  ready: boolean; reduced: boolean;
}) {
  const offset = useSharedValue(length);
  const startedRef = useRef(false);
  useLayoutEffect(() => {
    cancelAnimation(offset);
    if (!ready) { offset.value = length; return undefined; }
    if (reduced) { offset.value = 0; return undefined; }
    startedRef.current = true;
    offset.value = length;
    offset.value = withDelay(delay, withTiming(0, {
      duration, easing: easeOutCubic, reduceMotion: ReduceMotion.System,
    }));
    return () => { cancelAnimation(offset); };
  }, [ready, reduced, delay, duration, length, offset]);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: offset.value }));
  return (
    <AnimatedPath
      d={d}
      {...strokeProps}
      strokeDasharray={`${length} ${length}`}
      animatedProps={animatedProps}
    />
  );
}

/** التوهج الزمردي: تنفّس واحد (دخول ← ذروة ← استقرار) ثم سكون تام. */
function GlowDisc({ ready, reduced, fill }: { ready: boolean; reduced: boolean; fill: string }) {
  const glow = useSharedValue(0);
  useLayoutEffect(() => {
    cancelAnimation(glow);
    if (!ready) { glow.value = 0; return undefined; }
    if (reduced) { glow.value = motion.art.splash.glowRest; return undefined; }
    glow.value = 0;
    glow.value = withSequence(
      withTiming(motion.art.splash.glowPeak, {
        duration: motion.art.splash.glowIn, easing: easeOutCubic, reduceMotion: ReduceMotion.System,
      }),
      withTiming(motion.art.splash.glowRest, {
        duration: motion.art.splash.glowSettle, easing: easeOutCubic, reduceMotion: ReduceMotion.System,
      }),
    );
    return () => { cancelAnimation(glow); };
  }, [ready, reduced, glow]);
  const animatedProps = useAnimatedProps(() => ({ opacity: glow.value }));
  return <AnimatedCircle {...glowProps} fill={fill} animatedProps={animatedProps} />;
}

/** نقطة الإبزيم الذهبية: نابض البيت نفسه كما هو، بلا قيم محلية. */
function ClaspDot({ ready, reduced }: { ready: boolean; reduced: boolean }) {
  const radius = useSharedValue(0);
  const opacity = useSharedValue(0);
  useLayoutEffect(() => {
    cancelAnimation(radius);
    cancelAnimation(opacity);
    const target = motion.art.splash.dotRadius;
    if (!ready) { radius.value = 0; opacity.value = 0; return undefined; }
    if (reduced) { radius.value = target; opacity.value = 1; return undefined; }
    radius.value = 0;
    opacity.value = 0;
    radius.value = withDelay(motion.art.splash.dotDelay, withSpring(target, {
      ...motion.spring, reduceMotion: ReduceMotion.System,
    }));
    opacity.value = withDelay(motion.art.splash.dotDelay, withTiming(1, {
      duration: motion.duration.fast, easing: easeOutCubic, reduceMotion: ReduceMotion.System,
    }));
    return () => { cancelAnimation(radius); cancelAnimation(opacity); };
  }, [ready, reduced, radius, opacity]);
  const animatedProps = useAnimatedProps(() => ({ r: radius.value, opacity: opacity.value }));
  return <AnimatedCircle {...dotProps} r={0} animatedProps={animatedProps} />;
}

function AnimatedWallet({ glowFill }: { glowFill: string }) {
  const ready = useMotionReady();
  const reduced = useReducedMotionSetting();
  return (
    <>
      <GlowDisc ready={ready} reduced={reduced} fill={glowFill} />
      <DrawStroke d={D.card} length={LEN.card} delay={motion.art.splash.cardDelay}
        duration={motion.art.splash.cardDraw} ready={ready} reduced={reduced} />
      <DrawStroke d={D.body} length={LEN.body} delay={0}
        duration={motion.art.splash.bodyDraw} ready={ready} reduced={reduced} />
      <DrawStroke d={D.clasp} length={LEN.clasp} delay={motion.art.splash.claspDelay}
        duration={motion.art.splash.claspDraw} ready={ready} reduced={reduced} />
      <ClaspDot ready={ready} reduced={reduced} />
    </>
  );
}

export function WalletMark({ size = 88, animated = true }: { size?: number; animated?: boolean }) {
  // The splash and both covers can coexist while the splash fades out.
  const glowId = `walletGlow${React.useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const glowFill = `url(#${glowId})`;
  return (
    <View pointerEvents="none" style={{ width: size, height: size }}>
      <Svg
        width={size}
        height={size}
        viewBox="0 0 96 96"
        accessible={Platform?.OS === 'web' ? undefined : false}
        aria-hidden
      >
        <Defs>
          <RadialGradient id={glowId} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={motion.emeraldGlow} stopOpacity={0.5} />
            <Stop offset="0.55" stopColor={motion.emeraldGlow} stopOpacity={0.16} />
            <Stop offset="1" stopColor={motion.emeraldGlow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        {animated ? <AnimatedWallet glowFill={glowFill} /> : (
          <>
            <Circle {...glowProps} fill={glowFill} opacity={motion.art.splash.glowRest} />
            <Path {...strokeProps} d={D.card} />
            <Path {...strokeProps} d={D.body} />
            <Path {...strokeProps} d={D.clasp} />
            <Circle {...dotProps} r={motion.art.splash.dotRadius} />
          </>
        )}
      </Svg>
    </View>
  );
}
