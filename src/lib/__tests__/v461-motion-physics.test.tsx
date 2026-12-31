// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Platform, StyleSheet, View } from 'react-native';
import * as animations from 'react-native-reanimated';

jest.mock('expo-router', () => ({
  usePathname: () => mockPathname,
  useIsFocused: () => mockFocused,
}));

jest.mock('react-native', () => {
  const actual = jest.requireActual('react-native-web');
  return {
    ...actual,
    AccessibilityInfo: {
      ...actual.AccessibilityInfo,
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
      isReduceMotionEnabled: jest.fn(() => Promise.resolve(true)),
    },
  };
});

import { motion } from '../../theme/design-tokens';
import {
  JadePressable,
  MotionPress,
  MotionProvider,
  PressScale,
  ScreenTransition,
  SettingsSectionCascade,
  SettingsUnfold,
  SettingsUnfoldChevron,
  SplashExitOverlay,
  StaggerItem,
  StaggerSessionProvider,
  sharedAxisShift,
  useMotionReady,
} from '../../components/JadeMotion';
import {
  HAPTIC_MIN_INTERVAL_MS,
  __resetHapticsForTests,
  __setHapticsClockForTests,
  __setHapticsDriverForTests,
  hapticPress,
  type HapticsDriver,
} from '../haptics';

let mockPathname = '/';
let mockFocused = true;

const pause = async (rounds = 3) => {
  for (let i = 0; i < rounds; i++) {
    await act(async () => { await Promise.resolve(); });
  }
};

/** Mount children only after MotionProvider resolved the live Reduce Motion value. */
function Ready({ children }: { children: React.ReactNode }) {
  return useMotionReady() ? <>{children}</> : null;
}

async function mount(ui: React.ReactElement) {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(ui);
    await Promise.resolve();
  });
  await pause();
  return renderer;
}

function setReduceMotion(value: boolean) {
  (require('react-native').AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(value);
}

function testNode(renderer: ReactTestRenderer, testID: string) {
  const matches = renderer.root.findAll((node) => node.props?.testID === testID);
  return matches[matches.length - 1];
}

function styleOf(renderer: ReactTestRenderer, testID: string) {
  return StyleSheet.flatten(testNode(renderer, testID).props.style) as Record<string, unknown>;
}

/** withTiming spy that invokes the completion callback so onExited can be observed. */
function timingThatCompletes() {
  return jest.spyOn(animations, 'withTiming').mockImplementation(
    ((value: number, _config?: unknown, callback?: (finished: boolean) => void) => {
      callback?.(true);
      return value as never;
    }) as never,
  );
}

const springConfig = (call: unknown[]) => call[1] as Record<string, unknown>;

beforeEach(() => {
  mockPathname = '/';
  mockFocused = true;
  setReduceMotion(false);
});

afterEach(() => {
  jest.restoreAllMocks();
  mockPathname = '/';
  mockFocused = true;
});

describe('v4.6.1 — approved physics tokens', () => {
  it('exposes the eight-motion values and keeps every v4.6.0 key', () => {
    // v4.6.1 (تنعيم) — نوابض شبه حرجة سريعة بلا ارتداد متقطّع.
    expect(motion.spring).toEqual({ stiffness: 300, damping: 26, mass: 0.9 });
    expect(motion.springAccordion).toEqual({ stiffness: 310, damping: 26, mass: 0.85 });
    expect(motion.springSettings).toEqual({ stiffness: 320, damping: 28, mass: 0.85 });
    // مدد أقصر: 180 / 200 / 240.
    expect(motion.duration.fast).toBe(180);
    expect(motion.duration.base).toBe(200);
    expect(motion.duration.slow).toBe(240);
    expect(motion.duration.nav).toBe(200);
    expect(motion.duration.backdrop).toBe(180);
    expect(motion.duration.splashExit).toBe(240);
    expect(motion.duration.settingsVertical).toBe(200);
    expect(motion.duration.sharedAxis).toBe(140);
    expect(motion.duration.heroEntry).toBe(200);
    // #2 / #3 — موجة متلاصقة: 18ms، أول 5 عناصر، انضغاط -6dp، والبطاقة 16→0 خلال 200ms.
    expect(motion.stagger).toMatchObject({
      step: 18, maxItems: 5, offset: -6, hero: { offset: 16, duration: 200 },
      spring: { stiffness: 310, damping: 26, mass: 0.85 },
    });
    // #4 / #5 — الإعدادات: انسدال -8 → 0 خلال 190ms.
    expect(motion.settings).toMatchObject({
      step: 35, sectionOffset: 22, unfoldOffset: -8, unfoldDuration: 190, chevronRotation: 180,
    });
    // #6 / #7 — الإزاحات المنعّمة: 10dp أفقي، 14dp عمقي، 10dp رأسي عام.
    expect(motion.screen.sharedAxisOffset).toBe(6);
    expect(motion.screen.verticalDepthOffset).toBe(6);
    expect(motion.screen.offset).toBe(6);
    // #1 — الخروج الشعاعي.
    expect(motion.splash.exitScale).toBe(1.12);
    // #8 — الضغط.
    expect(motion.press.scale).toBe(0.97);
    // الحقول القديمة تبقى (لا حذف).
    expect(motion.duration).toMatchObject({ fast: 180, base: 200, slow: 240, nav: 200, backdrop: 180 });
    expect(motion.radius.card).toBe(20);
    expect(motion.emeraldGlow).toBeTruthy();
  });
});

describe('v4.6.1 — #1 splash radial exit', () => {
  it('scales 1→1.12 and fades 1→0 over 240ms with easeOutCubic, then reports exit exactly once', async () => {
    const timing = timingThatCompletes();
    const onExited = jest.fn();
    const tree = (exiting: boolean) => (
      <MotionProvider>
        <Ready>
          <SplashExitOverlay testID="splash-exit" exiting={exiting} onExited={onExited} style={{ zIndex: 100 }}>
            <View />
          </SplashExitOverlay>
        </Ready>
      </MotionProvider>
    );
    const renderer = await mount(tree(false));
    expect(timing).not.toHaveBeenCalled();
    expect(styleOf(renderer, 'splash-exit')).toMatchObject({
      opacity: 1, transform: [{ scale: 1 }],
    });
    expect(onExited).not.toHaveBeenCalled();

    act(() => renderer.update(tree(true)));
    const durations = timing.mock.calls.map((call) => (call[1] as Record<string, unknown>).duration);
    expect(durations).toEqual([motion.duration.splashExit, motion.duration.splashExit]);
    expect(timing.mock.calls.map((call) => call[0])).toEqual(expect.arrayContaining([0, motion.splash.exitScale]));
    expect(timing.mock.calls.every((call) =>
      typeof (call[1] as Record<string, unknown>).easing === 'function')).toBe(true);
    expect(motion.duration.splashExit).toBe(240);
    expect(motion.splash.exitScale).toBe(1.12);
    expect(onExited).toHaveBeenCalledTimes(1);
    // إعادة تصيير بنفس الحالة: الهدف المستقر ظاهر ولا نداء ثانٍ لـonExited.
    act(() => renderer.update(tree(true)));
    expect(styleOf(renderer, 'splash-exit')).toMatchObject({
      opacity: 0, transform: [{ scale: 1.12 }],
    });
    expect(onExited).toHaveBeenCalledTimes(1);
    act(() => renderer.unmount());
  });

  it('hides instantly without scaling under Reduce Motion', async () => {
    setReduceMotion(true);
    const timing = jest.spyOn(animations, 'withTiming');
    const shared = jest.spyOn(animations, 'useSharedValue');
    const onExited = jest.fn();
    const renderer = await mount(
      <MotionProvider>
        <Ready>
          <SplashExitOverlay testID="splash-exit" exiting onExited={onExited}>
            <View />
          </SplashExitOverlay>
        </Ready>
      </MotionProvider>,
    );
    expect(timing).not.toHaveBeenCalled();
    expect(onExited).toHaveBeenCalledTimes(1);
    const values = shared.mock.results.map((result) => (result.value as { value: number }).value);
    expect(values).toContain(0);
    expect(values).not.toContain(motion.splash.exitScale);
    act(() => renderer.unmount());
  });
});

describe('v4.6.1 — #2/#3 hero timing and accordion cascade', () => {
  it('uses easeOutCubic Timing 16→0 (200ms) for index 0 and springAccordion -6→0 (18ms step) for indices 1..5', async () => {
    const timing = jest.spyOn(animations, 'withTiming');
    const spring = jest.spyOn(animations, 'withSpring');
    const delay = jest.spyOn(animations, 'withDelay');
    const shared = jest.spyOn(animations, 'useSharedValue');
    const renderer = await mount(
      <MotionProvider>
        <StaggerSessionProvider sessionKey="physics" active>
          <Ready>
            <StaggerItem entryKey="hero" index={0}><View /></StaggerItem>
            {[1, 2, 3, 4, 5].map((index) => (
              <StaggerItem key={index} entryKey={`item-${index}`} index={index}><View /></StaggerItem>
            ))}
            <StaggerItem entryKey="beyond" index={6}><View /></StaggerItem>
          </Ready>
        </StaggerSessionProvider>
      </MotionProvider>,
    );
    const delays = delay.mock.calls.map((call) => call[0]);
    expect(delays).toEqual(expect.arrayContaining([0, 18, 36, 54, 72, 90]));
    expect(delays).not.toContain(108);
    // البطاقة الرئيسية تبدأ من 16 والانضغاط من -6.
    const starts = shared.mock.calls.map((call) => call[0]);
    expect(starts).toEqual(expect.arrayContaining([motion.stagger.hero.offset, motion.stagger.offset]));
    expect(motion.stagger.hero).toEqual({ offset: 16, duration: 200 });
    expect(motion.stagger.offset).toBe(-6);
    expect(motion.stagger.step).toBe(18);
    // #2: البطاقة الرئيسية Timing 200ms مع easeOutCubic (هدفها 1 للتلاشي و0 للإزاحة).
    const heroTimings = timing.mock.calls.filter((call) =>
      (call[1] as Record<string, unknown> | undefined)?.duration === motion.stagger.hero.duration);
    expect(heroTimings).toHaveLength(2);
    expect(heroTimings.every((call) =>
      typeof (call[1] as Record<string, unknown>).easing === 'function')).toBe(true);
    // #3: نابض 310/26/0.85 بلا duration لكل العناصر 1..5.
    const accordion = spring.mock.calls.filter((call) => {
      const config = springConfig(call);
      return call[0] === 0 && config.stiffness === 310 && config.damping === 26 && config.mass === 0.85
        && !('duration' in config);
    });
    expect(accordion).toHaveLength(5);
    act(() => renderer.unmount());
  });
});

describe('v4.6.1 — #4/#5 settings cascade and unfold', () => {
  it('lifts the six sections 22→0 with springSettings at 35ms steps', async () => {
    const spring = jest.spyOn(animations, 'withSpring');
    const timing = jest.spyOn(animations, 'withTiming');
    const delay = jest.spyOn(animations, 'withDelay');
    const shared = jest.spyOn(animations, 'useSharedValue');
    const renderer = await mount(
      <MotionProvider>
        <Ready>
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <SettingsSectionCascade key={index} index={index}><View /></SettingsSectionCascade>
          ))}
        </Ready>
      </MotionProvider>,
    );
    // لكل قسم نداءا تأخير (opacity + translateY) بالخطوة نفسها.
    expect(delay.mock.calls.map((call) => call[0])).toEqual([0, 0, 35, 35, 70, 70, 105, 105, 140, 140, 175, 175]);
    expect(shared.mock.calls.map((call) => call[0])).toContain(motion.settings.sectionOffset);
    const springs = spring.mock.calls.filter((call) => {
      const config = springConfig(call);
      return config.stiffness === motion.springSettings.stiffness
        && config.damping === motion.springSettings.damping
        && config.mass === motion.springSettings.mass
        && !('duration' in config);
    });
    // لكل قسم نبضة واحدة (translateY → 0) — والتلاشي صار Timing.
    expect(springs).toHaveLength(6);
    expect(springs.every((call) => call[0] === 0)).toBe(true);
    // التلاشي صار Timing (200ms) مع Easing.out(Easing.cubic) بدل النابض.
    const fades = timing.mock.calls.filter((call) =>
      (call[1] as Record<string, unknown> | undefined)?.duration === motion.duration.settingsVertical);
    expect(fades).toHaveLength(6);
    expect(fades.every((call) => call[0] === 1
      && typeof (call[1] as Record<string, unknown>).easing === 'function')).toBe(true);
    expect(motion.settings.sectionOffset).toBe(22);
    act(() => renderer.unmount());
  });

  it('settles the cascade instantly under Reduce Motion (no spring, no delay)', async () => {
    setReduceMotion(true);
    const spring = jest.spyOn(animations, 'withSpring');
    const timing = jest.spyOn(animations, 'withTiming');
    const delay = jest.spyOn(animations, 'withDelay');
    const renderer = await mount(
      <MotionProvider>
        <Ready>
          <SettingsSectionCascade index={3} testID="section"><View /></SettingsSectionCascade>
        </Ready>
      </MotionProvider>,
    );
    expect(spring).not.toHaveBeenCalled();
    expect(timing).not.toHaveBeenCalled();
    expect(delay).not.toHaveBeenCalled();
    expect(styleOf(renderer, 'section')).toMatchObject({ opacity: 1, transform: [{ translateY: 0 }] });
    act(() => renderer.unmount());
  });

  it('unfolds options from -8→0 in 190ms with easeOutCubic', async () => {
    const spring = jest.spyOn(animations, 'withSpring');
    const timing = jest.spyOn(animations, 'withTiming');
    const shared = jest.spyOn(animations, 'useSharedValue');
    const renderer = await mount(
      <MotionProvider>
        <Ready>
          <SettingsUnfold testID="unfold"><View /></SettingsUnfold>
        </Ready>
      </MotionProvider>,
    );
    expect(shared.mock.calls.map((call) => call[0])).toContain(motion.settings.unfoldOffset);
    expect(motion.settings.unfoldOffset).toBe(-8);
    expect(motion.settings.unfoldDuration).toBe(190);
    // الانسدال والتلاشي كلاهما Timing لمدة 190ms مع easeOutCubic (وليس نابضاً).
    expect(spring).not.toHaveBeenCalled();
    expect(timing.mock.calls).toHaveLength(2);
    expect(timing.mock.calls.map((call) => call[0])).toEqual(expect.arrayContaining([1, 0]));
    expect(timing.mock.calls.every((call) => {
      const config = call[1] as Record<string, unknown>;
      return config.duration === 190 && typeof config.easing === 'function';
    })).toBe(true);
    act(() => renderer.unmount());
  });

  it('rotates the section chevron 0°→180° in 190ms with easeOutCubic and jumps under Reduce Motion', async () => {
    const tree = (expanded: boolean) => (
      <MotionProvider>
        <Ready>
          <SettingsUnfoldChevron expanded={expanded} testID="chevron"><View /></SettingsUnfoldChevron>
        </Ready>
      </MotionProvider>
    );
    const timing = jest.spyOn(animations, 'withTiming');
    const renderer = await mount(tree(false));
    expect(styleOf(renderer, 'chevron').transform).toEqual([{ rotate: '0deg' }]);
    timing.mockClear();
    act(() => renderer.update(tree(true)));
    expect(timing.mock.calls.some((call) => {
      const config = call[1] as Record<string, unknown>;
      return call[0] === 1 && config.duration === motion.settings.unfoldDuration
        && typeof config.easing === 'function';
    })).toBe(true);
    act(() => renderer.unmount());

    // Reduce Motion: القفزة مباشرة بلا withTiming (rotation.value = 1 → 180°).
    setReduceMotion(true);
    timing.mockClear();
    const reducedTiming = jest.spyOn(animations, 'withTiming');
    const reduced = await mount(tree(true));
    expect(reducedTiming).not.toHaveBeenCalled();
    expect(styleOf(reduced, 'chevron').transform).toEqual([{ rotate: '180deg' }]);
    act(() => reduced.unmount());
  });
});

describe('v4.6.1 — #6 shared-axis X', () => {
  it('points forward in LTR and mirrors in RTL; reversing the tab reverses the sign', () => {
    const offset = motion.screen.sharedAxisOffset;
    expect(sharedAxisShift('/', '/transactions', false)).toBe(offset);
    expect(sharedAxisShift('/', '/transactions', true)).toBe(-offset);
    expect(sharedAxisShift('/transactions', '/', false)).toBe(-offset);
    expect(sharedAxisShift('/transactions', '/', true)).toBe(offset);
    expect(sharedAxisShift('/accounts', '/debts', false)).toBe(offset);
    expect(sharedAxisShift('/accounts', '/debts', true)).toBe(-offset);
    // نفس المسار أو مسار غير تبويبي = اتجاه أمامي.
    expect(sharedAxisShift('/reports', '/reports', false)).toBe(offset);
    expect(sharedAxisShift('/settings', '/', true)).toBe(-offset);
  });

  it('slides in with translateX over 140ms and easeOutCubic and never translateY (LTR and RTL)', async () => {
    mockPathname = '/transactions';
    const timing = jest.spyOn(animations, 'withTiming');
    const shared = jest.spyOn(animations, 'useSharedValue');
    const tree = (rtl: boolean) => (
      <MotionProvider>
        <Ready>
          <ScreenTransition testID="axis" variant="sharedAxisX" rtl={rtl} style={{ flex: 1 }}>
            <View />
          </ScreenTransition>
        </Ready>
      </MotionProvider>
    );
    const ltr = await mount(tree(false));
    expect(shared.mock.calls.map((call) => call[0])).toContain(motion.screen.sharedAxisOffset);
    const ltrDurations = timing.mock.calls.map((call) => (call[1] as Record<string, unknown>).duration);
    expect(ltrDurations).toEqual([motion.duration.sharedAxis]);
    expect(styleOf(ltr, 'axis').opacity).toBe(1);
    expect(timing.mock.calls.every((call) =>
      typeof (call[1] as Record<string, unknown>).easing === 'function')).toBe(true);
    act(() => ltr.update(tree(false)));
    expect(styleOf(ltr, 'axis').transform).toEqual([{ translateX: 0 }]);
    act(() => ltr.unmount());

    shared.mockClear();
    timing.mockClear();
    const rtl = await mount(tree(true));
    expect(shared.mock.calls.map((call) => call[0])).toContain(-motion.screen.sharedAxisOffset);
    expect(styleOf(rtl, 'axis').opacity).toBe(1);
    act(() => rtl.update(tree(true)));
    expect(styleOf(rtl, 'axis').transform).toEqual([{ translateX: 0 }]);
    act(() => rtl.unmount());
  });

  it('replays from the signed offset when the tab changes and settles without motion when reduced', async () => {
    mockPathname = '/';
    const timing = jest.spyOn(animations, 'withTiming');
    const shared = jest.spyOn(animations, 'useSharedValue');
    const tree = () => (
      <MotionProvider>
        <Ready>
          <ScreenTransition testID="axis" variant="sharedAxisX">
            <View />
          </ScreenTransition>
        </Ready>
      </MotionProvider>
    );
    const renderer = await mount(tree());
    shared.mockClear();
    timing.mockClear();
    mockPathname = '/reports';
    act(() => renderer.update(tree()));
    await pause();
    expect(timing.mock.calls.some((call) =>
      (call[1] as Record<string, unknown> | undefined)?.duration === motion.duration.sharedAxis)).toBe(true);
    act(() => renderer.unmount());

    mockPathname = '/';
    setReduceMotion(true);
    timing.mockClear();
    const reducedTiming = jest.spyOn(animations, 'withTiming');
    const reduced = await mount(tree());
    expect(reducedTiming).not.toHaveBeenCalled();
    expect(styleOf(reduced, 'axis')).toMatchObject({ opacity: 1, transform: [{ translateX: 0 }] });
    act(() => reduced.unmount());
  });
});

describe('ScreenTransition — vertical depth', () => {
  it('enters vertically 6→0 over 140ms with easeOutCubic and no horizontal component', async () => {
    const timing = jest.spyOn(animations, 'withTiming');
    const shared = jest.spyOn(animations, 'useSharedValue');
    const tree = () => (
      <MotionProvider>
        <Ready>
          <ScreenTransition testID="depth" variant="verticalDepth">
            <View />
          </ScreenTransition>
        </Ready>
      </MotionProvider>
    );
    const renderer = await mount(tree());
    expect(shared.mock.calls.map((call) => call[0])).toContain(motion.screen.verticalDepthOffset);
    expect(styleOf(renderer, 'depth').opacity).toBe(1);
    const durations = timing.mock.calls.map((call) => (call[1] as Record<string, unknown>).duration);
    expect(durations).toEqual([motion.duration.sharedAxis]);
    expect(timing.mock.calls.every((call) =>
      typeof (call[1] as Record<string, unknown>).easing === 'function')).toBe(true);
    act(() => renderer.update(tree()));
    expect(styleOf(renderer, 'depth').transform).toEqual([{ translateY: 0 }]);
    act(() => renderer.unmount());
  });

  it('settles instantly with no timing under Reduce Motion', async () => {
    setReduceMotion(true);
    const timing = jest.spyOn(animations, 'withTiming');
    const renderer = await mount(
      <MotionProvider>
        <Ready>
          <ScreenTransition testID="depth" variant="verticalDepth">
            <View />
          </ScreenTransition>
        </Ready>
      </MotionProvider>,
    );
    expect(timing).not.toHaveBeenCalled();
    expect(styleOf(renderer, 'depth')).toMatchObject({ opacity: 1, transform: [{ translateY: 0 }] });
    act(() => renderer.unmount());
  });
});

describe('v4.6.1 — #8 tactile press, haptic and reduced motion', () => {
  const originalOS = Platform.OS;
  let now = 1000;
  let driver: { notification: jest.Mock; impact: jest.Mock; selection: jest.Mock };

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    now = 1000;
    __resetHapticsForTests();
    __setHapticsClockForTests(() => now);
    driver = {
      notification: jest.fn(() => Promise.resolve()),
      impact: jest.fn(() => Promise.resolve()),
      selection: jest.fn(() => Promise.resolve()),
    };
    __setHapticsDriverForTests(driver as unknown as HapticsDriver);
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    __resetHapticsForTests();
  });

  it('maps the press event to a Light impact and throttles at 150ms', () => {
    hapticPress();
    expect(driver.impact).toHaveBeenNthCalledWith(1, 'light');
    hapticPress();
    expect(driver.impact).toHaveBeenCalledTimes(1);
    now += HAPTIC_MIN_INTERVAL_MS;
    hapticPress();
    expect(driver.impact).toHaveBeenCalledTimes(2);
  });

  it('JadePressable springs to 0.97 on press-in, fires a light haptic, and returns to 1', async () => {
    const spring = jest.spyOn(animations, 'withSpring');
    const renderer = await mount(
      <MotionProvider>
        <Ready>
          <JadePressable testID="jade-press" onPress={() => undefined}><View /></JadePressable>
        </Ready>
      </MotionProvider>,
    );
    const pressable = renderer.root.findAll(
      (node) => node.props?.testID === 'jade-press' && typeof node.props.onPressIn === 'function')[0];
    expect(pressable).toBeDefined();
    act(() => pressable.props.onPressIn({}));
    expect(spring).toHaveBeenCalledWith(motion.press.scale, expect.objectContaining({
      stiffness: motion.spring.stiffness, damping: motion.spring.damping, mass: motion.spring.mass,
    }));
    expect(motion.press.scale).toBe(0.97);
    expect(driver.impact).toHaveBeenCalledWith('light');
    act(() => pressable.props.onPressOut({}));
    expect(spring).toHaveBeenCalledWith(1, expect.objectContaining({
      stiffness: motion.spring.stiffness, damping: motion.spring.damping, mass: motion.spring.mass,
    }));
    act(() => renderer.unmount());
  });

  it('MotionPress uses the same 0.97 spring and light haptic', async () => {
    const spring = jest.spyOn(animations, 'withSpring');
    const renderer = await mount(
      <MotionProvider>
        <Ready>
          <MotionPress testID="motion-press" onPress={() => undefined}><View /></MotionPress>
        </Ready>
      </MotionProvider>,
    );
    const pressable = renderer.root.findAll(
      (node) => node.props?.testID === 'motion-press' && typeof node.props.onPressIn === 'function')[0];
    expect(pressable).toBeDefined();
    act(() => pressable.props.onPressIn({}));
    expect(spring).toHaveBeenCalledWith(0.97, expect.objectContaining({
      stiffness: motion.spring.stiffness, damping: motion.spring.damping, mass: motion.spring.mass,
    }));
    expect(driver.impact).toHaveBeenCalledWith('light');
    act(() => renderer.unmount());
  });

  it('PressScale follows the pressed prop with motion.spring and stays at 1 under Reduce Motion', async () => {
    const spring = jest.spyOn(animations, 'withSpring');
    const tree = (pressed: boolean) => (
      <MotionProvider>
        <Ready>
          <PressScale pressed={pressed} testID="press-scale"><View /></PressScale>
        </Ready>
      </MotionProvider>
    );
    const renderer = await mount(tree(false));
    spring.mockClear();
    act(() => renderer.update(tree(true)));
    expect(spring).toHaveBeenCalledWith(motion.press.scale, expect.objectContaining({
      stiffness: 300, damping: 26, mass: 0.9,
    }));
    act(() => renderer.unmount());

    setReduceMotion(true);
    spring.mockClear();
    const reducedSpring = jest.spyOn(animations, 'withSpring');
    const reduced = await mount(tree(true));
    expect(styleOf(reduced, 'press-scale').transform).toEqual([{ scale: 1 }]);
    expect(reducedSpring.mock.calls.some((call) => call[0] === motion.press.scale)).toBe(false);
    act(() => reduced.unmount());
  });

  it('keeps a disabled press still with no haptic', async () => {
    const spring = jest.spyOn(animations, 'withSpring');
    const renderer = await mount(
      <MotionProvider>
        <Ready>
          <JadePressable testID="disabled-press" disabled onPress={() => undefined}><View /></JadePressable>
        </Ready>
      </MotionProvider>,
    );
    const pressable = renderer.root.findAll(
      (node) => node.props?.testID === 'disabled-press' && typeof node.props.onPressIn === 'function')[0];
    if (pressable) act(() => pressable.props.onPressIn({}));
    expect(driver.impact).not.toHaveBeenCalled();
    expect(spring.mock.calls.some((call) => call[0] === motion.press.scale)).toBe(false);
    act(() => renderer.unmount());
  });
});
