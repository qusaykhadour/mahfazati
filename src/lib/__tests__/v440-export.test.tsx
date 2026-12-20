// Copyright © 2026 Qusay Khadour. All Rights Reserved.

import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ExportProofHost, requestExportProof } from '../../components/ExportProof';
import { notifyAppLocked, notifyPinChanged, appLockedListenerCount } from '../lock-signal';

jest.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: jest.fn() }) },
  View: 'View', Pressable: 'Pressable', StyleSheet: { create: (s: object) => s },
}));
jest.mock('../../components/KeyboardScrollView', () => ({ KeyboardActions: () => null }));
jest.mock('../../components/AppKeyboardContainer', () => ({ AppKeyboardContainer: () => null }));
jest.mock('../../components/AppModal', () => ({ Modal: () => null }));
jest.mock('../../components/AppText', () => ({ Text: 'Text' }));
jest.mock('../../components/AppIcon', () => ({ AppIcon: 'Icon' }));
jest.mock('../../components/ui', () => ({
  Btn: 'Button', Field: 'Field', useTheme: () => ({}), useAppLayout: () => ({}),
}));
jest.mock('../i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
jest.mock('../store', () => ({ useStore: () => ({ db: { settings: {} }, ownerId: 'owner' }) }));
jest.mock('../storage', () => ({ getProfileScope: () => 'space' }));
jest.mock('../security', () => ({ normalizeBiometricPreference: () => 'auto' }));
jest.mock('../pin-access', () => ({
  hasPinSet: async () => true, getPinLockoutRemainingMs: async () => 0,
}));

test('lock, changed PIN and unmount reject pending exports and clear the 60 second timer', async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
  const globals = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const old = globals.IS_REACT_ACT_ENVIRONMENT;
  globals.IS_REACT_ACT_ENVIRONMENT = true;
  let renderer!: ReactTestRenderer;
  try {
    await act(async () => { renderer = create(<ExportProofHost />); });
    for (const cancel of [notifyAppLocked, notifyPinChanged, () => renderer.unmount()]) {
      let pending!: Promise<boolean>;
      await act(async () => { pending = requestExportProof('pdf'); });
      expect(jest.getTimerCount()).toBe(1);
      await act(async () => { cancel(); });
      await expect(pending).resolves.toBe(false);
      expect(jest.getTimerCount()).toBe(0);
    }
    expect(appLockedListenerCount()).toBe(0);
  } finally {
    await act(async () => renderer?.unmount());
    globals.IS_REACT_ACT_ENVIRONMENT = old;
    jest.useRealTimers();
  }
});
