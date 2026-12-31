// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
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
 * Each surface measures its inner group once, excluding padding and safe areas.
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

export function useNavCapsuleTransition({
  visibleTabs, pathname, isRTL, reduced, enabled = true, railGap,
}: {
  visibleTabs: readonly { route: string }[];
  pathname: string;
  isRTL: boolean;
  reduced: boolean;
  enabled?: boolean;
  railGap?: number;
}) {
  const store = useNavCapsuleStore();
  const route = pathname === '/savings' ? '/accounts' : pathname;
  const activeIndex = visibleTabs.findIndex(item => item.route === route);
  const [{ width: containerWidth, height: containerHeight }, setSize] = useState({ width: 0, height: 0 });
  const onLayout = useCallback(({ nativeEvent: { layout: { width, height } } }: LayoutChangeEvent) => {
    if (!Number.isFinite(width) || !Number.isFinite(height)) return;
    setSize(size => size.width === width && size.height === height ? size : { width, height });
  }, []);
  const isRail = railGap !== undefined;
  const gap = railGap ?? 0;
  const ready = enabled && activeIndex >= 0 && containerWidth > 0 && containerHeight > gap * (visibleTabs.length - 1);

  useEffect(() => {
    // A replacement screen must not cancel the outgoing screen's spring while awaiting layout.
    if (!ready) return;
    const tabWidth = containerWidth / visibleTabs.length;
    const rowHeight = (containerHeight - gap * (visibleTabs.length - 1)) / visibleTabs.length;
    // The bar's coordinate space is always LTR. Only its visible slot order flips.
    const slot = isRTL ? visibleTabs.length - 1 - activeIndex : activeIndex;
    const target = isRail
      ? { x: 0, y: activeIndex * (rowHeight + gap), width: containerWidth, height: rowHeight }
      : { x: slot * tabWidth, y: 0, width: tabWidth, height: containerHeight };
    const signature = `${isRail ? 'rail' : 'bar'}:${isRTL}:${containerWidth}x${containerHeight}:${visibleTabs.length}:${gap}`;
    if (reduced || !store.placed || store.signature !== signature) {
      cancelAnimation(store.x);
      cancelAnimation(store.y);
      store.x.value = target.x;
      store.y.value = target.y;
      store.width.value = target.width;
      store.height.value = target.height;
    } else if (!sameRect(store.target, target)) {
      if (isRail) store.y.value = withSpring(target.y, motion.spring);
      else store.x.value = withSpring(target.x, motion.spring);
    }
    store.placed = true;
    store.signature = signature;
    store.routeKey = route;
    store.target = target;
    store.opacity.value = 1;
  }, [activeIndex, containerWidth, containerHeight, isRTL, visibleTabs.length, isRail, gap, ready, reduced, route, store]);

  const capsuleStyle = useNavCapsuleStyle(store);
  return { activeIndex, onLayout, ready, capsuleStyle };
}

export function useNavCapsuleStyle({ opacity, width, height, x, y }: NavCapsuleStore) {
  // Never capture the mutable JS placement record in the UI worklet.
  return useAnimatedStyle(() => ({
    opacity: opacity.value,
    width: width.value,
    height: height.value,
    transform: [{ translateX: x.value }, { translateY: y.value }],
  }));
}

/** Independent of layout and the spring, including the first frame of a replacement. */
export function NavActiveOutline({ color, radius = 999 }: { color: string; radius?: number }) {
  return (
    <View testID="nav-active-outline" accessible={false} pointerEvents="none"
      style={[StyleSheet.absoluteFill, { borderColor: color, borderRadius: radius, borderWidth: 1, opacity: 0.6 }]} />
  );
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
