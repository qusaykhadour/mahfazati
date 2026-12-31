// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { motion } from '../theme/design-tokens';

/**
 * v4.6.0 / M2 — كبسولة التنقل النشطة المنزلقة.
 *
 * الحالة (المستطيل الحالي + آخر تخطيط) تعيش في مزوّد ثابت فوق `Stack` داخل
 * `LockGate`، فلا تنقطع الحركة عند إعادة تركيب شريط كل وجهة. المزوّد يُصفَّر عند
 * القفل أو تبديل المساحة (تغيّر `sessionKey`) فتُثبَّت الكبسولة فوراً في أول قياس.
 *
 * القياس من `onLayout` الفعلي لكل عنصر (نسبة إلى حاوية واحدة) — بلا إحداثيات
 * مكتوبة ولا قلب اتجاه ثانٍ: في RTL تُعطينا القياسات موضع البداية يميناً تلقائياً.
 */

export interface CapsuleRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NavCapsuleStore {
  x: SharedValue<number>;
  y: SharedValue<number>;
  width: SharedValue<number>;
  height: SharedValue<number>;
  opacity: SharedValue<number>;
  placed: boolean;
  signature: string;
  routeKey: string;
  target: CapsuleRect | null;
  /** جلسة الكبسولة (فتح/قفل/تبديل مساحة) — تغيّرها يُنشئ مخزنًا جديدًا فيُثبّت أول قياس. */
  sessionKey: string;
}

export function useCreateNavCapsuleStore(sessionKey = ''): NavCapsuleStore {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const width = useSharedValue(0);
  const height = useSharedValue(0);
  const opacity = useSharedValue(0);
  return useMemo<NavCapsuleStore>(() => ({
    x, y, width, height, opacity,
    placed: false,
    signature: '',
    routeKey: '',
    target: null,
    sessionKey,
  }), [x, y, width, height, opacity, sessionKey]);
}

const NavCapsuleContext = createContext<NavCapsuleStore | null>(null);

export function NavCapsuleProvider({ sessionKey, children }: React.PropsWithChildren<{ sessionKey: string }>) {
  // v4.6.0 / M4 — لا قراءة/كتابة لأي sharedValue أثناء التصيير.
  // تغيّر sessionKey يعيد إنشاء المخزن (placed=false) فتُثبّت أول قياس داخل useEffect.
  const store = useCreateNavCapsuleStore(sessionKey);
  return <NavCapsuleContext.Provider value={store}>{children}</NavCapsuleContext.Provider>;
}

/** يستعمل المزوّد الثابت إن وُجد، وإلا مخزنًا محلياً (شاشات تُركَّب وحدها في الاختبارات). */
export function useNavCapsuleStore(): NavCapsuleStore {
  const provided = useContext(NavCapsuleContext);
  const local = useCreateNavCapsuleStore();
  return provided ?? local;
}

function sameRect(a: CapsuleRect | null, b: CapsuleRect): boolean {
  return !!a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

const noRects: Record<string, CapsuleRect> = {};

/** Pair native events to the generation that mounted their measuring views. */
export function useNavCapsuleMeasurements(signature: string) {
  const generation = useMemo(() => ({ signature }), [signature]);
  const current = useRef<typeof generation | null>(null);
  const [measured, setMeasured] = useState<{ generation: typeof generation; rects: Record<string, CapsuleRect> }>();
  useLayoutEffect(() => {
    current.current = generation;
    return () => { current.current = null; };
  }, [generation]);
  const onItemLayout = useCallback((route: string, event: LayoutChangeEvent) => {
    if (current.current !== generation) return;
    const { x, y, width, height } = event.nativeEvent.layout;
    if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return;
    const rect = { x, y, width, height };
    setMeasured(previous => {
      const rects = previous?.generation === generation ? previous.rects : noRects;
      if (sameRect(rects[route] ?? null, rect)) return previous;
      return { generation, rects: { ...rects, [route]: rect } };
    });
  }, [generation]);
  return { rects: measured?.generation === generation ? measured.rects : noRects, onItemLayout };
}

/**
 * يقود الانتقال بين مستطيلات العناصر: أول قياس فوري، ثم نابض `motion.spring`
 * من الموضع الجاري إلى الهدف. تغيّر اللغة/الأبعاد/نمط الشريط (signature) أو
 * تقليل الحركة = إلغاء فوري وتثبيت على الهدف. النقر المتكرر لا يغيّر الوجهة.
 */
export function useNavCapsuleTransition(store: NavCapsuleStore, params: {
  activeKey: string;
  rects: Record<string, CapsuleRect>;
  signature: string;
  reduced: boolean;
  enabled?: boolean;
}): void {
  const { activeKey, rects, signature, reduced, enabled = true } = params;
  useEffect(() => {
    if (!enabled) return;
    const hide = (resetPlacement: boolean) => {
      cancelAnimation(store.x);
      cancelAnimation(store.y);
      cancelAnimation(store.width);
      cancelAnimation(store.height);
      store.opacity.value = 0;
      if (resetPlacement) {
        store.signature = signature;
        store.placed = false;
        store.target = null;
      }
    };
    if (!activeKey) {
      hide(true);
      return;
    }
    const target = rects[activeKey];
    if (!target) {
      hide(store.signature !== signature);
      return;
    }
    const snap = reduced || !store.placed || store.signature !== signature;
    if (snap) {
      cancelAnimation(store.x);
      cancelAnimation(store.y);
      cancelAnimation(store.width);
      cancelAnimation(store.height);
      store.x.value = target.x;
      store.y.value = target.y;
      store.width.value = target.width;
      store.height.value = target.height;
    } else if (store.routeKey !== activeKey || !sameRect(store.target, target)) {
      // نابض الرموز كما هو — بلا أي مدة زمنية أو قيم محلية.
      store.x.value = withSpring(target.x, motion.spring);
      store.y.value = withSpring(target.y, motion.spring);
      store.width.value = withSpring(target.width, motion.spring);
      store.height.value = withSpring(target.height, motion.spring);
    }
    store.placed = true;
    store.signature = signature;
    store.routeKey = activeKey;
    store.target = target;
    store.opacity.value = 1;
  }, [activeKey, rects, signature, reduced, enabled, store]);
}

export function useNavCapsuleStyle(store: NavCapsuleStore) {
  return useAnimatedStyle(() => ({
    opacity: store.opacity.value,
    width: store.width.value,
    height: store.height.value,
    transform: [{ translateX: store.x.value }, { translateY: store.y.value }],
  }));
}

/** Props مشتركة لعنصر الكبسولة: خلفية الكبسولة من الثيم، بلا اعتراض للمس. */
export function capsuleBaseStyle(backgroundColor: string, borderColor?: string) {
  return {
    position: 'absolute' as const,
    left: 0,
    top: 0,
    borderRadius: 999,
    backgroundColor,
    ...(borderColor ? { borderWidth: 1, borderColor } : null),
    zIndex: 0,
    pointerEvents: 'none' as const,
  };
}

export const NavCapsuleLayer = Animated.View;
