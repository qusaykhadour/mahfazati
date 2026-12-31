// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { withTiming } from 'react-native-reanimated';
import appConfig from '../../../app.json';
import { colors, contrastRatio, contrastViolations, surfaceSchemes } from '../../theme/design-tokens';
import { MotionProvider, ScreenTransition, useMotionReady, type ScreenTransitionVariant } from '../JadeMotion';

let mockFocused = true;
let mockPath = '/';
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocused, usePathname: () => mockPath }));
jest.mock('../../lib/haptics', () => ({ hapticPress: jest.fn() }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'LinearGradient' }));
jest.mock('react-native-reanimated', () => {
  const { useRef } = require('react');
  return {
    __esModule: true,
    default: { View: require('react-native').View, createAnimatedComponent: (component: unknown) => component },
    Easing: { out: jest.fn(), cubic: jest.fn() },
    ReduceMotion: { System: 'system' },
    cancelAnimation: jest.fn(),
    useSharedValue: (value: number) => useRef({ value }).current,
    // Snapshot the render before layout effects can settle the animation.
    useAnimatedStyle: (read: () => unknown) => read(),
    withTiming: jest.fn((target: number) => target),
  };
});

function Scene({ variant }: { variant: ScreenTransitionVariant }) {
  // Mount with the real preference resolved, not the reduced startup fallback.
  return useMotionReady() ? (
    <ScreenTransition variant={variant} rtl>{null}</ScreenTransition>
  ) : null;
}

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previousAct = environment.IS_REACT_ACT_ENVIRONMENT;
beforeAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = true; });
afterAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = previousAct; });

let unmount: (() => void) | undefined;
async function mountScene(variant: ScreenTransitionVariant, reduced = false) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
  const tree = () => <MotionProvider><Scene variant={variant} /></MotionProvider>;
  let renderer!: ReactTestRenderer;
  await act(async () => { renderer = create(tree()); });
  unmount = () => renderer.unmount();
  return {
    style: () => StyleSheet.flatten(renderer.root.findByType(View).props.style),
    focus: async (focused: boolean, path = '/') => {
      mockFocused = focused;
      mockPath = path;
      await act(async () => { renderer.update(tree()); });
    },
  };
}

afterEach(async () => {
  await act(async () => { unmount?.(); });
  unmount = undefined;
  mockFocused = true;
  mockPath = '/';
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

it.each(['vertical', 'sharedAxisX', 'verticalDepth'] as const)(
  'keeps %s opaque on the first frame, blur and refocus', async variant => {
    const scene = await mountScene(variant);
    expect(scene.style()).toMatchObject({
      opacity: 1,
      transform: [variant === 'sharedAxisX' ? { translateX: -6 } : { translateY: 6 }],
    });
    await scene.focus(false);
    expect(scene.style().opacity).toBe(1);
    await scene.focus(true);
    expect(scene.style().opacity).toBe(1);
    // Each focus schedules only translation to zero, never a fade back to one.
    expect(withTiming).toHaveBeenCalledTimes(2);
    for (const n of [1, 2]) {
      expect(withTiming).toHaveBeenNthCalledWith(n, 0, expect.objectContaining({ duration: 140 }));
    }
  },
);

it('settles immediately with reduced motion', async () => {
  const scene = await mountScene('sharedAxisX', true);
  expect(scene.style()).toMatchObject({ opacity: 1, transform: [{ translateX: 0 }] });
  expect(withTiming).not.toHaveBeenCalled();
});

it('keeps the tab still underneath the native settings slide in both directions', async () => {
  const scene = await mountScene('sharedAxisX');
  await scene.focus(true, '/settings');
  await scene.focus(false, '/settings');
  await scene.focus(false, '/');
  await scene.focus(true, '/');
  expect(scene.style()).toMatchObject({ opacity: 1, transform: [{ translateX: 0 }] });
  expect(withTiming).toHaveBeenCalledTimes(1);
});

it('matches the dark scene, canvas, splash and native night window', () => {
  const options = (name: string) => appConfig.expo.plugins.find(p => Array.isArray(p) && p[0] === name)?.[1];
  expect(colors.bg).toBe('#0D1715');
  expect(surfaceSchemes.dark.canvas).toBe(colors.bg);
  expect(options('expo-splash-screen')).toMatchObject({ dark: { backgroundColor: colors.bg } });
  expect(options('./plugins/withNightWindowBackground')).toMatchObject({ backgroundColor: colors.bg });
  expect(contrastViolations('dark')).toEqual([]);
  expect(contrastRatio(colors.border, colors.card)).toBeGreaterThan(1.3);
});
