// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { Platform } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset as resetAsyncStorage } from '../../__mocks__/async-storage';
import { __reset as resetSecureStore } from '../../__mocks__/expo-secure-store';
import { __resetCryptStateForTests } from '../crypt';
import { StoreProvider, useStore } from '../store';
import {
  activateSqliteLedgerAfterVerification,
  defaultDB,
  flushLiveSecondaryBackups,
  loadDB,
  migrateActiveSpaceToSqliteLedger,
  readSpaceDBSnapshot,
  setProfileScope,
  writeSpaceDB,
} from '../storage';
import { ACTIVE_PROFILE_KEY, PROFILES_KEY, USERS_KEY } from '../profiles';
import {
  __resetHapticsForTests,
  __setHapticsClockForTests,
  __setHapticsDriverForTests,
  type HapticsDriver,
} from '../haptics';
import { createFakeSqlite, type FakeSqlite } from '../../db/__tests__/fake-sqlite';
import { __resetLiveLedgerForTests, __setLiveLedgerHandleForTests } from '../../db/live-ledger';
import { deriveSpaceKeys, setSpaceKeysResolver } from '../../db/sqlite-crypto';
import type { Tx } from '../types';

// The SQLite/AsyncStorage store scenarios are heavy under parallel Jest workers.
jest.setTimeout(20000);

jest.mock('expo-local-authentication', () => ({}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/',
}));

const ORIGINAL_OS = Platform.OS;
const scope = 'home';
const day = '2026-03-01';

const resolveKeys = async (spaceId: string) =>
  deriveSpaceKeys(spaceId, 'e'.repeat(64), 'f'.repeat(64));

let fake: FakeSqlite;
let driver: { notification: jest.Mock; impact: jest.Mock; selection: jest.Mock };
let now = 1000;

function seed(): ReturnType<typeof defaultDB> {
  const db = defaultDB();
  db.accounts = [
    { id: 'acc-cash', name: 'نقداً', kind: 'cash', currency: 'SYP', opening: 100_000 },
    { id: 'acc-cash-usd', name: 'دولار', kind: 'cash', currency: 'USD', opening: 0 },
  ];
  db.settings.hasChosenLanguage = true;
  db.settings.welcomed = true;
  return db;
}

const newTx: Tx = {
  id: 'haptic-tx',
  kind: 'expense',
  amount: 1_250,
  currency: 'SYP',
  accountId: 'acc-cash',
  categoryId: 'cat-food',
  date: '2026-03-01T10:00:00.000Z',
  note: 'حركة اختبار الرجعة',
};

async function settle(times = 4, delay = 25): Promise<void> {
  for (let index = 0; index < times; index += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, delay));
    });
  }
}

async function waitFor(condition: () => boolean, timeoutMs = 5000): Promise<void> {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw Error('waitFor-timeout');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
    });
  }
}

async function renderStore(): Promise<{
  get: () => ReturnType<typeof useStore>;
  unmount: () => Promise<void>;
}> {
  const globals = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const old = globals.IS_REACT_ACT_ENVIRONMENT;
  globals.IS_REACT_ACT_ENVIRONMENT = true;
  let state!: ReturnType<typeof useStore>;
  let renderer!: ReactTestRenderer;
  function Probe() {
    state = useStore();
    return null;
  }
  await act(async () => {
    renderer = create(
      <StoreProvider>
        <Probe />
      </StoreProvider>
    );
  });
  await waitFor(() => state.ready && state.bootReady);
  await settle();
  return {
    get: () => state,
    unmount: async () => {
      await act(async () => renderer?.unmount());
      globals.IS_REACT_ACT_ENVIRONMENT = old;
    },
  };
}

beforeEach(async () => {
  resetAsyncStorage();
  await resetSecureStore();
  __resetCryptStateForTests();
  __resetLiveLedgerForTests();
  __setLiveLedgerHandleForTests(null);
  setSpaceKeysResolver(null);
  setProfileScope(null);
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  await AsyncStorage.setItem(ACTIVE_PROFILE_KEY, scope);
  await AsyncStorage.setItem(USERS_KEY, JSON.stringify([{ id: 'owner', name: 'Owner', createdAt: day }]));
  await AsyncStorage.setItem(
    PROFILES_KEY,
    JSON.stringify([{ id: scope, name: scope, userId: 'owner', createdAt: day, lastUsedAt: day }])
  );
  fake = createFakeSqlite();
  __setLiveLedgerHandleForTests(fake);
  setSpaceKeysResolver(resolveKeys);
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

afterEach(async () => {
  await flushLiveSecondaryBackups();
  jest.clearAllTimers();
  Object.defineProperty(Platform, 'OS', { value: ORIGINAL_OS, configurable: true });
  __resetHapticsForTests();
  __resetLiveLedgerForTests();
  __setLiveLedgerHandleForTests(null);
  setSpaceKeysResolver(null);
  setProfileScope(null);
});

describe('v4.6.0 / M3 — haptic confirmation follows the durable commit', () => {
  it('fires hapticTxSaved only after a durable AsyncStorage save, never on initial load or settings-only saves', async () => {
    setProfileScope(scope);
    await writeSpaceDB(scope, seed());
    const store = await renderStore();
    try {
      await settle(6);
      expect(driver.impact).not.toHaveBeenCalled();

      const { id: _id, ...input } = newTx;
      await act(async () => {
        store.get().addTx(input, newTx.id);
      });
      await waitFor(() => driver.impact.mock.calls.length === 1);
      expect(driver.impact).toHaveBeenCalledWith('light');
      // الالتزام الدائم حصل فعلاً: الحركة تُقرأ من التخزين
      const persisted = await loadDB();
      expect(persisted.ok).toBe(true);
      expect(persisted.db.txs.some((tx) => tx.amount === 1_250)).toBe(true);

      // تعديل إعداد فقط لا يُطلق رجعة «حفظت حركة»
      now += 500;
      await act(async () => {
        store.get().updateSettings({ hideAmounts: true });
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 80));
      });
      expect(driver.impact).toHaveBeenCalledTimes(1);
    } finally {
      await store.unmount();
    }
  });

  it('does not vibrate when the SQLite commit fails; the retry after a real commit vibrates exactly once', async () => {
    setProfileScope(scope);
    await writeSpaceDB(scope, seed());
    expect((await migrateActiveSpaceToSqliteLedger()).ok).toBe(true);
    expect((await activateSqliteLedgerAfterVerification()).ok).toBe(true);
    const store = await renderStore();
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await settle(6);
      expect(driver.impact).not.toHaveBeenCalled();

      // إفشال أول كتابة داخل معاملة SQLite: لا نجاح ولا رجعة
      fake.armFailureAtWrite(1);
      const { id: _id, ...input } = newTx;
      await act(async () => {
        store.get().addTx(input, newTx.id);
      });
      await waitFor(() => store.get().autoSaveError === 'primary-save-failed');
      expect(driver.impact).not.toHaveBeenCalled();
      const failedState = await readSpaceDBSnapshot(scope);
      expect(failedState.ok).toBe(true);
      expect(failedState.db.txs.some((tx) => tx.id === newTx.id)).toBe(false);

      fake.disarmFailure();
      now += 500;
      await act(async () => {
        store.get().retryAutoSave();
      });
      await waitFor(() => driver.impact.mock.calls.length === 1);
      expect(driver.impact).toHaveBeenCalledWith('light');
      await waitFor(() => store.get().autoSaveError === undefined);
      // الحركة موجودة مرة واحدة بعد نجاح المعاملة فعلياً
      const committed = await readSpaceDBSnapshot(scope);
      expect(committed.ok).toBe(true);
      expect(committed.db.txs.filter((tx) => tx.id === newTx.id)).toHaveLength(1);
      expect(fake.count('transactions')).toBe(1);
      expect(driver.impact).toHaveBeenCalledTimes(1);
    } finally {
      log.mockRestore();
      await store.unmount();
    }
  });

  it('does not vibrate on web (no-op) even when a movement is saved', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    setProfileScope(scope);
    await writeSpaceDB(scope, seed());
    const store = await renderStore();
    try {
      await settle(4);
      const { id: _id, ...input } = newTx;
      await act(async () => {
        store.get().addTx(input, newTx.id);
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 120));
      });
      expect(driver.impact).not.toHaveBeenCalled();
    } finally {
      await store.unmount();
    }
  });
});
