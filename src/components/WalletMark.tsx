// Copyright © 2026 Qusay Khadour. All Rights Reserved.
// src/components/WalletMark.tsx
//
// شعار البداية الخطّي المتحرك — المرحلة البصرية الأولى (موافقة المالك 2026-12-25).
// محفظة تُرسم خطّياً فوق سطح الحبر، بنقطة إبزيم ذهبية وتوهج زمردي هادئ.
// يُركّب داخل صندوق أيقونة الدرع السابقة (88) في SplashIntro وحده:
// أيقونة المشغّل وBrandLogo لا تتغيّر. العلامة ثابتة الاتجاه في اللغتين
// (كأيقونة المشغّل)؛ النصوص تحتها تبقى بعقد useAppLayout القائم.
// الألوان من design-tokens حصراً، وكل الحركات من رموز motion وحدها.
// تقليل الحركة: استقرار فوري بلا رسم ولا توهج متحرك. قبل جاهزية القراءة
// يبقى الشعار على إطاره الأول المخفي — حاوية SplashIntro نفسها مخفية حتى
// ذلك الحين، فلا وميض إقلاع بارد ولا إعادة تشغيل عند تبدّل التفضيل حياً.

import React, { useLayoutEffect, useRef } from 'react';
import { Platform, View } from 'react-native';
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
      fill="none"
      stroke={inkHero.mark}
      strokeWidth={motion.art.splash.stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={`${length} ${length}`}
      animatedProps={animatedProps}
    />
  );
}

/** التوهج الزمردي: تنفّس واحد (دخول ← ذروة ← استقرار) ثم سكون تام. */
function GlowDisc({ ready, reduced }: { ready: boolean; reduced: boolean }) {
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
  return <AnimatedCircle cx={48} cy={50} r={40} fill="url(#walletGlow)" animatedProps={animatedProps} />;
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
  return <AnimatedCircle cx={68} cy={50} r={0} fill={colors.onBalanceAccent} animatedProps={animatedProps} />;
}

export function WalletMark({ size = 88 }: { size?: number }) {
  const ready = useMotionReady();
  const reduced = useReducedMotionSetting();
  return (
    <View pointerEvents="none" style={{ width: size, height: size }}>
      <Svg
        width={size}
        height={size}
        viewBox="0 0 96 96"
        accessible={Platform.OS === 'web' ? undefined : false}
        aria-hidden
      >
        <Defs>
          <RadialGradient id="walletGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={motion.emeraldGlow} stopOpacity={0.5} />
            <Stop offset="0.55" stopColor={motion.emeraldGlow} stopOpacity={0.16} />
            <Stop offset="1" stopColor={motion.emeraldGlow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <GlowDisc ready={ready} reduced={reduced} />
        <DrawStroke d={D.card} length={LEN.card} delay={motion.art.splash.cardDelay}
          duration={motion.art.splash.cardDraw} ready={ready} reduced={reduced} />
        <DrawStroke d={D.body} length={LEN.body} delay={0}
          duration={motion.art.splash.bodyDraw} ready={ready} reduced={reduced} />
        <DrawStroke d={D.clasp} length={LEN.clasp} delay={motion.art.splash.claspDelay}
          duration={motion.art.splash.claspDraw} ready={ready} reduced={reduced} />
        <ClaspDot ready={ready} reduced={reduced} />
      </Svg>
    </View>
  );
}
