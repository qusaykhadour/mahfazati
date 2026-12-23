// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
 * v4.6.0 / M2 — Stagger 45ms (أول 8 عناصر فقط، جلسة فتح لكل مسار/تركيز)
 * ------------------------------------------------------------------ */

interface StaggerSession {
  claim(key: string): boolean;
}

const StaggerSessionContext = createContext<StaggerSession | null>(null);
/** هل مزوّد الجلسة الأب نشِط؟ (يمنع تسجيل العناصر تحت غطاء القفل.) */
const StaggerActiveContext = createContext(true);

/**
 * جلسة ادّعاء جديدة تُبنى تلقائياً عند تغيّر `sessionKey` أو عند انتقال
 * `active` من false إلى true. لا تُقرأ/تُكتب أي حالة مشتركة أثناء التصيير.
 */
export function StaggerSessionProvider({ sessionKey, active = true, children }: React.PropsWithChildren<{
  sessionKey: string;
  /** false أثناء غطاء القفل/ومضة الفتح: لا تسجيل ولا حركة قبل كشف المحتوى فعلاً. */
  active?: boolean;
}>) {
  const session = useMemo<StaggerSession | null>(() => {
    if (!active) return null;
    const seen = new Set<string>();
    const record = {
      sessionKey,
      claim(key: string) {
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      },
    };
    return record;
  }, [sessionKey, active]);
  return (
    <StaggerActiveContext.Provider value={active}>
      <StaggerSessionContext.Provider value={session}>{children}</StaggerSessionContext.Provider>
    </StaggerActiveContext.Provider>
  );
}

/** أقصى إزاحة رأسية لدخول العنصر — من رموز الحركة الموحّدة. */
export const STAGGER_ENTRY_OFFSET = motion.stagger.offset;

/**
 * غلاف دخول متدرّج: تلاشٍ `motion.duration.fast` + إزاحة رأسية `motion.stagger.offset`
 * بنابض `motion.stagger.spring`. يتخطى العنصرُ التدرّج كلياً إذا كان `index` خارج
 * أول `motion.stagger.maxItems`، أو إذا رآه المستخدم سابقاً في جلسة الفتح نفسها،
 * أو إذا كان تقليل الحركة مفعّلاً (وصول فوري بلا انتقال).
 *
 * آمن مع Strict Mode: الادّعاء والحركة يحدثان داخل تأثير التخطيط فقط، ولا تُقرأ
 * أو تُكتب `sharedValue.value` أثناء التصيير؛ القيم الابتدائية تُحسب من منطق نقي.
 */
export function StaggerItem({ entryKey, index, style, children }: React.PropsWithChildren<{
  entryKey: string;
  index: number;
  style?: StyleProp<ViewStyle>;
}>) {
  const reduced = useReducedMotionSetting();
  const session = useContext(StaggerSessionContext);
  const inRange = index >= 0 && index < motion.stagger.maxItems;
  const candidate = !reduced && session !== null && inRange;
  const opacity = useSharedValue(candidate ? 0 : 1);
  const lift = useSharedValue(candidate ? motion.stagger.offset : 0);
  const claimRef = useRef<{ session: StaggerSession; delay: number | null } | null>(null);
  const settledByReduceRef = useRef<StaggerSession | null>(null);

  useLayoutEffect(() => {
    cancelAnimation(opacity);
    cancelAnimation(lift);
    if (reduced || !session) {
      // عند إيقاف الحركة بعد بدء الادّعاء: استقرّ نهائياً ولا تُعِد الحركة عند إلغاء التفضيل.
      if (reduced && session && claimRef.current?.session === session) {
        settledByReduceRef.current = session;
      }
      opacity.value = 1;
      lift.value = 0;
      return undefined;
    }
    if (settledByReduceRef.current === session) {
      opacity.value = 1;
      lift.value = 0;
      return undefined;
    }
    let info = claimRef.current;
    if (!info || info.session !== session) {
      info = (!inRange || !session.claim(entryKey))
        ? { session, delay: null }
        : { session, delay: index * motion.stagger.step };
      claimRef.current = info;
    }
    if (info.delay === null) {
      opacity.value = 1;
      lift.value = 0;
      return undefined;
    }
    const delay = info.delay;
    opacity.value = 0;
    lift.value = motion.stagger.offset;
    opacity.value = withDelay(delay, withTiming(1, {
      duration: motion.duration.fast,
      reduceMotion: ReduceMotion.System,
    }));
    lift.value = withDelay(delay, withSpring(0, {
      ...motion.stagger.spring,
      reduceMotion: ReduceMotion.System,
    }));
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(lift);
    };
  }, [reduced, session, entryKey, index, inRange, opacity, lift]);

  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: lift.value }],
  }));
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

/* ------------------------------------------------------------------ *
 * v4.6.0 — انتقال الشاشة عند التركيز/العودة إلى التبويب
 * ------------------------------------------------------------------ */

type RouterHooks = { useIsFocused?: () => boolean; usePathname?: () => string };
let routerHooks: RouterHooks | null = null;
try {
  // تحميل متسامح: بعض اختبارات الوحدة لا تحاكي expo-router (تحميله الحقيقي يتطلب أصولاً أصلية).
  routerHooks = require('expo-router') as RouterHooks;
} catch {
  routerHooks = null;
}
const fallbackIsFocused = () => true;
const fallbackPathname = () => '/';
const useIsFocusedSafe: () => boolean = routerHooks?.useIsFocused ?? fallbackIsFocused;
const usePathnameSafe: () => string = routerHooks?.usePathname ?? fallbackPathname;

/**
 * غلاف انتقال الشاشة: تلاشٍ 0→1 وإزاحة رأسية `motion.screen.offset`→0 بمدة
 * `motion.duration.base` عند كل اكتساب تركيز (بما فيه العودة إلى تبويب)، ويعيد
 * الضبط إلى الحالة المخفية عند فقد التركيز. يلفّ الأبناء بمزوّد جلسة تدرّج
 * مفتاحه المسار وفراغه هو التركيز، فيُعاد التدرّج عند كل عودة بلا إعادة تركيب.
 * تقليل الحركة: استقرار فوري بلا انتقال، مع احترام التغيير الحي.
 */
export function ScreenTransition({ children, style, testID }: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}): React.JSX.Element {
  const reduced = useReducedMotionSetting();
  const parentActive = useContext(StaggerActiveContext);
  const focusedRaw = useIsFocusedSafe();
  const pathname = usePathnameSafe() ?? '/';
  const isFocused = focusedRaw !== false;
  const animateIn = isFocused && !reduced;
  const opacity = useSharedValue(animateIn ? 0 : 1);
  const translateY = useSharedValue(animateIn ? motion.screen.offset : 0);
  const wasFocused = useRef(isFocused);
  const prevPathname = useRef(pathname);
  const mounted = useRef(false);

  useLayoutEffect(() => {
    const first = !mounted.current;
    mounted.current = true;
    const focusGained = isFocused && !wasFocused.current;
    const routeChanged = prevPathname.current !== pathname;
    wasFocused.current = isFocused;
    prevPathname.current = pathname;
    cancelAnimation(opacity);
    cancelAnimation(translateY);
    if (!isFocused) {
      opacity.value = 0;
      translateY.value = motion.screen.offset;
      return;
    }
    if (reduced) {
      opacity.value = 1;
      translateY.value = 0;
      return;
    }
    if (!first && !focusGained && !routeChanged) return;
    opacity.value = 0;
    translateY.value = motion.screen.offset;
    opacity.value = withTiming(1, {
      duration: motion.duration.base,
      reduceMotion: ReduceMotion.System,
    });
    translateY.value = withTiming(0, {
      duration: motion.duration.base,
      reduceMotion: ReduceMotion.System,
    });
  }, [isFocused, reduced, pathname, opacity, translateY]);

  useLayoutEffect(() => () => {
    cancelAnimation(opacity);
    cancelAnimation(translateY);
  }, [opacity, translateY]);

  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));
  return (
    <StaggerSessionProvider sessionKey={pathname} active={isFocused && parentActive}>
      <Animated.View testID={testID} style={[style, animated]}>{children}</Animated.View>
    </StaggerSessionProvider>
  );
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
