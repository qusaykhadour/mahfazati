// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as animations from 'react-native-reanimated';

jest.mock('expo-local-authentication', () => ({}));
// Native Modal must expose animationType so we can verify AppModal receives "none".
jest.mock('react-native', () => {
  const actual = jest.requireActual('react-native-web');
  const React = jest.requireActual('react');
  return {
    ...actual,
    TextInput: (props: object) => React.createElement('TextInput', props),
    Modal: ({ visible = true, children, animationType }: {
      visible?: boolean; children?: React.ReactNode; animationType?: string;
    }) => (visible ? React.createElement('Modal', { animationType }, children) : null),
    AppState: {
      ...actual.AppState,
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    },
    useWindowDimensions: () => ({ width: 390, height: 844, scale: 1, fontScale: 1 }),
    AccessibilityInfo: {
      ...actual.AccessibilityInfo,
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
      isReduceMotionEnabled: jest.fn(() => Promise.resolve(true)),
    },
  };
});

let mockLocale: 'ar' | 'en' = 'ar';
let mockPathname = '/';
let mockFocused = true;
const mockDb = {
  settings: { hideAmounts: true, lockEnabled: false },
  accounts: [],
  categories: [],
  txs: [],
};
const mockTheme = { name: 'light' as const };

jest.mock('../store', () => ({
  useStore: () => ({
    db: mockDb,
    theme: mockTheme,
    ready: true,
    bootReady: true,
    profileCount: 1,
    ownerId: 'user',
    reloadActiveProfile: jest.fn(),
    ledgerBlocked: false,
    updateSettings: jest.fn(),
    updateSettingsNow: jest.fn(async () => undefined),
    removeTx: jest.fn(),
  }),
  newId: (type: string) => `${type}-mock`,
}));
jest.mock('../i18n', () => ({
  ...jest.requireActual('../i18n'),
  useI18n: () => ({
    t: jest.requireActual('../i18n/translate').t,
    locale: mockLocale,
    dir: mockLocale === 'ar' ? 'rtl' : 'ltr',
    isRTL: mockLocale === 'ar',
    currencyLabel: (c: string) => c,
    accountName: (a: { name: string }) => a.name,
    categoryName: (c: { name: string }) => c.name,
  }),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  usePathname: () => mockPathname,
  useIsFocused: () => mockFocused,
}));
jest.mock('../pdf-guard', () => ({ guardPlaintextExport: jest.fn(async () => false) }));
jest.mock('../receipts', () => ({
  ...jest.requireActual('../receipts'),
  loadReceiptDataUri: jest.fn(async () => null),
  removeReceiptFile: jest.fn(async () => true),
  saveReceipt: jest.fn(async () => null),
}));
jest.mock('../profiles', () => ({
  isUserGateRequired: jest.fn(async () => false),
  getActiveUser: jest.fn(async () => ({ id: 'user' })),
  subscribeUserGate: jest.fn(() => () => undefined),
  clearUserGate: jest.fn(async () => undefined),
  logoutToUserGate: jest.fn(async () => undefined),
  signInUser: jest.fn(async () => 'space'),
}));
jest.mock('../security', () => ({
  biometricFirst: jest.fn(async () => false),
  checkBiometric: jest.fn(async () => ({ available: false, enrolled: false, label: 'fingerprint' })),
  getProfileLockEnabled: jest.fn(async () => true),
}));
jest.mock('../pin-access', () => ({
  PIN_MAX_ATTEMPTS: 5,
  PIN_MAX_LENGTH: 6,
  PIN_MIN_LENGTH: 4,
  hasPinSet: jest.fn(async () => false),
  getPinAttemptState: jest.fn(async () => ({ attemptsLeft: 5, lockedUntil: 0, stage: 0 })),
  registerPinFailure: jest.fn(async () => ({ attemptsLeft: 4, lockedUntil: 0, stage: 0 })),
  resetPinFailures: jest.fn(async () => undefined),
  verifyPin: jest.fn(async () => true),
}));
jest.mock('../lock-guard', () => ({
  ...jest.requireActual('../lock-guard'),
  registerBoot: async () => ({ bootLoop: false, unlockedRecently: false }),
  isSessionUnlocked: () => false,
  isUserSessionUnlocked: () => false,
  getSessionUserId: () => null,
  clearPersistedUnlock: async () => undefined,
  persistUnlock: async () => undefined,
}));
jest.mock('../lock-signal', () => ({
  notifyAppLocked: jest.fn(),
  subscribePinChanged: jest.fn(() => () => undefined),
  subscribeAppLocked: jest.fn(() => () => undefined),
}));
jest.mock('../lock-trace', () => ({ trace: jest.fn() }));
jest.mock('../storage', () => ({ getProfileScope: () => 'space' }));
jest.mock('../user-gate-probe', () => ({
  probeUserGate: jest.fn(async () => ({ status: 'resolved', required: false })),
  shouldKeepUserGateBootCover: () => false,
}));
jest.mock('../../security/recovery', () => ({
  hasRecoveryKey: jest.fn(async () => false),
  applyRecoveredSpaceKeyAndPin: jest.fn(),
}));
jest.mock('../pending-route', () => ({
  markAppLocked: jest.fn(),
  markAppUnlocked: jest.fn(),
  getPendingShortcutRoute: () => null,
  clearPendingShortcutRoute: jest.fn(),
  registerShortcutBootContext: jest.fn(),
  resumePendingShortcutRoute: async () => undefined,
  subscribePendingShortcutRoute: () => () => undefined,
}));
jest.mock('../../security/migration/envelopeMigration', () => ({
  committedEnvelope: jest.fn(async () => false),
  unlockEnvelopeSession: jest.fn(async () => undefined),
  getDefaultEnvelopeStateStore: jest.fn(),
}));

import {
  MotionProvider,
  ScreenTransition,
  StaggerItem,
  useMotionReady,
} from '../../components/JadeMotion';
import { KeyboardAwareModal } from '../../components/KeyboardAwareModal';
import { getTopModalLayer } from '../modal-layers';
import { motion } from '../../theme/design-tokens';

const pause = async (rounds = 3) => {
  for (let i = 0; i < rounds; i++) {
    await act(async () => { await Promise.resolve(); });
  }
};

/** Mount children only after MotionProvider resolved the live Reduce Motion value. */
function Ready({ children }: { children: React.ReactNode }) {
  return useMotionReady() ? <>{children}</> : null;
}

function testNode(renderer: ReactTestRenderer, testID: string) {
  const matches = renderer.root.findAll((node) => node.props?.testID === testID);
  return matches[matches.length - 1];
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

beforeEach(() => {
  mockLocale = 'ar';
  mockPathname = '/';
  mockFocused = true;
  setReduceMotion(false);
});

afterEach(() => {
  jest.restoreAllMocks();
  mockFocused = true;
  mockPathname = '/';
});

describe('v4.6.0 hotfix — ScreenTransition', () => {
  it('keeps the first frame opaque and animates only the vertical offset on focus', async () => {
    const timing = jest.spyOn(animations, 'withTiming');
    const spring = jest.spyOn(animations, 'withSpring');
    const shared = jest.spyOn(animations, 'useSharedValue');
    const renderer = await mount(
      <MotionProvider>
        <Ready>
          <ScreenTransition testID="screen-transition" style={{ flex: 1 }}>
            <View testID="screen-child" />
          </ScreenTransition>
        </Ready>
      </MotionProvider>,
    );

    const wrapper = testNode(renderer, 'screen-transition');
    expect(wrapper).toBeDefined();
    expect(StyleSheet.flatten(wrapper.props.style)).toMatchObject({ flex: 1, opacity: 1 });
    expect(renderer.root.findAll((node) => node.props?.testID === 'screen-child').length).toBeGreaterThanOrEqual(1);
    expect(shared.mock.calls.map((call) => call[0])).toContain(motion.screen.offset);
    expect(spring).not.toHaveBeenCalled();
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledWith(0, expect.objectContaining({ duration: motion.duration.sharedAxis }));
    act(() => renderer.unmount());
  });

  it('replays the entrance on blur/refocus and on pathname changes', async () => {
    const tree = () => (
      <MotionProvider>
        <Ready>
          <ScreenTransition testID="screen-transition">
            <View />
          </ScreenTransition>
        </Ready>
      </MotionProvider>
    );
    const timing = jest.spyOn(animations, 'withTiming');
    const spring = jest.spyOn(animations, 'withSpring');
    const renderer = await mount(tree());
    const expectTranslationOnly = () => {
      expect(timing).toHaveBeenCalledTimes(1);
      expect(timing).toHaveBeenCalledWith(0, expect.objectContaining({ duration: motion.duration.sharedAxis }));
      expect(spring).not.toHaveBeenCalled();
      expect(StyleSheet.flatten(testNode(renderer, 'screen-transition').props.style).opacity).toBe(1);
    };
    expectTranslationOnly();

    timing.mockClear();
    spring.mockClear();
    // Same focus, same pathname: no replay on unrelated updates.
    act(() => renderer.update(tree()));
    expect(timing).not.toHaveBeenCalled();
    expect(spring).not.toHaveBeenCalled();

    // Blur then refocus: entrance replays.
    mockFocused = false;
    act(() => renderer.update(tree()));
    expect(timing).not.toHaveBeenCalled();
    expect(StyleSheet.flatten(testNode(renderer, 'screen-transition').props.style).opacity).toBe(1);
    mockFocused = true;
    act(() => renderer.update(tree()));
    expectTranslationOnly();

    // Tab/pathname change while focused: entrance replays too.
    timing.mockClear();
    spring.mockClear();
    mockPathname = '/accounts';
    act(() => renderer.update(tree()));
    expectTranslationOnly();
    act(() => renderer.unmount());
  });

  it('never delays the tab cards behind the shared-axis entrance or refocus', async () => {
    const delay = jest.spyOn(animations, 'withDelay');
    const tree = () => (
      <MotionProvider>
        <Ready>
          <ScreenTransition variant="sharedAxisX">
            <StaggerItem entryKey="tab-card" index={0}><View testID="tab-card" /></StaggerItem>
          </ScreenTransition>
        </Ready>
      </MotionProvider>
    );
    const renderer = await mount(tree());
    mockFocused = false;
    act(() => renderer.update(tree()));
    mockFocused = true;
    act(() => renderer.update(tree()));
    expect(testNode(renderer, 'tab-card')).toBeDefined();
    expect(delay).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });

  it('re-enters StaggerItems on refocus without remounting children', async () => {
    let mounts = 0;
    function Tracked() {
      React.useEffect(() => { mounts += 1; }, []);
      return <View testID="tracked-child" />;
    }
    const tree = () => (
      <MotionProvider>
        <Ready>
          <ScreenTransition>
            <StaggerItem entryKey="a" index={0}><Tracked /></StaggerItem>
            <StaggerItem entryKey="b" index={1}><View /></StaggerItem>
          </ScreenTransition>
        </Ready>
      </MotionProvider>
    );
    const delay = jest.spyOn(animations, 'withDelay');
    const renderer = await mount(tree());
    expect(mounts).toBe(1);
    expect(delay.mock.calls.map((call) => call[0])).toEqual(expect.arrayContaining([0, motion.stagger.step]));

    delay.mockClear();
    mockFocused = false;
    act(() => renderer.update(tree()));
    mockFocused = true;
    act(() => renderer.update(tree()));
    expect(delay.mock.calls.map((call) => call[0])).toEqual(expect.arrayContaining([0, motion.stagger.step]));
    expect(mounts).toBe(1);
    expect(renderer.root.findAll((node) => node.props?.testID === 'tracked-child').length).toBeGreaterThanOrEqual(1);

    delay.mockClear();
    mockPathname = '/reports';
    act(() => renderer.update(tree()));
    expect(delay.mock.calls.map((call) => call[0])).toEqual(expect.arrayContaining([0, motion.stagger.step]));
    expect(mounts).toBe(1);
    act(() => renderer.unmount());
  });

  it('settles instantly with no timing, spring or stagger delay under Reduce Motion', async () => {
    setReduceMotion(true);
    const timing = jest.spyOn(animations, 'withTiming');
    const spring = jest.spyOn(animations, 'withSpring');
    const delay = jest.spyOn(animations, 'withDelay');
    const renderer = await mount(
      <MotionProvider>
        <Ready>
          <ScreenTransition testID="screen-transition">
            <StaggerItem entryKey="a" index={0}><View testID="screen-child" /></StaggerItem>
          </ScreenTransition>
        </Ready>
      </MotionProvider>,
    );
    expect(timing).not.toHaveBeenCalled();
    expect(spring).not.toHaveBeenCalled();
    expect(delay).not.toHaveBeenCalled();
    expect(renderer.root.findAll((node) => node.props?.testID === 'screen-child').length).toBeGreaterThanOrEqual(1);
    const wrapper = testNode(renderer, 'screen-transition');
    expect(StyleSheet.flatten(wrapper.props.style)).toMatchObject({
      opacity: 1,
      transform: [{ translateY: 0 }],
    });
    act(() => renderer.unmount());
  });

  it('is safe under React Strict Mode', async () => {
    const timing = jest.spyOn(animations, 'withTiming');
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <React.StrictMode>
          <MotionProvider>
            <Ready>
              <ScreenTransition testID="screen-transition">
                <View testID="screen-child" />
              </ScreenTransition>
            </Ready>
          </MotionProvider>
        </React.StrictMode>,
      );
      await Promise.resolve();
    });
    await pause();
    expect(renderer.root.findAll((node) => node.props?.testID === 'screen-child').length).toBeGreaterThanOrEqual(1);
    expect(StyleSheet.flatten(testNode(renderer, 'screen-transition').props.style).opacity).toBe(1);
    expect(timing).toHaveBeenCalledWith(0, expect.objectContaining({ duration: motion.duration.sharedAxis }));
    expect(timing.mock.calls.every(call => call[0] === 0)).toBe(true);
    act(() => renderer.unmount());
  });
});

describe('v4.6.0 hotfix — KeyboardAwareModal backdrop and panel motion', () => {
  it('animates the backdrop for 200ms and the sheet panel with motion.spring without duration', async () => {
    const timing = jest.spyOn(animations, 'withTiming');
    const spring = jest.spyOn(animations, 'withSpring');
    const renderer = await mount(
      <SafeAreaProvider>
        <MotionProvider>
          <Ready>
            <KeyboardAwareModal visible interactive presentation="sheet" title="عنوان" onClose={() => undefined}>
              <View testID="sheet-child" />
            </KeyboardAwareModal>
          </Ready>
        </MotionProvider>
      </SafeAreaProvider>,
    );
    const timingDurations = timing.mock.calls.map((call) =>
      (call[1] as Record<string, unknown> | undefined)?.duration);
    expect(timingDurations).toContain(motion.duration.backdrop);
    expect(motion.duration.backdrop).toBe(180);
    expect(spring.mock.calls.length).toBeGreaterThan(0);
    for (const call of spring.mock.calls) {
      const config = call[1] as Record<string, unknown>;
      expect(config).not.toHaveProperty('duration');
    }
    expect(spring.mock.calls.some((call) => {
      const config = call[1] as Record<string, unknown>;
      return config.stiffness === motion.spring.stiffness
        && config.damping === motion.spring.damping
        && config.mass === motion.spring.mass;
    })).toBe(true);
    const modalNodes = renderer.root.findAll((node) => (node.type as unknown) === 'Modal');
    expect(modalNodes.length).toBeGreaterThanOrEqual(1);
    expect(modalNodes.every((node) => node.props.animationType === 'none')).toBe(true);
    expect(renderer.root.findAllByProps({ testID: 'sheet-child' }).length).toBeGreaterThanOrEqual(1);
    act(() => renderer.unmount());
  });

  it('animates dialog scale/opacity together with the 200ms backdrop', async () => {
    const timing = jest.spyOn(animations, 'withTiming');
    const spring = jest.spyOn(animations, 'withSpring');
    const renderer = await mount(
      <SafeAreaProvider>
        <MotionProvider>
          <Ready>
            <KeyboardAwareModal visible presentation="dialog" title="عنوان" onClose={() => undefined}>
              <View testID="dialog-child" />
            </KeyboardAwareModal>
          </Ready>
        </MotionProvider>
      </SafeAreaProvider>,
    );
    const timingDurations = timing.mock.calls.map((call) =>
      (call[1] as Record<string, unknown> | undefined)?.duration);
    expect(timingDurations).toContain(motion.duration.backdrop);
    const panelAnimated = spring.mock.calls.length > 0
      || timingDurations.some((duration) => duration === motion.duration.base || duration === motion.duration.fast);
    expect(panelAnimated).toBe(true);
    const modalNodes = renderer.root.findAll((node) => (node.type as unknown) === 'Modal');
    expect(modalNodes.every((node) => node.props.animationType === 'none')).toBe(true);
    act(() => renderer.unmount());
  });

  it('preserves modal-layers ownership while mounted and releases on unmount', async () => {
    const tree = (key: string) => (
      <SafeAreaProvider>
        <MotionProvider>
          <Ready>
            <KeyboardAwareModal visible interactive presentation="sheet" title={key} onClose={() => undefined}>
              <View />
            </KeyboardAwareModal>
          </Ready>
        </MotionProvider>
      </SafeAreaProvider>
    );
    expect(getTopModalLayer()).toBe('root');
    const first = await mount(tree('first'));
    const firstLayer = getTopModalLayer();
    expect(firstLayer).not.toBe('root');
    const second = await mount(tree('second'));
    const secondLayer = getTopModalLayer();
    expect(secondLayer).not.toBe(firstLayer);

    act(() => second.unmount());
    expect(getTopModalLayer()).toBe(firstLayer);
    act(() => first.unmount());
    expect(getTopModalLayer()).toBe('root');
  });

  it('skips backdrop and panel animations under Reduce Motion', async () => {
    setReduceMotion(true);
    const timing = jest.spyOn(animations, 'withTiming');
    const spring = jest.spyOn(animations, 'withSpring');
    const renderer = await mount(
      <SafeAreaProvider>
        <MotionProvider>
          <Ready>
            <KeyboardAwareModal visible interactive presentation="sheet" title="عنوان" onClose={() => undefined}>
              <View testID="sheet-child" />
            </KeyboardAwareModal>
          </Ready>
        </MotionProvider>
      </SafeAreaProvider>,
    );
    expect(timing).not.toHaveBeenCalled();
    expect(spring).not.toHaveBeenCalled();
    expect(renderer.root.findAllByProps({ testID: 'sheet-child' }).length).toBeGreaterThanOrEqual(1);
    act(() => renderer.unmount());
  });
});
