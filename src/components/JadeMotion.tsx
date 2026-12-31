// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, TextInput, View,
  type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { Easing, ReduceMotion, cancelAnimation, runOnJS, useAnimatedProps, useAnimatedStyle,
  useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { withinDeadline } from '../lib/startup-deadline';
import { LinearGradient } from 'expo-linear-gradient';
import { motion, warmDebt, elevationFor, jadeSurfaces, radius, typography, inkHero } from '../theme/design-tokens';
import { hapticPress } from '../lib/haptics';
import { TAB_ITEMS } from '../lib/tabs';

const Reduced = createContext(true);
const MotionReady = createContext(false);

/**
 * v4.6.1 — منحنى Flutter `Curves.easeOutCubic` لكل حركات withTiming في هذا الملف:
 * بداية سريعة ثم هبوط حريري (Hero Card · ScreenTransition · SplashExitOverlay ·
 * SettingsSectionCascade · SettingsUnfold · دوران السهم · العدّاد).
 */
const easeOutCubic = Easing.out(Easing.cubic);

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

function usePressScaleValue(still: boolean) {
  const scale = useSharedValue(1);
  useLayoutEffect(() => {
    if (still) {
      cancelAnimation(scale);
      scale.value = 1;
    }
    return () => cancelAnimation(scale);
  }, [scale, still]);
  return scale;
}

export function MotionPress({ style, children, ...props }: Omit<React.ComponentProps<typeof Pressable>,
  'style' | 'children' | 'onPressIn' | 'onPressOut'> & { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const reduced = useContext(Reduced);
  const disabled = props.disabled === true;
  const still = reduced || disabled;
  const scale = usePressScaleValue(still);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: still ? 1 : scale.value }] }));
  function press(value: number) {
    // النابض الموحّد من الرموز؛ لا قيم محلية. المعطّل لا يتحرك إطلاقاً.
    if (!still) scale.value = withSpring(value, motion.spring);
  }
  return <AnimatedPressable {...props} onPressIn={() => {
    press(motion.press.scale);
    // البند #8 — لمسة خفيفة (`ImpactFeedbackStyle.Light`)؛ بلا مفعول على الويب
    // ولا على العنصر المعطّل، ولا تمنع الإجراء إن فشلت.
    if (!disabled) hapticPress();
  }} onPressOut={() => press(1)}
    style={[style, animated]}>{children}</AnimatedPressable>;
}

/**
 * v4.6.1 — البند #8: «JadePressable» غلاف ضغط كامل الفيزياء.
 *
 * نفس فيزياء `MotionPress` (مقياس `motion.press.scale` بنابض `motion.spring` +
 * رجعة خفيفة) لكنه يقبل `style`/`children` كدالة تتلقى `{ pressed }` مثل
 * `Pressable` الأصلي. يُستخدم حيث يكون للعنصر حالة ضغط بصرية خاصة (ترويسات
 * أقسام الإعدادات). غلاف `Animated.View` بلا أي أنماط تخطيط فلا يتغيّر المقاس
 * أو الموضع بشبر واحد.
 */
export function JadePressable({ style, children, onPressIn, onPressOut, disabled, haptic = true, ...props }:
  Omit<React.ComponentProps<typeof Pressable>, 'style' | 'children' | 'onPressIn' | 'onPressOut'> & {
    style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
    children?: React.ReactNode | ((state: { pressed: boolean }) => React.ReactNode);
    onPressIn?: React.ComponentProps<typeof Pressable>['onPressIn'];
    onPressOut?: React.ComponentProps<typeof Pressable>['onPressOut'];
    /** false = بلا رجعة لمسية (للأزرار الصامتة). */
    haptic?: boolean;
  }) {
  const reduced = useReducedMotionSetting();
  const off = disabled === true;
  const still = reduced || off;
  const scale = usePressScaleValue(still);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: still ? 1 : scale.value }] }));
  function press(value: number) {
    if (!still) scale.value = withSpring(value, motion.spring);
  }
  return (
    <Animated.View style={animated}>
      <Pressable
        {...props}
        disabled={disabled}
        onPressIn={(event) => {
          press(motion.press.scale);
          if (haptic && !off) hapticPress();
          onPressIn?.(event);
        }}
        onPressOut={(event) => {
          press(1);
          onPressOut?.(event);
        }}
        style={style}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

/**
 * v4.6.1 — البند #8: غلاف مقياس الضغط المشترك (`PressScale`).
 *
 * يقرأ حالة الضغط من الأب (مثل `Pressable`'s render-prop) ويحرّك المقياس
 * 1 → `motion.press.scale` → 1 بنابض `motion.spring`. Reduce Motion: يبقى
 * المقياس 1 دائماً (بلا إزاحة أو ارتداد).
 */
export function PressScale({ pressed, disabled = false, style, children, testID }: React.PropsWithChildren<{
  pressed: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}>) {
  const reduced = useReducedMotionSetting();
  const scale = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(scale);
    scale.value = reduced || disabled ? 1 : withSpring(pressed ? motion.press.scale : 1, motion.spring);
    return () => cancelAnimation(scale);
  }, [pressed, disabled, reduced, scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: reduced || disabled ? 1 : scale.value }] }));
  return <Animated.View testID={testID} style={[style, animated]}>{children}</Animated.View>;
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

/** إزاحة انضغاط العنصر تحت البطاقة الرئيسية — من رموز الحركة الموحّدة. */
export const STAGGER_ENTRY_OFFSET = motion.stagger.offset;

/**
 * غلاف دخول متدرّج — v4.6.1 «Spring Cascade» (البندان #2 و#3):
 *
 * - `index === 0` هي **البطاقة الرئيسية**: تصعد من `motion.stagger.hero.offset`
 *   (16 → 0) بتلاشٍ `0 → 1` و**Timing** بمدة `motion.stagger.hero.duration`
 *   (200ms) مع `Easing.out(Easing.cubic)`.
 * - العناصر `1..motion.stagger.maxItems` (1..5) تنضغط على البطاقة الرئيسية:
 *   تبدأ من `motion.stagger.offset` (-6 → 0) وتنفتح بنابض `motion.springAccordion`
 *   (310/26/0.85) بتدرّج `motion.stagger.step` (18ms للعنصر).
 * - ما بعد ذلك يظهر فوراً بلا حركة. ولا يُعاد التدرّج ما دام العنصر في الجلسة
 *   نفسها (تبديل تبويب/إعادة تركيز/تحديث سعر لا تعيد الدخول).
 * - Reduce Motion (أو التفضيل غير المعروف): استقرار فوري بلا انتقال.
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
  const motionReady = useMotionReady();
  const session = useContext(StaggerSessionContext);
  // 0 = البطاقة الرئيسية، 1..maxItems = عناصر الانضغاط تحتها.
  const isHero = index === 0;
  const inRange = index >= 0 && index <= motion.stagger.maxItems;
  const startLift = isHero ? motion.stagger.hero.offset : motion.stagger.offset;
  const candidate = motionReady && !reduced && session !== null && inRange;
  const opacity = useSharedValue(candidate ? 0 : 1);
  const lift = useSharedValue(candidate ? startLift : 0);
  const claimRef = useRef<{ session: StaggerSession; delay: number | null } | null>(null);
  const settledByReduceRef = useRef<StaggerSession | null>(null);

  useLayoutEffect(() => {
    cancelAnimation(opacity);
    cancelAnimation(lift);
    // قبل انتهاء القراءة الأولى لتقليل الحركة: استقرار فوري بلا وميض إقلاع بارد.
    if (!motionReady) {
      if (session) settledByReduceRef.current = session;
      opacity.value = 1;
      lift.value = 0;
      return undefined;
    }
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
    lift.value = startLift;
    if (isHero) {
      // البند #2 — البطاقة الرئيسية: Timing 200ms + easeOutCubic، 16 → 0.
      opacity.value = withDelay(delay, withTiming(1, {
        duration: motion.stagger.hero.duration,
        easing: easeOutCubic,
        reduceMotion: ReduceMotion.System,
      }));
      lift.value = withDelay(delay, withTiming(0, {
        duration: motion.stagger.hero.duration,
        easing: easeOutCubic,
        reduceMotion: ReduceMotion.System,
      }));
    } else {
      // البند #3 — انضغاط نابضي: -6 → 0 بنابض springAccordion (310/26/0.85).
      opacity.value = withDelay(delay, withTiming(1, {
        duration: motion.duration.fast,
        easing: easeOutCubic,
        reduceMotion: ReduceMotion.System,
      }));
      lift.value = withDelay(delay, withSpring(0, {
        ...motion.springAccordion,
        reduceMotion: ReduceMotion.System,
      }));
    }
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(lift);
    };
  }, [motionReady, reduced, session, entryKey, index, inRange, isHero, startLift, opacity, lift]);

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

/** أنواع انتقال الشاشة: عام رأسي · محور مشترك أفقي (التبويبات) · عمق رأسي (الإعدادات). */
export type ScreenTransitionVariant = 'vertical' | 'sharedAxisX' | 'verticalDepth';

const TAB_ORDER: readonly string[] = TAB_ITEMS.map((item) => item.route);

/**
 * البند #6 — اتجاه المحور المشترك الأفقي: التبويب التالي = «للأمام».
 * في LTR يدخل المحتوى الجديد من اليمين (+18) وفي RTL من اليسار (-18) —
 * الإشارة تنعكس تلقائياً مع اتجاه اللغة. المسارات غير التبويبية = للأمام.
 */
export function sharedAxisShift(from: string, to: string, rtl: boolean): number {
  const a = TAB_ORDER.indexOf(from);
  const b = TAB_ORDER.indexOf(to);
  const forward = a === -1 || b === -1 || a === b ? true : b > a;
  return (forward ? 1 : -1) * (rtl ? -1 : 1) * motion.screen.sharedAxisOffset;
}

/**
 * غلاف انتقال الشاشة — v4.6.1:
 *
 * - `variant="vertical"` (الافتراضي، v4.6.0): تلاشٍ 0→1 وإزاحة رأسية
 *   `motion.screen.offset`→0 بمدة `motion.duration.base`.
 * - `variant="sharedAxisX"` (البند #6 — التبويبات الخمسة): إزاحة أفقية دلالية
 *   `motion.screen.sharedAxisOffset` (10dp، تُعكس في RTL) → 0 بمدة
 *   `motion.duration.sharedAxis` (200ms). الاتجاه من ترتيب التبويبات
 *   (الرئيسية → الحركات → الحسابات → الديون → التقارير) ومن `rtl`.
 * - `variant="verticalDepth"` (البند #7 — الإعدادات): إزاحة رأسية
 *   `motion.screen.verticalDepthOffset` (14 → 0) بمدة `motion.duration.settingsVertical`
 *   (200ms) + تلاشٍ.
 *
 * The Stack owns the fade for shared-axis and depth scenes. All variants stay
 * opaque on blur: the navigator may still be drawing the outgoing scene.
 * يلفّ الأبناء بمزوّد جلسة تدرّج مفتاحه المسار وفراغه هو التركيز،
 * فيُعاد التدرّج عند كل عودة بلا إعادة تركيب. تقليل الحركة: استقرار فوري بلا
 * انتقال، مع احترام التغيير الحي. الخصائص المتحرّكة `transform`/`opacity` فقط.
 */
export function ScreenTransition({ children, style, testID, variant = 'vertical', rtl = false }: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  variant?: ScreenTransitionVariant;
  /** اتجاه الواجهة (من لغة التطبيق فقط) — يعكس إشارة المحور المشترك الأفقي. */
  rtl?: boolean;
}): React.JSX.Element {
  const reduced = useReducedMotionSetting();
  const parentActive = useContext(StaggerActiveContext);
  const focusedRaw = useIsFocusedSafe();
  const pathname = usePathnameSafe() ?? '/';
  const isFocused = focusedRaw !== false;
  const animateIn = isFocused && !reduced;
  const horizontal = variant === 'sharedAxisX';
  const fadesContent = variant === 'vertical';
  const startOffset = variant === 'vertical'
    ? motion.screen.offset
    : variant === 'verticalDepth'
      ? motion.screen.verticalDepthOffset
      : motion.screen.sharedAxisOffset;
  const duration = variant === 'vertical'
    ? motion.duration.base
    : variant === 'verticalDepth'
      ? motion.duration.settingsVertical
      : motion.duration.sharedAxis;
  const opacity = useSharedValue(animateIn && fadesContent ? 0 : 1);
  const translateY = useSharedValue(animateIn && !horizontal ? startOffset : 0);
  const translateX = useSharedValue(animateIn && horizontal
    ? sharedAxisShift(pathname, pathname, rtl) : 0);
  const wasFocused = useRef(isFocused);
  const prevPathname = useRef(pathname);
  const mounted = useRef(false);

  useLayoutEffect(() => {
    const first = !mounted.current;
    mounted.current = true;
    const focusGained = isFocused && !wasFocused.current;
    const previousPath = prevPathname.current;
    const routeChanged = previousPath !== pathname;
    wasFocused.current = isFocused;
    prevPathname.current = pathname;
    if (isFocused && !reduced && !first && !focusGained && !routeChanged) return;
    cancelAnimation(opacity);
    cancelAnimation(translateY);
    cancelAnimation(translateX);
    if (!isFocused || reduced) {
      opacity.value = 1;
      translateY.value = 0;
      translateX.value = 0;
      return;
    }
    opacity.value = fadesContent ? 0 : 1;
    if (horizontal) {
      translateY.value = 0;
      translateX.value = sharedAxisShift(previousPath, pathname, rtl);
    } else {
      translateX.value = 0;
      translateY.value = startOffset;
    }
    if (fadesContent) {
      opacity.value = withTiming(1, {
        duration,
        easing: easeOutCubic,
        reduceMotion: ReduceMotion.System,
      });
    }
    if (horizontal) {
      translateX.value = withTiming(0, {
        duration,
        easing: easeOutCubic,
        reduceMotion: ReduceMotion.System,
      });
    } else {
      translateY.value = withTiming(0, {
        duration,
        easing: easeOutCubic,
        reduceMotion: ReduceMotion.System,
      });
    }
  }, [isFocused, reduced, pathname, rtl, horizontal, fadesContent, startOffset, duration, opacity, translateX, translateY]);

  useLayoutEffect(() => () => {
    cancelAnimation(opacity);
    cancelAnimation(translateY);
    cancelAnimation(translateX);
  }, [opacity, translateY, translateX]);

  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: horizontal
      ? [{ translateX: translateX.value }]
      : [{ translateY: translateY.value }],
  }));
  return (
    <StaggerSessionProvider sessionKey={pathname} active={isFocused && parentActive}>
      <Animated.View testID={testID} style={[style, animated]}>{children}</Animated.View>
    </StaggerSessionProvider>
  );
}

/* ------------------------------------------------------------------ *
 * v4.6.1 — البند #1: تلاشي شاشة البداية (Scale + Opacity / Timing)
 * ------------------------------------------------------------------ */

/**
 * طبقة خروج شاشة البداية: توسّع شعاعي من الداخل للخارج
 * (`scale: 1 → motion.splash.exitScale` أي 1.12) مع تلاشٍ `1 → 0` خلال
 * `motion.duration.splashExit` (240ms). عند اكتمال التلاشي يُنادى `onExited`
 * مرة واحدة على خيط JS كي يُفكَّك الغلاف.
 *
 * Reduce Motion: تلاشٍ فوري بلا تكبير (لا `transform`). الحالة الابتدائية ثابتة
 * `opacity: 1, scale: 1`، ولا تُقرأ/تُكتب أي `sharedValue.value` أثناء التصيير.
 * العنصر `pointerEvents="none"` ولا يغيّر التخطيط إطلاقاً — يلفّ محتوى الـSplash.
 */
export function SplashExitOverlay({ exiting, onExited, style, children, testID }: {
  exiting: boolean;
  onExited?: () => void;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  testID?: string;
}) {
  const reduced = useReducedMotionSetting();
  const opacity = useSharedValue(1);
  const scale = useSharedValue(1);
  const doneRef = useRef(false);
  const onExitedRef = useRef(onExited);
  useLayoutEffect(() => { onExitedRef.current = onExited; }, [onExited]);
  const handleFinish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    onExitedRef.current?.();
  }, []);

  useLayoutEffect(() => {
    cancelAnimation(opacity);
    cancelAnimation(scale);
    if (!exiting) {
      doneRef.current = false;
      opacity.value = 1;
      scale.value = 1;
      return undefined;
    }
    if (doneRef.current) return undefined;
    if (reduced) {
      // تقليل الحركة: اختفاء فوري بلا تكبير ولا انتقال.
      opacity.value = 0;
      scale.value = 1;
      handleFinish();
      return undefined;
    }
    opacity.value = withTiming(0, {
      duration: motion.duration.splashExit,
      easing: easeOutCubic,
      reduceMotion: ReduceMotion.System,
    }, (completed) => {
      'worklet';
      if (completed) runOnJS(handleFinish)();
    });
    scale.value = withTiming(motion.splash.exitScale, {
      duration: motion.duration.splashExit,
      easing: easeOutCubic,
      reduceMotion: ReduceMotion.System,
    });
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(scale);
    };
  }, [exiting, reduced, opacity, scale, handleFinish]);

  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: reduced ? 1 : scale.value }],
  }));
  return (
    <Animated.View testID={testID} pointerEvents="none" style={[style, animated]}>
      {children}
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ *
 * v4.6.1 — البندان #4/#5: أقسام الإعدادات وانسدال الخيارات
 * ------------------------------------------------------------------ */

/**
 * البند #4 — صعود قسم إعدادات: `translateY` من `motion.settings.sectionOffset`
 * (22 → 0) بنابض `motion.springSettings` (320/28/0.85) وتلاشٍ `0 → 1` بـTiming
 * (200ms) مع `Easing.out(Easing.cubic)`، بتدرّج `motion.settings.step` (35ms)
 * حسب `index`. Reduce Motion: استقرار فوري.
 */
export function SettingsSectionCascade({ index, children, style, testID }: React.PropsWithChildren<{
  index: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}>) {
  const reduced = useReducedMotionSetting();
  const motionReady = useMotionReady();
  const opacity = useSharedValue(motionReady && !reduced ? 0 : 1);
  const lift = useSharedValue(motionReady && !reduced ? motion.settings.sectionOffset : 0);
  const startedRef = useRef(false);
  const settledByReduceRef = useRef(false);

  useLayoutEffect(() => {
    cancelAnimation(opacity);
    cancelAnimation(lift);
    // قبل انتهاء القراءة الأولى لتقليل الحركة: استقرار فوري بلا وميض إقلاع بارد.
    if (!motionReady) {
      settledByReduceRef.current = true;
      opacity.value = 1;
      lift.value = 0;
      return undefined;
    }
    if (reduced) {
      if (startedRef.current) settledByReduceRef.current = true;
      opacity.value = 1;
      lift.value = 0;
      return undefined;
    }
    if (settledByReduceRef.current) {
      opacity.value = 1;
      lift.value = 0;
      return undefined;
    }
    startedRef.current = true;
    const delay = Math.max(0, index) * motion.settings.step;
    opacity.value = 0;
    lift.value = motion.settings.sectionOffset;
    opacity.value = withDelay(delay, withTiming(1, {
      duration: motion.duration.settingsVertical,
      easing: easeOutCubic,
      reduceMotion: ReduceMotion.System,
    }));
    lift.value = withDelay(delay, withSpring(0, {
      ...motion.springSettings,
      reduceMotion: ReduceMotion.System,
    }));
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(lift);
    };
  }, [motionReady, reduced, index, opacity, lift]);

  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: lift.value }],
  }));
  return <Animated.View testID={testID} style={[style, animated]}>{children}</Animated.View>;
}

/**
 * البند #5 — انسدال خيارات قسم من الأعلى للأسفل: `translateY` من
 * `motion.settings.unfoldOffset` (-8 → 0) وتلاشٍ `0 → 1` بـTiming لمدة
 * `motion.settings.unfoldDuration` (190ms) مع `Easing.out(Easing.cubic)`.
 * يُركَّب المحتوى فقط عند الفتح (كما كان): الطيّ يفكّكه فوراً بلا حركة خروج.
 * Reduce Motion: استقرار فوري.
 */
export function SettingsUnfold({ children, style, testID }: React.PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  testID?: string;
}>) {
  const reduced = useReducedMotionSetting();
  const opacity = useSharedValue(reduced ? 1 : 0);
  const lift = useSharedValue(reduced ? 0 : motion.settings.unfoldOffset);

  useLayoutEffect(() => {
    cancelAnimation(opacity);
    cancelAnimation(lift);
    if (reduced) {
      opacity.value = 1;
      lift.value = 0;
      return undefined;
    }
    opacity.value = 0;
    lift.value = motion.settings.unfoldOffset;
    opacity.value = withTiming(1, {
      duration: motion.settings.unfoldDuration,
      easing: easeOutCubic,
      reduceMotion: ReduceMotion.System,
    });
    lift.value = withTiming(0, {
      duration: motion.settings.unfoldDuration,
      easing: easeOutCubic,
      reduceMotion: ReduceMotion.System,
    });
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(lift);
    };
  }, [reduced, opacity, lift]);

  const animated = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: lift.value }],
  }));
  return <Animated.View testID={testID} style={[style, animated]}>{children}</Animated.View>;
}

/**
 * البند #5 — دوران سهم القسم: 0° (مغلق) → `motion.settings.chevronRotation`
 * (180°، مفتوح) بـTiming لمدة `motion.settings.unfoldDuration` (190ms) مع
 * `Easing.out(Easing.cubic)` — يتزامن مع انسدال الخيارات. اللفّ حول مركز الأيقونة
 * نفسه بلا تغيير في المكان أو الحجم. Reduce Motion: قفزة فورية للزاوية.
 */
export function SettingsUnfoldChevron({ expanded, children, style, testID }: React.PropsWithChildren<{
  expanded: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}>) {
  const reduced = useReducedMotionSetting();
  const rotation = useSharedValue(expanded ? 1 : 0);

  useLayoutEffect(() => {
    cancelAnimation(rotation);
    rotation.value = reduced
      ? (expanded ? 1 : 0)
      : withTiming(expanded ? 1 : 0, {
        duration: motion.settings.unfoldDuration,
        easing: easeOutCubic,
        reduceMotion: ReduceMotion.System,
      });
    return () => {
      cancelAnimation(rotation);
    };
  }, [expanded, reduced, rotation]);

  const animated = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value * motion.settings.chevronRotation}deg` }],
  }));
  return <Animated.View testID={testID} style={[style, animated]}>{children}</Animated.View>;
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
      easing: easeOutCubic,
      reduceMotion: ReduceMotion.System,
    });
    return () => {
      cancelAnimation(current);
    };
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
      style={[StyleSheet.absoluteFill, { padding: 0, fontFamily: typography.fontFamily.mono,
        fontVariant: ['tabular-nums'], writingDirection: 'ltr' }, style, rolling]} />
  </View>;
}
