// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React, { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { withSpring } from 'react-native-reanimated';
import { TabBar } from '../../components/TabBar';
import { NavigationRail } from '../../components/ResponsiveNavigation';
import { NavCapsuleProvider } from '../../components/NavCapsule';
import { TAB_ITEMS } from '../tabs';

// The Stack replaces its screens; neither navigation surface receives route props.
type LayoutProps = React.ComponentProps<typeof import('../../app/_layout').default>;
const mockScreen = { pathname: '/', isRTL: false, reduced: false, width: 390 };
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
jest.mock('expo-router', () => ({ usePathname: () => mockScreen.pathname, useRouter: () => ({}) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('../../components/useScreenInsets', () => ({ useScreenInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('../../components/JadeMotion', () => ({ useReducedMotionSetting: () => mockScreen.reduced }));
jest.mock('../../components/ui', () => ({
  useAppLayout: () => ({
    isRTL: mockScreen.isRTL, textStyle: {},
    rowStyle: { direction: 'ltr', flexDirection: mockScreen.isRTL ? 'row-reverse' : 'row' },
  }),
}));
jest.mock('../i18n', () => ({ useI18n: () => ({ locale: mockScreen.isRTL ? 'ar' : 'en', t: (key: string) => key }) }));
jest.mock('../store', () => ({ useStore: () => ({ theme: { primary: 'green', muted: 'grey' } }) }));
jest.mock('../haptics', () => ({}));
jest.mock('../../components/AppText', () => ({ Text: 'Text' }));
jest.mock('../../components/AppIcon', () => ({ AppIcon: 'Icon' }));
jest.mock('../../components/BrandLogo', () => ({ BrandLogo: 'Logo' }));
jest.mock('../../components/KeyboardScrollView', () => ({}));
jest.mock('react-native', () => ({
  View: 'View', Pressable: 'Pressable', ScrollView: 'ScrollView', StyleSheet: {}, Platform: { OS: 'android' },
  useWindowDimensions: () => ({ width: mockScreen.width, height: 844, fontScale: 1 }),
}));
jest.mock('react-native-reanimated', () => {
  const { useRef } = jest.requireActual('react');
  return {
    __esModule: true,
    default: { View: 'AnimatedView', createAnimatedComponent: (component: unknown) => component },
    Easing: { out: jest.fn() }, ReduceMotion: {}, cancelAnimation: jest.fn(),
    useSharedValue: (value: number) => useRef({ value }).current,
    useAnimatedStyle: (read: () => unknown) => read,
    withSpring: jest.fn((value: number) => value), withTiming: (value: number) => value,
  };
});

function mount(Surface: React.ComponentType<LayoutProps>) {
  let tree: ReactTestRenderer;
  let screenKey = 'screen';
  const render = () => React.createElement(NavCapsuleProvider, { sessionKey: 'test' },
    React.createElement(Surface, { key: screenKey }));
  act(() => { tree = create(render()); });
  return {
    route(pathname: string, key?: string) {
      mockScreen.pathname = pathname;
      if (key !== undefined) screenKey = key;
      act(() => { tree.update(render()); });
    },
    measure(width: number, height: number) {
      const group = tree.root.findByProps({ testID: 'nav-tab-group' });
      if (Surface === TabBar) {
        expect(group.props.style).toMatchObject({ direction: 'ltr', flexDirection: mockScreen.isRTL ? 'row-reverse' : 'row' });
      }
      act(() => { group.props.onLayout({ nativeEvent: { layout: { width, height } } }); });
    },
    selection(index: number) {
      const group = tree.root.findByProps({ testID: 'nav-tab-group' });
      const buttons = group.findAllByProps({ accessibilityRole: 'tab' });
      expect(buttons.map(button => button.props.accessibilityState.selected)).toEqual(TAB_ITEMS.map((_, i) => i === index));
      expect(buttons.map(button => button.findAllByProps({ testID: 'nav-active-outline' }).length))
        .toEqual(TAB_ITEMS.map((_, i) => Number(i === index)));
      expect(buttons.every(button => !button.props.onLayout)).toBe(true);
    },
    position(index: number) {
      this.selection(index);
      const capsule = tree.root.findByProps({ testID: 'nav-capsule' });
      return capsule.props.style.find((style: unknown) => typeof style === 'function')();
    },
    close() { act(() => tree.unmount()); },
  };
}

beforeEach(() => {
  Object.assign(mockScreen, { pathname: '/', width: 390, reduced: false, isRTL: false });
  jest.clearAllMocks();
});

describe.each([false, true])('navigation capsule, RTL=%s', isRTL => {
  it('follows all five routes from one inner bar measurement', () => {
    mockScreen.isRTL = isRTL;
    const bar = mount(TabBar);
    bar.selection(0);
    bar.measure(384, 69);
    expect(TAB_ITEMS).toHaveLength(5);
    const offsets = isRTL ? [307.2, 230.4, 153.6, 76.8, 0] : [0, 76.8, 153.6, 230.4, 307.2];
    TAB_ITEMS.forEach(({ route }, index) => {
      bar.route(route);
      const style = bar.position(index);
      expect(style.width).toBeCloseTo(76.8);
      expect(style.transform[0].translateX).toBeCloseTo(offsets[index]);
    });
    expect(withSpring).toHaveBeenCalledTimes(4);
    bar.close();
  });

  it('keeps the five rail rows in order, excluding the four gaps', () => {
    Object.assign(mockScreen, { isRTL, width: 800 });
    const rail = mount(NavigationRail);
    rail.measure(70, 392);
    TAB_ITEMS.forEach(({ route }, index) => {
      rail.route(route);
      expect(rail.position(index)).toMatchObject({
        width: 70, height: 72, transform: [{ translateX: 0 }, { translateY: 80 * index }],
      });
    });
    jest.clearAllMocks();
    mockScreen.width = 1280;
    rail.route(TAB_ITEMS[4].route);
    rail.measure(183, 312);
    expect(rail.position(4)).toMatchObject({ width: 183, height: 56, transform: [{ translateX: 0 }, { translateY: 256 }] });
    expect(withSpring).not.toHaveBeenCalled();
    rail.close();
  });
});

it('snaps on resize, language change and reduced motion, including a replaced screen', () => {
  const bar = mount(TabBar);
  bar.measure(384, 69);
  bar.route('/savings', 'replacement');
  bar.selection(2);
  bar.measure(384, 69);
  expect(bar.position(2).transform[0].translateX).toBeCloseTo(153.6);
  expect(withSpring).toHaveBeenCalled();
  jest.clearAllMocks();
  bar.measure(500, 69);
  expect(bar.position(2).transform[0].translateX).toBe(200);
  mockScreen.isRTL = true;
  bar.route('/');
  expect(bar.position(0).transform[0].translateX).toBe(400);
  mockScreen.reduced = true;
  bar.route(TAB_ITEMS[4].route);
  expect(bar.position(4).transform[0].translateX).toBe(0);
  expect(withSpring).not.toHaveBeenCalled();
  bar.close();
});
