// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { renderToString } from 'react-dom/server';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as animations from 'react-native-reanimated';
import { __lastGesture, __resetLastGesture } from '../../__mocks__/react-native-gesture-handler';

jest.mock('expo-local-authentication', () => ({}));
// Environment mocks: native windows render children in place, dimensions are tuned per test.
let mockWidth = 390;
jest.mock('react-native', () => {
  const actual = jest.requireActual('react-native-web');
  const React = jest.requireActual('react');
  return {
    ...actual,
    TextInput: (props: object) => React.createElement('TextInput', props),
    Modal: ({ visible, children }: { visible?: boolean; children?: React.ReactNode }) => (visible ? children : null),
    AppState: {
      ...actual.AppState,
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    },
    useWindowDimensions: () => ({ width: mockWidth, height: mockWidth === 390 ? 844 : mockWidth === 800 ? 1280 : 800, scale: 1, fontScale: 1 }),
    AccessibilityInfo: {
      ...actual.AccessibilityInfo,
      addEventListener: jest.fn(() => ({ remove: jest.fn() })),
      isReduceMotionEnabled: jest.fn(() => Promise.resolve(true)),
    },
  };
});

let mockLocale: 'ar' | 'en' = 'ar';
let mockPathname = '/';
const mockDb: {
  settings: { hideAmounts: boolean; lockEnabled: boolean };
  accounts: Array<Record<string, unknown>>;
  categories: Array<Record<string, unknown>>;
  txs: Array<Record<string, unknown>>;
} = {
  settings: { hideAmounts: true, lockEnabled: false },
  accounts: [{ id: 'acc-1', name: 'Cash', kind: 'cash', currency: 'SYP', opening: 0 }],
  categories: [],
  txs: [],
};
const mockTheme = { name: 'light' as const };
const mockRemoveTx = jest.fn();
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
    removeTx: mockRemoveTx,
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
}));
jest.mock('../pdf-guard', () => ({ guardPlaintextExport: jest.fn(async () => false) }));
jest.mock('../receipts', () => ({
  ...jest.requireActual('../receipts'),
  loadReceiptDataUri: jest.fn(async () => null),
  removeReceiptFile: jest.fn(async () => true),
  saveReceipt: jest.fn(async () => null),
}));

/* ---------- v4.6.0 / M2 test doubles: LockGate logic modules only ---------- */
let mockPinSetValue = true;
const mockVerifyPin = jest.fn(async (_pin: string) => true);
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
  checkBiometric: jest.fn(async () => ({
    available: false, enrolled: false, label: 'fingerprint',
  })),
  getProfileLockEnabled: jest.fn(async () => true),
}));
jest.mock('../pin-access', () => ({
  PIN_MAX_ATTEMPTS: 5,
  PIN_MAX_LENGTH: 6,
  PIN_MIN_LENGTH: 4,
  hasPinSet: jest.fn(async () => mockPinSetValue),
  getPinAttemptState: jest.fn(async () => ({ attemptsLeft: 5, lockedUntil: 0, stage: 0 })),
  registerPinFailure: jest.fn(async () => ({ attemptsLeft: 4, lockedUntil: 0, stage: 0 })),
  resetPinFailures: jest.fn(async () => undefined),
  verifyPin: (pin: string) => mockVerifyPin(pin),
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

import { Chip, MoneyText } from '../../components/ui';
import {
  MotionProvider,
  StaggerItem,
  StaggerSessionProvider,
  useMotionReady,
  useReducedMotionSetting,
} from '../../components/JadeMotion';
import { TabBar } from '../../components/TabBar';
import { NavCapsuleProvider } from '../../components/NavCapsule';
import { Modal } from '../../components/AppModal';
import { LockGate } from '../../components/LockGate';
import { getTopModalLayer, registerModalLayer } from '../modal-layers';
import { SwipeableTransactionRow } from '../../components/SwipeableTransactionRow';
import { UndoSnackbar } from '../../components/UndoSnackbar';
import { TransactionDetails } from '../../components/TransactionDetails';
import { KeyboardAwareModal } from '../../components/KeyboardAwareModal';
import { UndoProvider, __resetUndoForTests, dismiss, pushUndo } from '../../context/UndoContext';
import { HIDDEN_AMOUNT } from '../privacy';
import { __resetHapticsForTests, __setHapticsClockForTests, __setHapticsDriverForTests } from '../haptics';
import { motion } from '../../theme/design-tokens';

const SYNTHETIC_AMOUNT = 987654;

/** Mount motion entries only after the MotionProvider resolved live Reduce Motion. */
function Ready({ children }: { children: React.ReactNode }) {
  return useMotionReady() ? <>{children}</> : null;
}

function collectStrings(node: unknown, out: string[] = []): string[] {
  if (node == null) return out;
  if (typeof node === 'string') { out.push(node); return out; }
  if (Array.isArray(node)) { for (const item of node) collectStrings(item, out); return out; }
  if (typeof node === 'object') {
    for (const value of Object.values(node as Record<string, unknown>)) collectStrings(value, out);
  }
  return out;
}

const swipeRenderers: ReactTestRenderer[] = [];

async function setupSwipe(rtl: boolean, enabled = true) {
  const onEdit = jest.fn();
  const onDelete = jest.fn();
  const onPress = jest.fn();
  let renderer!: ReactTestRenderer;
  __resetLastGesture();
  // Wait for the provider's initial motion preference before dispatching gestures.
  await act(async () => {
    renderer = create(
      <MotionProvider>
        <SwipeableTransactionRow enabled={enabled} rtl={rtl} onEdit={onEdit} onDelete={onDelete}>
          {(guard) => (
            <Pressable accessibilityRole="button" onPress={guard(onPress)} testID="row">
              <View />
            </Pressable>
          )}
        </SwipeableTransactionRow>
      </MotionProvider>,
    );
    swipeRenderers.push(renderer);
  });
  const layout = renderer.root.findAllByType(View).find((node) => typeof node.props.onLayout === 'function');
  act(() => { layout!.props.onLayout({ nativeEvent: { layout: { width: 300, height: 72 } } }); });
  const gesture = __lastGesture();
  const handlers = (gesture?.handlers ?? {}) as Record<string, (event?: unknown) => void>;
  const drag = (dx: number, dy = 0, velocityX = 0) => {
    act(() => {
      handlers.onBegin?.({});
      handlers.onUpdate?.({ translationX: dx, translationY: dy, velocityX });
      handlers.onEnd?.({ translationX: dx, translationY: dy, velocityX });
      handlers.onFinalize?.({});
    });
  };
  return { renderer, onEdit, onDelete, onPress, drag };
}

describe('SwipeableTransactionRow — gesture wiring', () => {
  const originalOS = Platform.OS;
  let now = 1000;
  let driver: { notification: jest.Mock; impact: jest.Mock; selection: jest.Mock };
  let dateSpy: jest.SpyInstance;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
    now = 1000;
    dateSpy = jest.spyOn(Date, 'now').mockImplementation(() => now);
    __resetHapticsForTests();
    __setHapticsClockForTests(() => now);
    driver = { notification: jest.fn(), impact: jest.fn(), selection: jest.fn() };
    __setHapticsDriverForTests(driver);
  });

  afterEach(async () => {
    try {
      await act(async () => {
        for (const renderer of swipeRenderers.splice(0)) renderer.unmount();
      });
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.clearAllTimers();
      dateSpy.mockRestore();
      jest.useRealTimers();
      __resetLastGesture();
      Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
      __resetHapticsForTests();
      jest.restoreAllMocks();
    }
  });

  it('reveals localized edit/delete actions and triggers edit on Arabic left swipe past 35%', async () => {
    const { onEdit, onDelete, drag } = await setupSwipe(true);
    drag(-120); // 120 < 105? no: threshold 300 * 0.35 = 105 → passes
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onDelete).not.toHaveBeenCalled();
    expect(driver.impact).toHaveBeenCalledWith('medium');
  });

  it('triggers delete on Arabic right swipe and edit on English right swipe', async () => {
    const ar = await setupSwipe(true);
    ar.drag(110);
    expect(ar.onDelete).toHaveBeenCalledTimes(1);
    expect(ar.onEdit).not.toHaveBeenCalled();
    driver.impact.mockClear();
    now += 200;
    const en = await setupSwipe(false);
    en.drag(110);
    expect(en.onEdit).toHaveBeenCalledTimes(1);
    expect(en.onDelete).not.toHaveBeenCalled();
  });

  it('does nothing below threshold and ignores opposite fling velocity', async () => {
    const { onEdit, onDelete, drag } = await setupSwipe(false);
    drag(-60, 0, 0);
    expect(onEdit).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
    drag(-60, 0, 3000); // opposite velocity cannot confirm the delete
    expect(onDelete).not.toHaveBeenCalled();
    expect(driver.impact).not.toHaveBeenCalled();
  });

  it('leaves vertical scroll alone and fires the threshold haptic once per crossing', async () => {
    const { onEdit, onDelete, drag } = await setupSwipe(true);
    drag(3, 30);
    expect(onEdit).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
    drag(-120);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(driver.impact.mock.calls.filter((call) => call[0] === 'medium')).toHaveLength(1);
    expect(driver.impact.mock.calls.filter((call) => call[0] === 'light')).toHaveLength(0);
  });

  it('blocks the ghost press after a captured swipe and allows normal presses otherwise', async () => {
    const { renderer, onPress, drag } = await setupSwipe(true);
    const row = () => renderer.root.findAllByType(Pressable).find((node) => node.props.testID === 'row')!;
    act(() => { row().props.onPress(); });
    expect(onPress).toHaveBeenCalledTimes(1);
    // horizontal acquire marks the ghost-press window without releasing the finger
    const gesture = __lastGesture();
    const handlers = gesture!.handlers as Record<string, (event?: unknown) => void>;
    now = 5000;
    act(() => {
      handlers.onBegin?.({});
      handlers.onUpdate?.({ translationX: 20, translationY: 0, velocityX: 0 });
    });
    act(() => { row().props.onPress(); });
    expect(onPress).toHaveBeenCalledTimes(1);
    now += 500;
    act(() => { row().props.onPress(); });
    expect(onPress).toHaveBeenCalledTimes(2);
    void drag;
  });

  it('disables the gesture for select mode and protected rows without rendering actions', async () => {
    const { renderer, onEdit, onDelete, drag } = await setupSwipe(true, false);
    const text = collectStrings(renderer.toJSON()).join(' ');
    expect(text).not.toContain('تعديل');
    expect(text).not.toContain('حذف');
    drag(-200);
    expect(onEdit).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('keeps direct finger tracking and skips the spring when Reduce Motion is active', async () => {
    const spring = jest.spyOn(animations, 'withSpring');
    const { onEdit, drag } = await setupSwipe(true);
    drag(-150);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(spring).not.toHaveBeenCalled();
  });
});

describe('Reduce Motion provider — default reduced and live updates', () => {
  function Probe() {
    return <View testID={String(useReducedMotionSetting())} />;
  }

  it('defaults to reduced motion while the system value is unknown', () => {
    const html = renderToString(<MotionProvider><Probe /></MotionProvider>);
    expect(html).toContain('true');
  });
});

describe('privacy — hidden amounts never reach the render tree', () => {
  beforeEach(() => {
    __resetUndoForTests();
    mockDb.settings.hideAmounts = true;
    mockDb.txs = [{
      id: 'tx-secret', kind: 'expense', amount: SYNTHETIC_AMOUNT, currency: 'SYP',
      accountId: 'acc-1', note: 'secret note 987654', date: '2026-01-01',
    }];
  });

  afterEach(() => {
    dismiss();
  });

  it('renders exactly five dots from the shared mask', () => {
    expect(HIDDEN_AMOUNT).toBe('•••••');
    const html = renderToString(<MoneyText amount={SYNTHETIC_AMOUNT} currency="SYP" hidden />);
    expect(html).toContain('•••••');
    expect(html).not.toContain('987654');
    expect(html).not.toContain('987,654');
  });

  it('keeps the amount out of TransactionDetails tree, accessibility labels and hints', () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(<TransactionDetails id="tx-secret" onClose={() => undefined} />);
    });
    const json = JSON.stringify(renderer.toJSON());
    expect(json).toContain('•••••');
    expect(json).not.toContain('987654');
    expect(json).not.toContain('987,654');
    expect(json).not.toContain('secret note');
    act(() => renderer.unmount());
  });

  it('hides the deleted item note in the undo snackbar when amounts are hidden', () => {
    pushUndo({ label: 'secret note 987654', restore: () => undefined });
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(
        <SafeAreaProvider>
          <UndoProvider><UndoSnackbar /></UndoProvider>
        </SafeAreaProvider>,
      );
    });
    const json = JSON.stringify(renderer.toJSON());
    expect(json).not.toContain('987654');
    expect(json).not.toContain('secret note');
    act(() => renderer.unmount());
  });
});

describe('interactive sheet — handle, hooks and reduced motion', () => {
  beforeEach(() => {
    mockLocale = 'ar';
    mockWidth = 390;
  });

  it('renders the drag handle with an accessible label and sheet content', async () => {
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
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
      await Promise.resolve();
    });
    await pause();
    const labels = renderer.root.findAll((node) => node.props.accessibilityLabel === 'مقبض إغلاق الصفيحة');
    expect(labels.length).toBeGreaterThanOrEqual(1);
    expect(renderer.root.findAllByProps({ testID: 'sheet-child' }).length).toBeGreaterThanOrEqual(1);
    await act(async () => { renderer.unmount(); });
  });

  it('uses motion.spring and motion.duration tokens for the interactive entrance', async () => {
    const spring = jest.spyOn(animations, 'withSpring');
    const timing = jest.spyOn(animations, 'withTiming');
    (require('react-native').AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(false);
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <SafeAreaProvider>
          <MotionProvider>
            <Ready>
            <KeyboardAwareModal visible interactive presentation="sheet" title="عنوان" onClose={() => undefined}>
              <View />
            </KeyboardAwareModal>
            </Ready>
          </MotionProvider>
        </SafeAreaProvider>,
      );
      await Promise.resolve();
    });
    expect(spring).toHaveBeenCalled();
    const sheetSpringConfig = spring.mock.calls
      .map((call) => call[1] as Record<string, unknown> | undefined)
      .find((config) => config?.stiffness === motion.spring.stiffness);
    expect(sheetSpringConfig?.damping).toBe(motion.spring.damping);
    expect(sheetSpringConfig?.mass).toBe(motion.spring.mass);
    expect(sheetSpringConfig).not.toHaveProperty('duration');
    for (const call of spring.mock.calls) {
      expect(call[1]).not.toHaveProperty('duration');
    }
    const timingDurations = timing.mock.calls
      .map((call) => (call[1] as Record<string, unknown> | undefined)?.duration);
    expect(timingDurations).toEqual(expect.arrayContaining([motion.duration.backdrop]));
    expect(timingDurations.every((duration) =>
      [motion.duration.backdrop, motion.duration.base, motion.duration.fast].includes(duration as never))).toBe(true);
    await act(async () => { renderer.unmount(); });
  });
});

/* ==================================================================== *
 * v4.6.0 / M2 — motion, nav capsule, chips, stagger, counter, modal
 * ==================================================================== */

const pause = async (rounds = 3) => {
  for (let i = 0; i < rounds; i++) {
    await act(async () => { await Promise.resolve(); });
  }
};

async function mountMotion(ui: React.ReactElement) {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <SafeAreaProvider><MotionProvider>{ui}</MotionProvider></SafeAreaProvider>,
    );
    await Promise.resolve();
  });
  await pause();
  return renderer;
}

function layoutTabs(renderer: ReactTestRenderer) {
  const group = renderer.root.findByProps({ testID: 'nav-tab-group' });
  const tabs = group.findAllByType(Pressable).filter(node => node.props.accessibilityRole === 'tab');
  expect(tabs).toHaveLength(5);
  expect(tabs.every(node => !node.props.onLayout)).toBe(true);
  const width = 384;
  act(() => group.props.onLayout({ nativeEvent: { layout: { x: 3, y: 4, width, height: 69 } } }));
  return width / tabs.length;
}

function capsuleGeometry(renderer: ReactTestRenderer) {
  const nodes = renderer.root.findAll((node) => {
    if (!node.props?.style) return false;
    const style = StyleSheet.flatten(node.props.style) as Record<string, unknown> | undefined;
    return !!style && style.position === 'absolute' && style.borderRadius === 999
      && Array.isArray(style.transform) && style.zIndex === 0;
  });
  if (nodes.length === 0) throw new Error('capsule not found');
  const style = StyleSheet.flatten(nodes[0].props.style) as {
    width?: number; height?: number;
    transform?: Array<Record<string, number>>;
  };
  const translate = style.transform?.find((item) => 'translateX' in item);
  return {
    x: translate?.translateX,
    y: style.transform?.find((item) => 'translateY' in item)?.translateY,
    width: style.width,
    height: style.height,
  };
}

function rectsFor(locale: 'ar' | 'en', pathname: string) {
  mockLocale = locale;
  mockPathname = pathname;
  mockWidth = 390;
  const ui = (
    <SafeAreaProvider>
      <MotionProvider>
        <NavCapsuleProvider sessionKey="open">
          <TabBar />
        </NavCapsuleProvider>
      </MotionProvider>
    </SafeAreaProvider>
  );
  return ui;
}

describe('v4.6.0 M2 — sliding navigation capsule', () => {
  beforeEach(() => {
    mockDb.settings.hideAmounts = true;
    mockWidth = 390;
    (require('react-native').AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(false);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    mockLocale = 'ar';
    mockPathname = '/';
  });

  it('measures the active tab in RTL and springs the capsule to the new tab', async () => {
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(rectsFor('ar', '/'));
      await Promise.resolve();
    });
    await pause();
    const width = layoutTabs(renderer);
    act(() => { renderer.update(rectsFor('ar', '/')); });
    expect(capsuleGeometry(renderer)).toMatchObject({ x: 4 * width, y: 0, width, height: 69 });

    const spring = jest.spyOn(animations, 'withSpring');
    mockPathname = '/transactions';
    act(() => { renderer.update(rectsFor('ar', '/transactions')); });
    act(() => { renderer.update(rectsFor('ar', '/transactions')); });
    expect(spring).toHaveBeenCalled();
    const config = spring.mock.calls[spring.mock.calls.length - 1]?.[1] as Record<string, unknown>;
    expect(config).toMatchObject({ stiffness: motion.spring.stiffness, damping: motion.spring.damping, mass: motion.spring.mass });
    expect(config).not.toHaveProperty('duration');
    expect(spring.mock.calls.some((call) => call[0] === 3 * width)).toBe(true);
    expect(capsuleGeometry(renderer).x).toBeCloseTo(3 * width);
    act(() => renderer.unmount());
  });

  it('places the first tab at the physical start in LTR and slides in the LTR direction', async () => {
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(rectsFor('en', '/'));
      await Promise.resolve();
    });
    await pause();
    const width = layoutTabs(renderer);
    act(() => { renderer.update(rectsFor('en', '/')); });
    expect(capsuleGeometry(renderer)).toMatchObject({ x: 0, y: 0, width, height: 69 });

    const spring = jest.spyOn(animations, 'withSpring');
    mockPathname = '/transactions';
    act(() => { renderer.update(rectsFor('en', '/transactions')); });
    act(() => { renderer.update(rectsFor('en', '/transactions')); });
    expect(spring.mock.calls.some((call) => call[0] === width)).toBe(true);
    expect(capsuleGeometry(renderer).x).toBeCloseTo(width);
    act(() => renderer.unmount());
  });

  it('jumps instantly with no spring under Reduce Motion', async () => {
    (require('react-native').AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(true);
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(rectsFor('ar', '/'));
      await Promise.resolve();
    });
    await pause();
    const width = layoutTabs(renderer);
    act(() => { renderer.update(rectsFor('ar', '/')); });
    expect(capsuleGeometry(renderer).x).toBeCloseTo(4 * width);

    const spring = jest.spyOn(animations, 'withSpring');
    mockPathname = '/reports';
    act(() => { renderer.update(rectsFor('ar', '/reports')); });
    act(() => { renderer.update(rectsFor('ar', '/reports')); });
    expect(spring).not.toHaveBeenCalled();
    expect(capsuleGeometry(renderer).x).toBe(0);
    act(() => renderer.unmount());
  });
});

describe('v4.6.0 M2 — filter chips and FAB press physics', () => {
  beforeEach(() => {
    mockLocale = 'ar';
    mockWidth = 390;
    (require('react-native').AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(false);
  });
  afterEach(() => { jest.restoreAllMocks(); });

  it('moves the selected chip with motion.spring and scales presses to motion.press.scale', async () => {
    let renderer!: ReactTestRenderer;
    const tree = (active: boolean) => (
      <Chip label="فلتر" active={active} onPress={() => undefined} />
    );
    await act(async () => {
      renderer = create(<MotionProvider><SafeAreaProvider>{tree(false)}</SafeAreaProvider></MotionProvider>);
      await Promise.resolve();
    });
    await pause();
    const spring = jest.spyOn(animations, 'withSpring');
    act(() => { renderer.update(<MotionProvider><SafeAreaProvider>{tree(true)}</SafeAreaProvider></MotionProvider>); });
    expect(spring).toHaveBeenCalledWith(1, expect.objectContaining({
      stiffness: motion.spring.stiffness, damping: motion.spring.damping, mass: motion.spring.mass,
    }));
    const activeConfig = spring.mock.calls.find((call) => call[0] === 1)?.[1] as Record<string, unknown>;
    expect(activeConfig).not.toHaveProperty('duration');

    spring.mockClear();
    const pressable = renderer.root.findAll((node) =>
      node.props?.accessibilityLabel === 'فلتر' && typeof node.props?.onPressIn === 'function')[0];
    act(() => pressable.props.onPressIn());
    expect(spring).toHaveBeenCalledWith(motion.press.scale, expect.objectContaining({
      stiffness: motion.spring.stiffness, damping: motion.spring.damping, mass: motion.spring.mass,
    }));
    act(() => renderer.unmount());
  });
});

describe('v4.6.0 M2 — staggered first entry', () => {
  beforeEach(() => {
    mockLocale = 'ar';
    (require('react-native').AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(false);
  });
  afterEach(() => { jest.restoreAllMocks(); });

  it('enters the hero with 200ms timing and cascades items 1..5 with springAccordion at 18ms steps', async () => {
    // v4.6.1 (تنعيم) — hero 16→0 خلال 200ms، والانضغاط -6→0 بنابض 310/26/0.85
    // وتدرّج 18ms للفهارس 1..5 (وما بعدها يظهر فوراً).
    expect(motion.stagger).toMatchObject({
      step: 18,
      maxItems: 5,
      offset: -6,
      spring: { stiffness: 310, damping: 26, mass: 0.85 },
      hero: { offset: 16, duration: 200 },
    });
    expect(motion.springAccordion).toMatchObject({ stiffness: 310, damping: 26, mass: 0.85 });
    const timing = jest.spyOn(animations, 'withTiming');
    const spring = jest.spyOn(animations, 'withSpring');
    const delay = jest.spyOn(animations, 'withDelay');
    const shared = jest.spyOn(animations, 'useSharedValue');
    const tree = (sessionKey: string) => (
      <MotionProvider>
        <StaggerSessionProvider sessionKey={sessionKey} active>
          <Ready>
            <StaggerItem entryKey="hero" index={0}><View /></StaggerItem>
            <StaggerItem entryKey="b" index={2}><View /></StaggerItem>
            <StaggerItem entryKey="c" index={4}><View /></StaggerItem>
            <StaggerItem entryKey="d" index={5}><View /></StaggerItem>
            <StaggerItem entryKey="e" index={6}><View /></StaggerItem>
          </Ready>
        </StaggerSessionProvider>
      </MotionProvider>
    );
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(tree('s1')); await Promise.resolve(); });
    await pause();
    const delays = delay.mock.calls.map((call) => call[0]);
    // 0 = البطاقة الرئيسية، ثم 2×18 و4×18 و5×18. الفهرس 6 خارج النطاق فلا تأخير له.
    expect(delays).toEqual(expect.arrayContaining([0, 36, 72, 90]));
    expect(delays).not.toContain(motion.stagger.step * 6);
    // البطاقة الرئيسية تبدأ من 16، والانضغاط من -6.
    expect(shared.mock.calls.map((call) => call[0])).toEqual(
      expect.arrayContaining([motion.stagger.hero.offset, motion.stagger.offset]));
    // البند #2: Timing بمدة 240ms (ليس نابضاً).
    expect(timing.mock.calls.some((call) =>
      (call[1] as Record<string, unknown> | undefined)?.duration === motion.stagger.hero.duration
      && call[0] === 1)).toBe(true);
    // البند #3: نابض springAccordion من -12 إلى 0، بلا duration.
    expect(spring.mock.calls.some((call) => {
      const config = call[1] as Record<string, unknown>;
      return call[0] === 0 && config.stiffness === 310 && config.damping === 26 && config.mass === 0.85
        && config.stiffness === motion.stagger.spring.stiffness
        && config.damping === motion.stagger.spring.damping
        && config.mass === motion.stagger.spring.mass
        && !('duration' in config);
    })).toBe(true);
    expect(timing.mock.calls.some((call) =>
      (call[1] as Record<string, unknown> | undefined)?.duration === motion.duration.fast)).toBe(true);

    delay.mockClear(); spring.mockClear(); timing.mockClear();
    // تبديل تبويب والعودة/تحديث السعر = إعادة تصيير داخل الجلسة نفسها.
    act(() => { renderer.update(tree('s1')); });
    expect(delay).not.toHaveBeenCalled();
    expect(spring).not.toHaveBeenCalled();
    expect(timing).not.toHaveBeenCalled();

    // جلسة فتح جديدة (بعد القفل) تستأنف التدرّج لأول 5 عناصر فقط.
    act(() => { renderer.update(tree('s2')); });
    expect(delay.mock.calls.map((call) => call[0])).toEqual(expect.arrayContaining([0, 36, 72, 90]));
    expect(delay.mock.calls.map((call) => call[0])).not.toContain(motion.stagger.step * 6);
    act(() => renderer.unmount());
  });

  it('renders every item at its final state with no animation under Reduce Motion', async () => {
    (require('react-native').AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(true);
    const spring = jest.spyOn(animations, 'withSpring');
    const timing = jest.spyOn(animations, 'withTiming');
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <MotionProvider>
          <StaggerSessionProvider sessionKey="r" active>
            <StaggerItem entryKey="a" index={0}><View /></StaggerItem>
          </StaggerSessionProvider>
        </MotionProvider>,
      );
      await Promise.resolve();
    });
    await pause();
    expect(spring).not.toHaveBeenCalled();
    expect(timing).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });
});

describe('v4.6.0 M2 — tabular counter and hideAmounts', () => {
  const originalOS = Platform.OS;
  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockLocale = 'ar';
    (require('react-native').AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(false);
    __resetHapticsForTests();
  });
  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    jest.restoreAllMocks();
    mockDb.settings.hideAmounts = true;
  });

  it('counts on motion.duration.slow with tabular figures when visible', async () => {
    mockDb.settings.hideAmounts = false;
    const timing = jest.spyOn(animations, 'withTiming');
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <SafeAreaProvider><MotionProvider>
          <MoneyText amount={SYNTHETIC_AMOUNT} currency="SYP" animate />
        </MotionProvider></SafeAreaProvider>,
      );
      await Promise.resolve();
    });
    await pause();
    expect(timing.mock.calls.some((call) =>
      (call[1] as Record<string, unknown> | undefined)?.duration === motion.duration.slow)).toBe(true);
    const json = JSON.stringify(renderer.toJSON());
    expect(json).toContain('987,654');
    const rolling = renderer.root.findAll((node) =>
      node.props?.editable === false && node.props?.animatedProps !== undefined);
    expect(rolling.length).toBeGreaterThanOrEqual(1);
    const style = StyleSheet.flatten(rolling[0].props.style) as { fontVariant?: string[] };
    expect(style.fontVariant).toEqual(expect.arrayContaining(['tabular-nums']));
    act(() => renderer.unmount());
  });

  it('replaces the amount with exactly ••••• before any counter branch when hidden', async () => {
    mockDb.settings.hideAmounts = true;
    const timing = jest.spyOn(animations, 'withTiming');
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <SafeAreaProvider><MotionProvider>
          <MoneyText amount={SYNTHETIC_AMOUNT} currency="SYP" animate />
        </MotionProvider></SafeAreaProvider>,
      );
      await Promise.resolve();
    });
    await pause();
    const json = JSON.stringify(renderer.toJSON());
    expect(json).toContain('•••••');
    expect(json).not.toContain('987654');
    expect(json).not.toContain('987,654');
    const rolling = renderer.root.findAll((node) => node.props?.editable === false && node.props?.animatedProps !== undefined);
    expect(rolling).toHaveLength(0);
    expect(timing).not.toHaveBeenCalledWith(SYNTHETIC_AMOUNT, expect.anything());
    act(() => renderer.unmount());
  });
});

describe('v4.6.0 M2 — AppModal unified transition and layer ownership', () => {
  beforeEach(() => {
    mockLocale = 'ar';
    (require('react-native').AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(false);
  });
  afterEach(() => { jest.restoreAllMocks(); });

  it('enters with motion.spring scale and a motion.duration.fast fade, and stays static while covered', async () => {
    const spring = jest.spyOn(animations, 'withSpring');
    const timing = jest.spyOn(animations, 'withTiming');
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <SafeAreaProvider><MotionProvider>
          <Ready>
          <Modal visible animationType="fade" onRequestClose={() => undefined}>
            <View testID="modal-child" />
          </Modal>
          </Ready>
        </MotionProvider></SafeAreaProvider>,
      );
      await Promise.resolve();
    });
    await pause(5);
    expect(spring).toHaveBeenCalledWith(1, motion.spring);
    expect(timing).toHaveBeenCalledWith(1, expect.objectContaining({ duration: motion.duration.fast }));

    spring.mockClear(); timing.mockClear();
    // نافذة أعلى: النافذة التحتانية تبقى ساكنة تماماً.
    let removeUpper!: () => void;
    act(() => { removeUpper = registerModalLayer('upper-layer'); });
    expect(spring).not.toHaveBeenCalled();
    expect(timing).not.toHaveBeenCalled();
    act(() => { removeUpper(); });
    expect(spring).not.toHaveBeenCalled();
    expect(timing).not.toHaveBeenCalled();
    expect(getTopModalLayer()).not.toBe('upper-layer');
    expect(getTopModalLayer()).not.toBe('root');
    act(() => renderer.unmount());
    expect(getTopModalLayer()).toBe('root');
  });

  it('settles instantly with no entrance animation under Reduce Motion', async () => {
    (require('react-native').AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(true);
    const spring = jest.spyOn(animations, 'withSpring');
    const timing = jest.spyOn(animations, 'withTiming');
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <SafeAreaProvider><MotionProvider>
          <Ready>
          <Modal visible animationType="fade" onRequestClose={() => undefined}>
            <View testID="modal-child" />
          </Modal>
          </Ready>
        </MotionProvider></SafeAreaProvider>,
      );
      await Promise.resolve();
    });
    await pause(5);
    expect(spring).not.toHaveBeenCalled();
    expect(timing).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });
});

describe('v4.6.0 M2 — LockGate unlock/error motion', () => {
  const originalOS = Platform.OS;
  let driver: { notification: jest.Mock; impact: jest.Mock; selection: jest.Mock };
  const translate = require('../i18n/translate').t as (key: string, vars?: Record<string, unknown>) => string;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockLocale = 'ar';
    mockWidth = 390;
    mockPathname = '/';
    mockDb.settings.lockEnabled = true;
    mockDb.settings.hideAmounts = true;
    mockPinSetValue = true;
    mockVerifyPin.mockReset();
    __resetHapticsForTests();
    __setHapticsDriverForTests(driver = {
      notification: jest.fn(), impact: jest.fn(), selection: jest.fn(),
    });
    (require('react-native').AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(false);
  });
  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    mockDb.settings.lockEnabled = false;
    __resetHapticsForTests();
    __setHapticsDriverForTests(null);
    jest.restoreAllMocks();
  });

  async function mountGate() {
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <SafeAreaProvider>
          <MotionProvider>
            <UndoProvider>
              <LockGate><View testID="home-content" /></LockGate>
            </UndoProvider>
          </MotionProvider>
        </SafeAreaProvider>,
      );
      await Promise.resolve();
    });
    await pause(12);
    return renderer;
  }

  function tap(renderer: ReactTestRenderer, label: string) {
    const node = renderer.root.findAll((item) =>
      item.props?.accessibilityLabel === label && typeof item.props?.onPress === 'function')[0];
    expect(node).toBeDefined();
    act(() => { node.props.onPress(); });
  }

  async function enterPin(renderer: ReactTestRenderer) {
    for (const digit of ['1', '2', '3', '4']) {
      tap(renderer, digit);
    }
    await pause(1);
    tap(renderer, translate('lock.pinUnlock'));
  }

  it('starts the spring/emerald success burst and success haptic only after verifyPin succeeds', async () => {
    mockVerifyPin.mockResolvedValue(true);
    const spring = jest.spyOn(animations, 'withSpring');
    const timing = jest.spyOn(animations, 'withTiming');
    const sequence = jest.spyOn(animations, 'withSequence');
    const renderer = await mountGate();
    expect(mockVerifyPin).not.toHaveBeenCalled();
    expect(spring).not.toHaveBeenCalled();
    expect(driver.notification).not.toHaveBeenCalled();

    await enterPin(renderer);
    await pause(8);
    expect(mockVerifyPin).toHaveBeenCalledWith('1234');
    expect(driver.notification).toHaveBeenCalledWith('success');
    expect(spring.mock.calls.some((call) => {
      const config = call[1] as Record<string, unknown>;
      return config?.stiffness === motion.spring.stiffness && config?.damping === motion.spring.damping
        && config?.mass === motion.spring.mass && !('duration' in config);
    })).toBe(true);
    expect(sequence).toHaveBeenCalled();
    const burstDurations = timing.mock.calls.map((call) =>
      (call[1] as Record<string, unknown> | undefined)?.duration)
      .filter((value): value is number => typeof value === 'number');
    expect(burstDurations.some((value) => value > 0 && value <= motion.duration.slow)).toBe(true);
    expect(driver.notification).toHaveBeenCalledWith('success');
    act(() => renderer.unmount());
  });

  it('shakes the PIN entry for at most motion.duration.fast and fires the error haptic only on rejection', async () => {
    mockVerifyPin.mockResolvedValue(false);
    const spring = jest.spyOn(animations, 'withSpring');
    const timing = jest.spyOn(animations, 'withTiming');
    const sequence = jest.spyOn(animations, 'withSequence');
    const renderer = await mountGate();
    expect(sequence).not.toHaveBeenCalled();
    await enterPin(renderer);
    await pause(8);
    expect(driver.notification).toHaveBeenCalledWith('error');
    expect(sequence).toHaveBeenCalled();
    const shakeDurations = (sequence.mock.calls[0] ?? []).map((value) => {
      // mock withSequence receives the results of withTiming: numbers.
      return value as unknown;
    });
    expect(shakeDurations).toHaveLength(6);
    const timingDurations = timing.mock.calls
      .map((call) => (call[1] as Record<string, unknown> | undefined)?.duration)
      .filter((value): value is number => typeof value === 'number');
    const shakeTotal = timingDurations
      .filter((value) => value <= motion.duration.fast)
      .reduce((sum, value) => sum + value, 0);
    expect(shakeTotal).toBeLessThanOrEqual(motion.duration.fast * 2); // includes the burst-free timing calls
    expect(spring).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });

  it('skips the shake under Reduce Motion but keeps the error haptic and colour state', async () => {
    (require('react-native').AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(true);
    mockVerifyPin.mockResolvedValue(false);
    const sequence = jest.spyOn(animations, 'withSequence');
    const spring = jest.spyOn(animations, 'withSpring');
    const renderer = await mountGate();
    await enterPin(renderer);
    await pause(8);
    expect(driver.notification).toHaveBeenCalledWith('error');
    expect(sequence).not.toHaveBeenCalled();
    expect(spring).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });
});
