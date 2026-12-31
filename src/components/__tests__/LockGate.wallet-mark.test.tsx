// Copyright © 2026 Qusay Khadour. All Rights Reserved.
// src/components/__tests__/LockGate.wallet-mark.test.tsx

import React, { act } from 'react';
import { Text, View } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { LockGate } from '../LockGate';
import { ProtectedContent } from '../ProtectedContent';
import { WalletMark } from '../WalletMark';

let mockBootReady = false;
let mockBackground = '#0D1715';

jest.mock('expo-router', () => ({ usePathname: () => '/' }));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView',
  AppState: { addEventListener: () => ({ remove: jest.fn() }) },
  Platform: { OS: 'android' }, StyleSheet: { create: (styles: object) => styles },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: { View: 'AnimatedView', createAnimatedComponent: (type: string) => type },
  Easing: { out: jest.fn() }, cancelAnimation: jest.fn(),
  useSharedValue: (value: number) => React.useRef({ value }).current, useAnimatedStyle: jest.fn(),
}));
jest.mock('react-native-svg', () => ({
  __esModule: true, default: 'Svg', Circle: 'Circle', Path: 'Path', Defs: 'Defs',
  RadialGradient: 'RadialGradient', Stop: 'Stop',
}));
jest.mock('../ui', () => ({
  useTheme: () => ({ bg: mockBackground }),
  useAppLayout: () => ({ dir: 'ltr' }),
  Btn: () => null,
}));
jest.mock('../AppText', () => ({ Text: 'Text' }));
jest.mock('../JadeMotion', () => ({
  StaggerSessionProvider: ({ children }: React.PropsWithChildren) => children,
  useReducedMotionSetting: () => false,
  useMotionReady: () => false,
}));
jest.mock('../NavCapsule', () => ({ NavCapsuleProvider: ({ children }: React.PropsWithChildren) => children }));
jest.mock('../AppIcon', () => ({ AppIcon: () => null }));
jest.mock('../PINSetupModal', () => ({}));
jest.mock('../UserGate', () => ({}));
jest.mock('../UndoSnackbar', () => ({ UndoSnackbar: () => null }));
jest.mock('../recovery/ForgotPinRecoveryScreen', () => ({}));
jest.mock('../../security/recovery', () => ({ hasRecoveryKey: async () => false }));
jest.mock('../../lib/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
jest.mock('../../lib/store', () => ({ useStore: () => ({
  db: { settings: { lockEnabled: true } }, ready: true, bootReady: mockBootReady,
  ownerId: 'test-owner', profileCount: 1,
}) }));
jest.mock('../../lib/storage', () => ({ getProfileScope: () => 'test-space' }));
jest.mock('../../lib/lock-guard', () => ({
  registerBoot: async () => null, isSessionUnlocked: () => false, getSessionUserId: () => null,
  isImmediateAutoLock: () => true, resolveAutoLockMs: () => 0, armAutoAttempt: jest.fn(),
  computeLockAvailability: () => ({ biometricOffered: false }), shouldTripRenderStorm: () => false,
}));
jest.mock('../../lib/lock-trace', () => ({ trace: jest.fn() }));
jest.mock('../../lib/pending-route', () => ({ markAppLocked: jest.fn(), registerShortcutBootContext: jest.fn() }));
jest.mock('../../lib/profiles', () => ({ isUserGateRequired: async () => false, subscribeUserGate: () => () => {} }));
jest.mock('../../lib/security', () => ({ checkBiometric: async () => ({ available: false, enrolled: false }) }));
jest.mock('../../lib/haptics', () => ({}));
jest.mock('../../lib/pin-access', () => ({
  PIN_MIN_LENGTH: 4, PIN_MAX_LENGTH: 6, PIN_MAX_ATTEMPTS: 5,
  hasPinSet: async () => true,
  getPinAttemptState: async () => ({ attemptsLeft: 5, lockedUntil: 0, stage: 0 }),
}));

it.each(['#0D1715', '#F4F7F5'])('keeps the settled wallet and protected PIN gate on %s', async (bg) => {
  mockBackground = bg;
  mockBootReady = false;
  const gate = () => <LockGate><Text>Private content</Text></LockGate>;
  let renderer!: ReactTestRenderer;
  await act(async () => { renderer = create(gate()); });
  try {
    const root = renderer.root;
    const covered = () => root.findByType(ProtectedContent).props.covered;
    const marks = root.findAllByType(WalletMark);
    expect(marks).toHaveLength(2); // The opaque boot cover overlaps the locked screen.
    for (const mark of marks) expect(mark.props).toMatchObject({ size: 88, animated: false });
    expect(covered()).toBe(true);

    mockBootReady = true;
    await act(async () => { renderer.update(gate()); });
    expect(root.findByType(WalletMark).props).toMatchObject({ size: 88, animated: false });
    expect(root.findByType(View).props.style.backgroundColor).toBe(bg);
    expect(root.findByProps({ children: 'lock.pinTitle' })).toBeTruthy();
    act(() => root.findByProps({ accessibilityLabel: '1' }).props.onPress());
    expect(root.findByProps({ children: 'lock.pinNeedMore' })).toBeTruthy();
    expect(covered()).toBe(true);
  } finally {
    act(() => renderer.unmount());
  }
});
