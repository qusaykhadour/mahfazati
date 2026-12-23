// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, TextInput, View,
  type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, cancelAnimation, useAnimatedProps, useAnimatedStyle,
  useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { withinDeadline } from '../lib/startup-deadline';
import { LinearGradient } from 'expo-linear-gradient';
import { motion, warmDebt, elevationFor, jadeSurfaces, radius, typography, inkHero } from '../theme/design-tokens';

const Reduced = createContext(true);
const MotionReady = createContext(false);

/** يقرأ تفضيل تقليل الحركة الحي من MotionProvider (الافتراضي مخفّض حتى وصول القراءة). */
export function useReducedMotionSetting(): boolean {
  return useContext(Reduced);
}
/** هل انتهت القراءة الأولى لتفضيل النظام؟ (قبلها لا تُبني قرارات دخول مؤجّلة). */
export function useMotionReady(): boolean {
  return useContext(MotionReady);
}
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const NumberInput = Animated.createAnimatedComponent(TextInput);

export function MotionProvider({ children }: React.PropsWithChildren) {
  const [reduced, setReduced] = useState(true);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let mounted = true;
    let changed = false;
    let sub: { remove(): void } | undefined;
    try {
      sub = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
        changed = true;
        if (mounted) { setReduced(value); setReady(true); }
      });
    } catch { /* The one-time query can still succeed. */ }
    void withinDeadline(() => AccessibilityInfo.isReduceMotionEnabled(), 1000)
      .then(value => { if (mounted) { if (!changed) setReduced(value); setReady(true); } })
      .catch(() => { /* Keep motion disabled when accessibility is unavailable. */ if (mounted) setReady(true); });
    return () => {
      mounted = false;
      try { sub?.remove(); } catch { /* Native listener already detached. */ }
    };
  }, []);
  return <Reduced.Provider value={reduced}><MotionReady.Provider value={ready}>{children}</MotionReady.Provider></Reduced.Provider>;
}

export function MotionPress({ style, children, ...props }: Omit<React.ComponentProps<typeof Pressable>,
  'style' | 'children' | 'onPressIn' | 'onPressOut'> & { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const reduced = useContext(Reduced);
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: reduced ? 1 : scale.value }] }));
  const disabled = props.disabled === true;
  function press(value: number) {
    // النابض الموحّد من الرموز؛ لا قيم محلية. المعطّل لا يتحرك إطلاقاً.
    scale.value = reduced || disabled ? 1 : withSpring(value, { ...motion.spring,
      reduceMotion: ReduceMotion.System });
  }
  return <AnimatedPressable {...props} onPressIn={() => press(motion.press.scale)} onPressOut={() => press(1)}
    style={[style, animated]}>{children}</AnimatedPressable>;
}

/* ------------------------------------------------------------------ *
 * v4.6.0 / M2 — Stagger 35ms (أول 8 عناصر فقط، دخول أول لكل جلسة فتح)
 * ------------------------------------------------------------------ */

interface StaggerSession {
  claim(key: string): boolean;
}

const StaggerSessionContext = createContext<StaggerSession | null>(null);

/**
 * يعيش فوق `Stack` (داخل `LockGate`) فيبقى عبر تبديل التبويبات وإعادة التركيب،
 * ويُصفَّر عند القفل أو تبديل المساحة لأن المفتاح يتغيّر. العنصر يُسجّل نفسه مرة
 * واحدة في الجلسة، فلا يتكرر التدرّج عند العودة إلى التبويب أو تحديث السعر.
 */
export function StaggerSessionProvider({ sessionKey, active = true, children }: React.PropsWithChildren<{
  sessionKey: string;
  /** false أثناء غطاء القفل/ومضة الفتح: لا تسجيل ولا حركة قبل كشف المحتوى فعلاً. */
  active?: boolean;
}>) {
  const sessionRef = useRef<{ key: string; seen: Set<string>; wasActive: boolean }>({
    key: sessionKey, seen: new Set<string>(), wasActive: false,
  });
  if (sessionRef.current.key !== sessionKey) {
    sessionRef.current = { key: sessionKey, seen: new Set<string>(), wasActive: false };
  }
  if (active && !sessionRef.current.wasActive) {
    // جلسة كشف جديدة (بعد القفل/الفتح أو تبديل المساحة): الكل يعود مرشّحاً للدخول.
    sessionRef.current = { key: sessionKey, seen: new Set<string>(), wasActive: true };
  }
  if (!active) sessionRef.current.wasActive = false;
  const session = sessionRef.current;
  const value = useMemo<StaggerSession | null>(() => active ? {
    claim(key: string) {
      if (session.seen.has(key)) return false;
      session.seen.add(key);
      return true;
    },
  } : null, [session, active]);
  return <StaggerSessionContext.Provider value={value}>{children}</StaggerSessionContext.Provider>;
}

/** أقصى إزاحة رأسية لدخول العنصر — ≤ 12dp وفق §4.2. */
export const STAGGER_ENTRY_OFFSET = 12;

/**
 * غلاف دخول متدرّج: تلاشٍ `motion.duration.fast` + إزاحة رأسية 12dp بنابض
 * `motion.spring`. يتخطى العنصرُ التدرّج كلياً إذا كان `index` خارج أول
 * `motion.stagger.maxItems`، أو إذا رآه المستخدم سابقاً في جلسة الفتح نفسها،
 * أو إذا كان تقليل الحركة مفعّلاً (وصول فوري بلا انتقال).
 */
export function StaggerItem({ entryKey, index, style, children }: React.PropsWithChildren<{
  entryKey: string;
  index: number;
  style?: StyleProp<ViewStyle>;
}>) {
  const reduced = useReducedMotionSetting();
  const session = useContext(StaggerSessionContext);
  const claimedFor = useRef<StaggerSession | null>(null);
  const [claimedDelay, setClaimedDelay] = useState<number | null>(null);
  const sessionChanged = claimedFor.current !== null && claimedFor.current !== session;
  if (sessionChanged) claimedFor.current = null;
  const resetting = sessionChanged || session === null;
  const previousDelay = resetting ? null : claimedDelay;
  if (resetting && claimedDelay !== null) setClaimedDelay(null);
  let activeDelay = previousDelay;
  if (
    activeDelay === null &&
    claimedFor.current !== session &&
    !reduced &&
    session &&
    index >= 0 &&
    index < motion.stagger.maxItems
  ) {
    claimedFor.current = session;
    if (session.claim(entryKey)) activeDelay = index * motion.stagger.step;
  }
  if (activeDelay !== previousDelay) setClaimedDelay(activeDelay);
  const animate = activeDelay !== null && !reduced;
  const opacity = useSharedValue(animate ? 0 : 1);
  const lift = useSharedValue(animate ? STAGGER_ENTRY_OFFSET : 0);

  useEffect(() => {
    if (!animate || activeDelay === null) {
      opacity.value = 1;
      lift.value = 0;
      return;
    }
    opacity.value = 0;
    lift.value = STAGGER_ENTRY_OFFSET;
    opacity.value = withDelay(activeDelay, withTiming(1, {
      duration: motion.duration.fast,
      reduceMotion: ReduceMotion.System,
    }));
    lift.value = withDelay(activeDelay, withSpring(0, { ...motion.spring, reduceMotion: ReduceMotion.System }));
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(lift);
    };
  }, [animate, activeDelay, opacity, lift, session]);

  // عند تفعيل تقليل الحركة أثناء الانتظار: استقرّ فوراً ولا تعد الحركة عند إلغائه.
  useEffect(() => {
    if (reduced && claimedDelay !== null) {
      opacity.value = 1;
      lift.value = 0;
      claimedFor.current = session;
      setClaimedDelay(null);
    }
  }, [reduced, claimedDelay, opacity, lift, session]);

  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: lift.value }],
  }));
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

export function JadeCard({ mode, children, style, hero, warm, selected }: React.PropsWithChildren<{
  mode: 'light' | 'dark'; style?: StyleProp<ViewStyle>; hero?: boolean; warm?: boolean; selected?: boolean;
}>) {
  const palette = jadeSurfaces[mode];
  // v4.6.0 / M4 — سطح حبري موحّد بلا أي تدرّج داخلي أو مستطيل زخرفي مقصوص.
  // التوهج الزمردي محيطي فقط: حدود شفافة + ظل خارجي خفيف (motion.emeraldGlow).
  const heroSurface = warm ? warmDebt.hero[0] : inkHero.surface;
  const heroEdge = `${motion.emeraldGlow}${mode === 'dark' ? '59' : '47'}`;
  const heroShadow = warm ? warmDebt.edge : motion.emeraldGlow;
  return <Animated.View style={[{ padding: hero ? 20 : 16, backgroundColor: hero ? heroSurface : palette.card[1] }, style,
    !hero && elevationFor(mode), hero ? {
      shadowColor: heroShadow,
      shadowOpacity: warm ? 0.22 : mode === 'dark' ? 0.22 : 0.14,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 0 },
      elevation: 5,
    } : null, {
    overflow: 'hidden', borderRadius: hero ? motion.radius.card : radius.cardLarge, borderWidth: 1,
    borderColor: warm ? warmDebt.edge : hero ? heroEdge : selected ? palette.label : palette.edge,
  }]}>
    {/* البطاقات العادية وحدها تحتفظ بتدرّج الأسطح الفاتح؛ بطاقات الرصيد سطح واحد صافٍ. */}
    {!hero && <LinearGradient pointerEvents="none" colors={warm ? warmDebt.hero : palette.card}
      start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.85 }} style={StyleSheet.absoluteFill} />}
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
export function BalanceCounter({ amount, decimals, style, children, hidden }: React.PropsWithChildren<{
  amount: number; decimals: number; style: StyleProp<TextStyle>; hidden?: boolean;
}>) {
  const reduced = useContext(Reduced);
  // §6: الإخفاء يسبق أي فرع رقمي — لا استيفاء ولا قيمة مخفية تحت طبقة.
  if (hidden) return <>{children}</>;
  if (reduced || Platform.OS === 'web' || !Number.isSafeInteger(amount)) return <>{children}</>;
  return <RollingAmount amount={amount} decimals={decimals} style={style}>{children}</RollingAmount>;
}

function RollingAmount({ amount, decimals, style, children }: React.PropsWithChildren<{
  amount: number; decimals: number; style: StyleProp<TextStyle>;
}>) {
  const current = useSharedValue(0);
  useEffect(() => {
    current.value = withTiming(amount, {
      duration: motion.duration.slow,
      reduceMotion: ReduceMotion.System,
    });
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
