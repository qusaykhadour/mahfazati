// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { LockGate } from '../../components/LockGate';

const mockGateRead = jest.fn<Promise<boolean>, []>();
let mockGateListener: (() => void) | undefined;
const mockUnlocked = jest.fn();

jest.mock('react-native', () => {
  const React = jest.requireActual('react');
  const host = (name: string) => (props: object) => React.createElement(name, props);
  return {
    View: host('View'), Pressable: host('Pressable'), ScrollView: host('ScrollView'),
    StyleSheet: { absoluteFill: {} }, Keyboard: { dismiss: jest.fn() },
    AppState: { addEventListener: () => ({ remove: jest.fn() }) },
  };
});
jest.mock('../../components/AppText', () => ({ Text: (props: object) => React.createElement('Text', props) }));
jest.mock('../../components/ui', () => ({
  Btn: (props: object) => React.createElement('Button', props),
  useAppLayout: () => ({ textStyle: {}, rowStyle: {}, dir: 'ltr' }),
  useTheme: () => ({ bg: '#fff', text: '#000' }),
}));
jest.mock('../../components/ProtectedContent', () => ({
  ProtectedContent: (props: object) => React.createElement('ProtectedContent', { ...props, testID: 'protected-content' }),
}));
jest.mock('../../components/BrandLogo', () => ({ BrandLogo: () => null }));
jest.mock('../../components/AppIcon', () => ({ AppIcon: () => null }));
jest.mock('../../components/PINSetupModal', () => ({ PINSetupModal: () => null }));
jest.mock('../../components/UserGate', () => ({ UserGate: () => React.createElement('UserGate', { testID: 'user-gate' }) }));
jest.mock('../../components/UndoSnackbar', () => ({ UndoSnackbar: () => null }));
jest.mock('../../components/recovery/ForgotPinRecoveryScreen', () => ({ __esModule: true, default: () => null }));
jest.mock('../storage', () => ({ getProfileScope: () => 'space' }));
jest.mock('../store', () => ({ useStore: () => ({
  db: { settings: { lockEnabled: false, biometricEnabled: false } },
  ready: true, bootReady: true, ownerId: 'user', profileCount: 1, reloadActiveProfile: jest.fn(),
}) }));
jest.mock('../i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
jest.mock('expo-router', () => ({ usePathname: () => '/' }));
jest.mock('../../security/recovery', () => ({ hasRecoveryKey: async () => false, applyRecoveredSpaceKeyAndPin: jest.fn() }));
jest.mock('../lock-signal', () => ({ notifyAppLocked: jest.fn(), subscribePinChanged: () => () => undefined }));
jest.mock('../lock-trace', () => ({ trace: jest.fn() }));
jest.mock('../security', () => ({
  checkBiometric: async () => ({ available: false, enrolled: false, label: 'fingerprint' }),
  getProfileLockEnabled: async () => false, biometricFirst: jest.fn(),
}));
jest.mock('../pin-access', () => ({
  PIN_MAX_ATTEMPTS: 5, PIN_MAX_LENGTH: 6, PIN_MIN_LENGTH: 4,
  hasPinSet: async () => false,
  getPinAttemptState: async () => ({ attemptsLeft: 5, lockedUntil: 0, stage: 0 }),
  registerPinFailure: jest.fn(), resetPinFailures: jest.fn(), verifyPin: jest.fn(),
}));
jest.mock('../profiles', () => ({
  isUserGateRequired: () => mockGateRead(), getActiveUser: async () => ({ id: 'user' }),
  subscribeUserGate: (listener: () => void) => { mockGateListener = listener; return () => { mockGateListener = undefined; }; },
  clearUserGate: jest.fn(), logoutToUserGate: jest.fn(), signInUser: jest.fn(),
}));
jest.mock('../lock-guard', () => ({
  ...jest.requireActual('../lock-guard'),
  registerBoot: async () => ({ bootLoop: false, unlockedRecently: false }),
  isSessionUnlocked: () => false, isUserSessionUnlocked: () => false,
  clearPersistedUnlock: async () => undefined,
}));
jest.mock('../pending-route', () => ({
  markAppLocked: jest.fn(), markAppUnlocked: () => mockUnlocked(),
  getPendingShortcutRoute: () => null, clearPendingShortcutRoute: jest.fn(),
  registerShortcutBootContext: jest.fn(), resumePendingShortcutRoute: async () => undefined,
  subscribePendingShortcutRoute: () => () => undefined,
}));

describe('LockGate user-gate reads with profile lock disabled', () => {
  let renderer: ReactTestRenderer;
  beforeEach(() => {
    jest.useFakeTimers();
    mockGateRead.mockReset();
    mockUnlocked.mockClear();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  });
  afterEach(async () => {
    if (renderer) await act(async () => renderer.unmount());
    jest.useRealTimers();
  });
  const covered = () => renderer.root.findByProps({ testID: 'protected-content' }).props.covered;
  const mount = async () => {
    await act(async () => { renderer = create(<LockGate><span>private-balance</span></LockGate>); });
  };

  it('keeps the protected content covered during a pending read', async () => {
    mockGateRead.mockImplementation(() => new Promise(() => undefined));
    await mount();
    expect(covered()).toBe(true);
    expect(mockUnlocked).not.toHaveBeenCalled();
  });

  it('keeps content covered after failure and offers a working retry', async () => {
    mockGateRead.mockRejectedValueOnce(Error('storage unavailable')).mockResolvedValueOnce(false);
    await mount();
    expect(covered()).toBe(true);
    expect(mockUnlocked).not.toHaveBeenCalled();
    await act(async () => { renderer.root.findAllByProps({ label: 'lock.gateRetry' })[0].props.onPress(); });
    expect(mockGateRead).toHaveBeenCalledTimes(2);
    expect(covered()).toBe(false);
    expect(mockUnlocked).toHaveBeenCalledTimes(1);
  });

  it('keeps content covered after timeout and ignores a late not-required result', async () => {
    let resolveRead!: (required: boolean) => void;
    mockGateRead.mockImplementation(() => new Promise(resolve => { resolveRead = resolve; }));
    await mount();
    await act(async () => { await jest.advanceTimersByTimeAsync(2500); });
    expect(renderer.root.findAllByProps({ label: 'lock.gateRetry' }).length).toBeGreaterThan(0);
    await act(async () => { resolveRead(false); });
    expect(covered()).toBe(true);
    expect(mockUnlocked).not.toHaveBeenCalled();
  });

  it('covers an already open profile immediately while logout is checked', async () => {
    mockGateRead.mockResolvedValueOnce(false).mockImplementation(() => new Promise(() => undefined));
    await mount();
    expect(covered()).toBe(false);
    await act(async () => { mockGateListener?.(); });
    expect(covered()).toBe(true);
    await act(async () => { await jest.advanceTimersByTimeAsync(2500); });
    expect(covered()).toBe(true);
  });

  it('keeps content covered behind the required user gate', async () => {
    mockGateRead.mockResolvedValue(true);
    await mount();
    expect(covered()).toBe(true);
    expect(renderer.root.findAllByProps({ testID: 'user-gate' }).length).toBeGreaterThan(0);
    expect(mockUnlocked).not.toHaveBeenCalled();
  });
});
