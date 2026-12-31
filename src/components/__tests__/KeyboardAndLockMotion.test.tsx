// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { Keyboard, Text, type KeyboardEvent } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { cancelAnimation, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { KeyboardAwareModal } from '../KeyboardAwareModal';
import { BiometricPulseRing, PinShakeContainer } from '../LockGateVisuals';
import { Field, MoneyText, Screen } from '../ui';
import { motion } from '../../theme/design-tokens';

let mockReduced = false;
let mockWidth = 390;
let mockMode = 'dark';
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Pressable: 'Pressable', Platform: { OS: 'android' },
  Keyboard: { addListener: jest.fn(), metrics: jest.fn() },
  StyleSheet: { create: (styles: object) => styles, flatten: (style: object) => style },
  useWindowDimensions: () => ({ width: mockWidth, height: 844 }),
}));
jest.mock('../JadeMotion', () => ({
  useMotionReady: () => true, useReducedMotionSetting: () => mockReduced,
}));
jest.mock('react-native-reanimated', () => {
  const React = jest.requireActual('react');
  return {
    __esModule: true, default: { View: 'View' }, ReduceMotion: { System: 'system' },
    Easing: { cubic: 'cubic', out: (curve: string) => `out-${curve}` },
    useSharedValue: (value: number) => React.useRef({ value }).current,
    useAnimatedStyle: (style: () => object) => style(),
    cancelAnimation: jest.fn(), withTiming: jest.fn((to: number) => to),
    withSpring: (to: number) => to, withRepeat: jest.fn((to: number) => to),
    withSequence: jest.fn((...steps: number[]) => steps[steps.length - 1]),
  };
});
jest.mock('react-native-gesture-handler', () => ({
  Gesture: { Pan: () => ({ enabled() { return this; }, onUpdate() { return this; }, onEnd() { return this; } }) },
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 16 }) }));
jest.mock('../useScreenInsets', () => ({ useScreenInsets: () => ({ top: 24, bottom: 16 }) }));
jest.mock('../AppModal', () => ({ Modal: 'View' }));
jest.mock('../AppText', () => ({ Text: 'Text', TextInput: 'TextInput' }));
jest.mock('../AppIcon', () => ({ AppIcon: () => null }));
jest.mock('../SheetHandle', () => ({ SheetHandle: () => null }));
jest.mock('../KeyboardScrollView', () => ({ KeyboardScrollView: 'ScrollView', KeyboardField: 'View' }));
jest.mock('../AppKeyboardContainer', () => ({ AppKeyboardContainer: 'View' }));
jest.mock('../EmptyStateArt', () => ({}));
jest.mock('../rtl', () => ({}));
jest.mock('../../lib/store', () => ({
  useStore: () => ({ theme: { name: mockMode }, db: { settings: { hideAmounts: true } } }),
}));
jest.mock('../../lib/i18n', () => ({ useI18n: () => ({ locale: 'ar', t: (key: string) => key }) }));
jest.mock('../../lib/update-state', () => ({}));
jest.mock('expo-router', () => ({}));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'View' }));

const listeners = new Map<string, (event: KeyboardEvent) => void>();
let view: ReactTestRenderer;
function render(element: React.ReactElement) {
  act(() => { view = create(element); });
}
function rerender(element: React.ReactElement) {
  act(() => view.update(element));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockReduced = false;
  mockWidth = 390;
  mockMode = 'dark';
  jest.mocked(Keyboard.addListener).mockImplementation((name, fn) => {
    listeners.set(name, fn);
    return { remove: () => { listeners.delete(name); } };
  });
});
afterEach(() => {
  act(() => view?.unmount());
  listeners.clear();
});

function keyboard(name: string, height = 0, screenHeight = 844) {
  const listener = listeners.get(name);
  if (!listener) throw new Error(`Missing ${name} listener`);
  act(() => listener({ endCoordinates: { height, screenY: screenHeight - height, width: mockWidth } } as KeyboardEvent));
}

const slide = () => view.root.findByProps({ testID: 'keyboard-slide' });
const style = (styles: object[]) => Object.assign({}, ...styles);
function layout(height: number) {
  act(() => slide().parent!.props.onLayout({
    nativeEvent: { layout: { x: 0, y: 0, width: mockWidth, height } },
  }));
}

it.each(['dark', 'light'])('slides the %s sheet once per keyboard target without accumulating offsets', mode => {
  mockMode = mode;
  render(<KeyboardAwareModal visible presentation="sheet" title="Edit" onClose={jest.fn()}>
    <MoneyText amount={984321} currency="USD" animate />
  </KeyboardAwareModal>);
  layout(844);
  jest.mocked(withTiming).mockClear();
  keyboard('keyboardWillShow', 300);
  expect(view.root.findByProps({ children: '•••••' })).toBeTruthy();
  expect(JSON.stringify(view.toJSON())).not.toMatch(/984[,.\s]?321/);
  keyboard('keyboardDidShow', 300);
  keyboard('keyboardDidShow', 340);
  keyboard('keyboardWillHide');
  keyboard('keyboardDidHide');
  expect(jest.mocked(withTiming).mock.calls.map(([target]) => target)).toEqual([544, 504, 844]);
  expect(withTiming).toHaveBeenCalledWith(544, expect.objectContaining({ duration: 240, easing: 'out-cubic' }));
  expect(view.root.findByProps({ children: '•••••' })).toBeTruthy();
  rerender(<KeyboardAwareModal visible={false} onClose={jest.fn()}>{null}</KeyboardAwareModal>);
  expect(listeners.size).toBe(0);
});

it('does not subtract the keyboard twice after native tablet resize', () => {
  mockWidth = 1280;
  render(<Screen form footer={<Text>Save</Text>}><Field label="Name" /></Screen>);
  layout(800);
  layout(520);
  keyboard('keyboardDidShow', 280, 800);
  keyboard('keyboardDidHide');
  layout(800);
  expect(jest.mocked(withTiming).mock.calls.map(([target]) => target)).toEqual([520, 800]);
  const field = view.root.findByProps({ accessibilityLabel: 'Name' });
  const width = style(field.props.style).borderWidth;
  act(() => field.props.onFocus({}));
  expect(style(field.props.style).borderWidth).toBe(width);
});

it('settles immediately with reduced motion, including when enabled mid-slide', () => {
  const form = () => <Screen form><Text>Form</Text></Screen>;
  render(form());
  layout(844);
  keyboard('keyboardDidShow', 300);
  mockReduced = true;
  rerender(form());
  expect(cancelAnimation).toHaveBeenCalled();
  jest.mocked(withTiming).mockClear();
  keyboard('keyboardDidHide');
  rerender(form());
  expect(style(slide().props.style).height).toBe(844);
  keyboard('keyboardDidShow', 280);
  rerender(form());
  expect(style(slide().props.style).height).toBe(564);
  expect(withTiming).not.toHaveBeenCalled();
});

it('pulses only the decorative ring and shakes once per new error, never replaying a muted error', () => {
  const visuals = (errorTrigger: number) => <>
    <BiometricPulseRing><Text>Fingerprint</Text></BiometricPulseRing>
    <PinShakeContainer errorTrigger={errorTrigger}><Text>Dots</Text></PinShakeContainer>
  </>;
  render(visuals(0));
  expect(view.root.findByProps({ children: 'Fingerprint' })).toBeTruthy();
  expect(view.root.findByProps({ testID: 'biometric-pulse-ring' }).props.pointerEvents).toBe('none');
  expect(withRepeat).toHaveBeenCalledTimes(1);
  expect(withSequence).not.toHaveBeenCalled();
  rerender(visuals(1));
  rerender(visuals(1));
  expect(withSequence).toHaveBeenCalledTimes(1);
  const steps = jest.mocked(withSequence).mock.calls[0];
  expect(steps).toHaveLength(6);
  expect(steps[0]).toBeLessThan(0);
  expect(steps[1]).toBeGreaterThan(0);
  expect(steps[steps.length - 1]).toBe(0);
  expect(steps.length * Number(jest.mocked(withTiming).mock.calls[1][1]?.duration)).toBeLessThanOrEqual(motion.duration.fast);
  mockReduced = true;
  rerender(visuals(2));
  expect(cancelAnimation).toHaveBeenCalled();
  expect(view.root.findAllByProps({ testID: 'biometric-pulse-ring' })).toHaveLength(0);
  expect(view.root.findByProps({ children: 'Dots' })).toBeTruthy();
  expect(withRepeat).toHaveBeenCalledTimes(1);
  mockReduced = false;
  rerender(visuals(2));
  expect(withSequence).toHaveBeenCalledTimes(1);
  rerender(visuals(3));
  expect(withSequence).toHaveBeenCalledTimes(2);
});
