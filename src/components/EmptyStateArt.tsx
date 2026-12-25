// Copyright © 2026 Qusay Khadour. All Rights Reserved.
// src/components/EmptyStateArt.tsx
//
// رسومات حالات الفراغ — المرحلة البصرية الأولى (موافقة المالك 2026-12-25).
// أربع رسومات خطّية زخرفية (الحركات/الديون/الادخار/التقارير) تُرسم مرة واحدة
// عند التركيب ثم تستقر نهائياً — بلا حلقات لا نهائية.
// الألوان من surfaceSchemes حصراً فتعمل في الوضعين الداكن والفاتح.
// لا تلتقط اللمس، ومخفية عن قارئ الشاشة (النصوص القائمة هي المحتوى).
// لا أرقام فيها إطلاقاً — وضع إخفاء المبالغ غير معنيّ بها.
// الاتجاه: الرسمة ثابتة في اللغتين (زخرفة لا بيانات)؛ هندسة البيانات في
// الرسوم البيانية الحقيقية تبقى بعقد LineChart القائم دون أي مساس.
// تقليل الحركة / قبل جاهزية القراءة: استقرار فوري، وبعد الاستقرار المبكر
// لا تُعاد الحركة أبداً (نفس عقد StaggerItem في JadeMotion).

import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import Animated, {
  Easing, ReduceMotion, cancelAnimation, useAnimatedProps, useSharedValue,
  withDelay, withSpring, withTiming,
} from 'react-native-reanimated';
import { motion, surfaceSchemes } from '../theme/design-tokens';
import { useMotionReady, useReducedMotionSetting } from './JadeMotion';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedRect = Animated.createAnimatedComponent(Rect);
const easeOutCubic = Easing.out(Easing.cubic);

export type EmptyArtKind = 'transactions' | 'debts' | 'savings' | 'reports';

type Tone = 'main' | 'muted' | 'accent';
type FillTone = 'soft' | 'goldSoft' | 'card';
interface ArtPalette {
  main: string;
  muted: string;
  accent: string;
  fill: Record<FillTone, string>;
}
interface StrokeSpec {
  d?: string;
  circle?: { cx: number; cy: number; r: number };
  rect?: { x: number; y: number; w: number; h: number; r: number };
  /** طول المسار مقاساً هندسياً (تقريب لأعلى + 1) — صفر لعنصر تعبئة بلا خط */
  length: number;
  tone: Tone;
  fill?: FillTone;
  stroke?: boolean;
  /** حاجب معتم بلون البطاقة: يظهر فوراً بلا حركة ليحجب ما خلفه */
  occluder?: boolean;
}
interface DotSpec { cx: number; cy: number; r: number; tone: Tone }

/** بيانات ثابتة خارج المكوّن — مراجع مستقرة فلا تُعاد الحركات بلا سبب. */
const ART: Record<EmptyArtKind, { strokes: StrokeSpec[]; dots: DotSpec[] }> = {
  transactions: {
    strokes: [
      { d: 'M 30 16 L 66 16 L 66 72 L 60 68 L 54 72 L 48 68 L 42 72 L 36 68 L 30 72 Z', length: 193, tone: 'main', fill: 'soft' },
      { d: 'M 38 30 L 58 30', length: 21, tone: 'muted' },
      { d: 'M 38 40 L 52 40', length: 15, tone: 'muted' },
      { circle: { cx: 72, cy: 72, r: 8.5 }, length: 0, tone: 'accent', fill: 'card', stroke: false, occluder: true },
      { circle: { cx: 72, cy: 72, r: 8.5 }, length: 55, tone: 'accent', fill: 'goldSoft' },
      { d: 'M 72 67 L 72 77', length: 11, tone: 'accent' },
    ],
    dots: [],
  },
  debts: {
    strokes: [
      { d: 'M 48 24 L 48 74', length: 51, tone: 'main' },
      { d: 'M 26 30 L 70 30', length: 45, tone: 'main' },
      { d: 'M 34 74 L 62 74', length: 29, tone: 'muted' },
      { d: 'M 20 44 L 26 30 L 32 44', length: 32, tone: 'muted' },
      { d: 'M 18 44 A 8 8 0 0 0 34 44', length: 27, tone: 'accent' },
      { d: 'M 64 44 L 70 30 L 76 44', length: 32, tone: 'muted' },
      { d: 'M 62 44 A 8 8 0 0 0 78 44', length: 27, tone: 'accent' },
    ],
    dots: [{ cx: 48, cy: 20, r: 3, tone: 'accent' }],
  },
  savings: {
    strokes: [
      { circle: { cx: 44, cy: 54, r: 22 }, length: 140, tone: 'main' },
      { circle: { cx: 44, cy: 54, r: 13 }, length: 83, tone: 'muted' },
      { d: 'M 76 22 L 48 50', length: 41, tone: 'accent' },
      { d: 'M 66 24 L 76 22 L 74 32', length: 22, tone: 'accent' },
    ],
    dots: [{ cx: 44, cy: 54, r: 4, tone: 'accent' }],
  },
  reports: {
    strokes: [
      { d: 'M 24 18 L 24 74 L 78 74', length: 111, tone: 'muted' },
      { rect: { x: 34, y: 52, w: 9, h: 22, r: 3 }, length: 58, tone: 'main', fill: 'soft' },
      { rect: { x: 47, y: 40, w: 9, h: 34, r: 3 }, length: 82, tone: 'main', fill: 'soft' },
      { rect: { x: 60, y: 28, w: 9, h: 46, r: 3 }, length: 106, tone: 'main', fill: 'soft' },
    ],
    dots: [{ cx: 64.5, cy: 24, r: 3, tone: 'accent' }],
  },
};

/** خط/شكل واحد: رسم الخط ثم تلاشى التعبئة. عقد الاستقرار المبكر كـStaggerItem. */
function ArtStroke({ spec, index, ready, reduced, palette }: {
  spec: StrokeSpec; index: number; ready: boolean; reduced: boolean; palette: ArtPalette;
}) {
  const candidate = ready && !reduced;
  const hasFill = spec.fill !== undefined;
  const hasStroke = spec.stroke !== false;
  const instantFill = spec.occluder === true;
  const offset = useSharedValue(candidate && hasStroke ? spec.length : 0);
  const fillOpacity = useSharedValue(instantFill ? 1 : candidate ? 0 : hasFill ? 1 : 0);
  const startedRef = useRef(false);
  const settledEarlyRef = useRef(false);

  useLayoutEffect(() => {
    cancelAnimation(offset);
    cancelAnimation(fillOpacity);
    const settle = () => {
      offset.value = 0;
      fillOpacity.value = hasFill ? 1 : 0;
    };
    if (!ready) { settledEarlyRef.current = true; settle(); return undefined; }
    if (reduced) {
      if (startedRef.current) settledEarlyRef.current = true;
      settle();
      return undefined;
    }
    if (settledEarlyRef.current) { settle(); return undefined; }
    startedRef.current = true;
    const delay = index * motion.art.empty.step;
    if (hasStroke) {
      offset.value = spec.length;
      offset.value = withDelay(delay, withTiming(0, {
        duration: motion.art.empty.draw, easing: easeOutCubic, reduceMotion: ReduceMotion.System,
      }));
    }
    if (hasFill && !instantFill) {
      fillOpacity.value = 0;
      fillOpacity.value = withDelay(motion.art.empty.fillDelay + delay, withTiming(1, {
        duration: motion.art.empty.fillIn, easing: easeOutCubic, reduceMotion: ReduceMotion.System,
      }));
    }
    return () => { cancelAnimation(offset); cancelAnimation(fillOpacity); };
  }, [ready, reduced, spec, index, hasFill, hasStroke, instantFill, offset, fillOpacity]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: offset.value,
    fillOpacity: fillOpacity.value,
  }));
  const fillColor = spec.fill ? palette.fill[spec.fill] : 'none';
  const strokeColor = hasStroke ? palette[spec.tone] : undefined;
  const dash = hasStroke ? `${spec.length} ${spec.length}` : undefined;
  const common = {
    fill: fillColor,
    stroke: strokeColor,
    strokeWidth: motion.art.empty.stroke,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    strokeDasharray: dash,
    animatedProps,
  };
  if (spec.circle) {
    return <AnimatedCircle cx={spec.circle.cx} cy={spec.circle.cy} r={spec.circle.r} {...common} />;
  }
  if (spec.rect) {
    return (
      <AnimatedRect x={spec.rect.x} y={spec.rect.y} width={spec.rect.w}
        height={spec.rect.h} rx={spec.rect.r} {...common} />
    );
  }
  if (spec.d) return <AnimatedPath d={spec.d} {...common} />;
  return null;
}

/** نقطة صلبة تظهر بنابض البيت نفسه بعد الخطوط. */
function ArtDot({ dot, index, ready, reduced, color }: {
  dot: DotSpec; index: number; ready: boolean; reduced: boolean; color: string;
}) {
  const candidate = ready && !reduced;
  const radius = useSharedValue(candidate ? 0 : dot.r);
  const opacity = useSharedValue(candidate ? 0 : 1);
  const startedRef = useRef(false);
  const settledEarlyRef = useRef(false);

  useLayoutEffect(() => {
    cancelAnimation(radius);
    cancelAnimation(opacity);
    const settle = () => { radius.value = dot.r; opacity.value = 1; };
    if (!ready) { settledEarlyRef.current = true; settle(); return undefined; }
    if (reduced) {
      if (startedRef.current) settledEarlyRef.current = true;
      settle();
      return undefined;
    }
    if (settledEarlyRef.current) { settle(); return undefined; }
    startedRef.current = true;
    const delay = motion.art.empty.fillDelay + index * motion.art.empty.step;
    radius.value = 0;
    opacity.value = 0;
    radius.value = withDelay(delay, withSpring(dot.r, {
      ...motion.spring, reduceMotion: ReduceMotion.System,
    }));
    opacity.value = withDelay(delay, withTiming(1, {
      duration: motion.art.empty.fillIn, easing: easeOutCubic, reduceMotion: ReduceMotion.System,
    }));
    return () => { cancelAnimation(radius); cancelAnimation(opacity); };
  }, [ready, reduced, dot, index, radius, opacity]);

  const animatedProps = useAnimatedProps(() => ({ r: radius.value, opacity: opacity.value }));
  return <AnimatedCircle cx={dot.cx} cy={dot.cy} r={dot.r} fill={color} animatedProps={animatedProps} />;
}

export function EmptyStateArt({ kind, mode, size = motion.art.empty.box, style }: {
  kind: EmptyArtKind;
  mode: 'light' | 'dark';
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const ready = useMotionReady();
  const reduced = useReducedMotionSetting();
  const scheme = surfaceSchemes[mode];
  const palette = useMemo<ArtPalette>(() => ({
    main: scheme.link,
    muted: scheme.muted,
    accent: scheme.gold,
    fill: { soft: scheme.primarySoft, goldSoft: scheme.goldSoft, card: scheme.card },
  }), [scheme]);
  const art = ART[kind];
  return (
    <View pointerEvents="none"
      style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Svg width={size} height={size} viewBox="0 0 96 96"
        accessible={Platform.OS === 'web' ? undefined : false} aria-hidden>
        {art.strokes.map((spec, i) => (
          <ArtStroke key={i} spec={spec} index={i} ready={ready} reduced={reduced} palette={palette} />
        ))}
        {art.dots.map((dot, i) => (
          <ArtDot key={`dot-${i}`} dot={dot} index={art.strokes.length + i}
            ready={ready} reduced={reduced} color={palette[dot.tone]} />
        ))}
      </Svg>
    </View>
  );
}
