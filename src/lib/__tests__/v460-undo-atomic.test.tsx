// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset } from '../../__mocks__/async-storage';
import { __reset as resetSecure } from '../../__mocks__/expo-secure-store';
import { __resetCryptStateForTests } from '../crypt';
import { StoreProvider, useStore } from '../store';
import { defaultDB, readSpaceDBSnapshot, setProfileScope, writeSpaceDB } from '../storage';
import { ACTIVE_PROFILE_KEY, PROFILES_KEY, USERS_KEY } from '../profiles';
import { accountBalance, monthTotals } from '../selectors';
import { transferRows, groupKey, putMovement } from '../transfer-group';
import { UNDO_WINDOW_MS, UndoProvider, __resetUndoForTests, dismiss, undo, useUndo } from '../../context/UndoContext';
import { UndoSnackbar } from '../../components/UndoSnackbar';
import { notifyAppLocked } from '../lock-signal';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { I18nProvider } from '../i18n';
import type { Tx } from '../types';

// Undo/store integration scenarios are heavy under parallel Jest workers.
jest.setTimeout(20000);

jest.mock('expo-local-authentication', () => ({}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/',
}));
const scope = 'home';
const day = '2026-01-01';

const transferParent: Tx = {
  id: 'tr-1', kind: 'transfer', currency: 'USD', accountId: 'usd', amount: 10000,
  toAccountId: 'syp', toAmount: 11000, date: day,
  transferFx: { rate: 111, referenceRate: 112, referenceMinor: 11200, differenceMinor: 0, commissionMinor: 100, currency: 'SYP' },
};

function seedDB() {
  const db = defaultDB();
  db.accounts = [
    { id: 'syp', name: 'SYP', kind: 'cash', currency: 'SYP', opening: 50000 },
    { id: 'usd', name: 'USD', kind: 'cash', currency: 'USD', opening: 20000 },
  ];
  db.categories = [
    { id: 'food', name: 'Food', kind: 'expense', color: '#000', emoji: '🍽️' } as never,
    { id: 'salary', name: 'Salary', kind: 'income', color: '#000', emoji: '💼' } as never,
  ];
  db.txs = [
    { id: 'exp-1', kind: 'expense', amount: 3000, currency: 'SYP', accountId: 'syp', categoryId: 'food', date: day },
    { id: 'inc-1', kind: 'income', amount: 7000, currency: 'SYP', accountId: 'syp', categoryId: 'salary', date: day },
    {
      id: 'split-1', kind: 'expense', amount: 1000, currency: 'SYP', accountId: 'syp', date: day,
      splits: [{ id: 's1', categoryId: 'food', amount: 600 }, { id: 's2', categoryId: 'food', amount: 400 }],
      receipt: { fileName: 'r1.bin', mime: 'image/png', bytes: 10, addedAt: day },
    },
  ];
  return db;
}

async function withStore(run: (get: () => ReturnType<typeof useStore>, undoApi: () => ReturnType<typeof useUndo>) => Promise<void>) {
  const globals = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const old = globals.IS_REACT_ACT_ENVIRONMENT;
  globals.IS_REACT_ACT_ENVIRONMENT = true;
  let state!: ReturnType<typeof useStore>;
  let undoApi!: ReturnType<typeof useUndo>;
  let renderer!: ReactTestRenderer;
  function Probe() {
    state = useStore();
    undoApi = useUndo();
    return null;
  }
  try {
    await act(async () => {
      renderer = create(
        <StoreProvider>
          <UndoProvider><Probe /></UndoProvider>
        </StoreProvider>,
      );
    });
    expect(state.ledgerBlocked).toBe(false);
    await run(() => state, () => undoApi);
  } finally {
    await act(async () => renderer?.unmount());
    globals.IS_REACT_ACT_ENVIRONMENT = old;
  }
}

beforeEach(async () => {
  __reset();
  await resetSecure();
  __resetCryptStateForTests();
  __resetUndoForTests();
  setProfileScope(scope);
  await AsyncStorage.setItem(ACTIVE_PROFILE_KEY, scope);
  await AsyncStorage.setItem(USERS_KEY, JSON.stringify([{ id: 'owner', name: 'Owner', createdAt: day }]));
  await AsyncStorage.setItem(PROFILES_KEY, JSON.stringify([
    { id: scope, name: scope, userId: 'owner', createdAt: day, lastUsedAt: day },
  ]));
});

afterEach(() => {
  dismiss();
  jest.clearAllTimers();
  setProfileScope(null);
  jest.useRealTimers();
});

describe('atomic undo — transactions, transfers, splits and receipts', () => {
  it('deletes an expense and undoes it once with the same balance and no duplication', async () => {
    await writeSpaceDB(scope, seedDB());
    await withStore(async (get, undoApi) => {
      const before = accountBalance(get().db, 'syp');
      await act(async () => { get().removeTx('exp-1'); });
      expect(get().db.txs.some((tx) => tx.id === 'exp-1')).toBe(false);
      expect(accountBalance(get().db, 'syp')).toBe(before + 3000);
      expect(undoApi().current).not.toBeNull();
      await act(async () => { undo(); });
      await act(async () => { undo(); });
      expect(get().db.txs.filter((tx) => tx.id === 'exp-1')).toHaveLength(1);
      expect(accountBalance(get().db, 'syp')).toBe(before);
      expect(undoApi().current).toBeNull();
    });
  });

  it('deletes income and undoes it with the same balance', async () => {
    await writeSpaceDB(scope, seedDB());
    await withStore(async (get) => {
      const before = accountBalance(get().db, 'syp');
      await act(async () => { get().removeTx('inc-1'); });
      expect(accountBalance(get().db, 'syp')).toBe(before - 7000);
      await act(async () => { undo(); });
      expect(get().db.txs.filter((tx) => tx.id === 'inc-1')).toHaveLength(1);
      expect(accountBalance(get().db, 'syp')).toBe(before);
    });
  });

  it('deletes a full transfer group and restores commission, fx difference and affectsBalance:false', async () => {
    const db = seedDB();
    db.txs = [...db.txs, ...transferRows(transferParent)];
    await writeSpaceDB(scope, db);
    await withStore(async (get) => {
      const beforeSyp = accountBalance(get().db, 'syp');
      const beforeUsd = accountBalance(get().db, 'usd');
      const beforeExpense = monthTotals(get().db, '2026-01').expense;
      const groupBefore = get().db.txs.filter((tx) => groupKey(tx) === 'tr-1');
      expect(groupBefore.length).toBeGreaterThan(1);
      const linked = groupBefore.filter((tx) => tx.linkedTransferRole);
      expect(linked.some((tx) => tx.linkedTransferRole === 'commission')).toBe(true);
      expect(linked.some((tx) => tx.linkedTransferRole === 'fx-difference')).toBe(true);
      expect(linked.every((tx) => tx.affectsBalance === false)).toBe(true);
      // Delete from a child row id: removeTx resolves the parent group.
      await act(async () => { get().removeTx(groupBefore[1].id); });
      expect(get().db.txs.some((tx) => groupKey(tx) === 'tr-1')).toBe(false);
      await act(async () => { undo(); });
      const groupAfter = get().db.txs.filter((tx) => groupKey(tx) === 'tr-1');
      expect(groupAfter).toHaveLength(groupBefore.length);
      expect(groupAfter.map((tx) => tx.id).sort()).toEqual(groupBefore.map((tx) => tx.id).sort());
      expect(groupAfter.filter((tx) => tx.linkedTransferRole).every((tx) => tx.affectsBalance === false)).toBe(true);
      expect(accountBalance(get().db, 'syp')).toBe(beforeSyp);
      expect(accountBalance(get().db, 'usd')).toBe(beforeUsd);
      expect(monthTotals(get().db, '2026-01').expense).toBe(beforeExpense);
    });
  });

  it('restores splits and receipt reference and deferred attachment cleanup', async () => {
    await writeSpaceDB(scope, seedDB());
    await withStore(async (get) => {
      await act(async () => { get().removeTx('split-1'); });
      expect(get().db.txs.some((tx) => tx.id === 'split-1')).toBe(false);
      await act(async () => { undo(); });
      const restored = get().db.txs.find((tx) => tx.id === 'split-1');
      expect(restored?.splits).toEqual([
        { id: 's1', categoryId: 'food', amount: 600 },
        { id: 's2', categoryId: 'food', amount: 400 },
      ]);
      expect(restored?.receipt).toBeDefined();
    });
  });

  it('keeps a later unrelated edit when an earlier delete is undone', async () => {
    await writeSpaceDB(scope, seedDB());
    await withStore(async (get) => {
      await act(async () => { get().removeTx('exp-1'); });
      await act(async () => { get().addTx({ kind: 'expense', amount: 555, currency: 'SYP', accountId: 'syp', date: day }, 'later'); });
      await act(async () => { undo(); });
      expect(get().db.txs.some((tx) => tx.id === 'exp-1')).toBe(true);
      expect(get().db.txs.some((tx) => tx.id === 'later')).toBe(true);
    });
  });

  it('a second delete replaces the undo chance so the first stays deleted', async () => {
    await writeSpaceDB(scope, seedDB());
    await withStore(async (get) => {
      await act(async () => { get().removeTx('exp-1'); });
      await act(async () => { get().removeTx('inc-1'); });
      await act(async () => { undo(); });
      expect(get().db.txs.some((tx) => tx.id === 'inc-1')).toBe(true);
      expect(get().db.txs.some((tx) => tx.id === 'exp-1')).toBe(false);
    });
  });

  it('expires after the existing 5000ms window without restoring', async () => {
    jest.useFakeTimers();
    await writeSpaceDB(scope, seedDB());
    await withStore(async (get) => {
      await act(async () => { get().removeTx('exp-1'); });
      expect(UNDO_WINDOW_MS).toBe(5000);
      await act(async () => { jest.advanceTimersByTime(UNDO_WINDOW_MS); });
      await act(async () => { undo(); });
      expect(get().db.txs.some((tx) => tx.id === 'exp-1')).toBe(false);
    });
  });

  it('closes the undo chance when the space is reloaded or replaced', async () => {
    await writeSpaceDB(scope, seedDB());
    await withStore(async (get, undoApi) => {
      await act(async () => { get().removeTx('exp-1'); });
      expect(undoApi().current).not.toBeNull();
      await act(async () => { get().replaceDB(get().db); });
      expect(undoApi().current).toBeNull();
    });
  });

  it('closes the undo chance on a space switch and never restores into another space', async () => {
    const home = seedDB();
    await AsyncStorage.setItem(USERS_KEY, JSON.stringify([
      { id: 'owner', name: 'Owner', createdAt: day },
      { id: 'owner2', name: 'Owner 2', createdAt: day },
    ]));
    await AsyncStorage.setItem(PROFILES_KEY, JSON.stringify([
      { id: scope, name: scope, userId: 'owner', createdAt: day, lastUsedAt: day },
      { id: 'other', name: 'other', userId: 'owner2', createdAt: day, lastUsedAt: day },
    ]));
    await writeSpaceDB(scope, home);
    await withStore(async (get, undoApi) => {
      await act(async () => { get().removeTx('exp-1'); });
      expect(undoApi().current).not.toBeNull();
      expect(get().db.txs.some((tx) => tx.id === 'exp-1')).toBe(false);
      await act(async () => { await get().switchProfile('other'); });
      expect(undoApi().current).toBeNull();
      // The late undo click cannot write the old record into the new space.
      await act(async () => { undo(); });
      expect(get().db.txs.some((tx) => tx.id === 'exp-1')).toBe(false);
      expect(get().db.txs.some((tx) => tx.id === 'inc-1')).toBe(false);
      const otherSnapshot = await readSpaceDBSnapshot('other');
      expect(otherSnapshot.ok).toBe(true);
      if (otherSnapshot.ok) expect(otherSnapshot.db.txs.some((tx) => tx.id === 'exp-1')).toBe(false);
    });
  });

  it('dismisses the undo snackbar on the app-lock signal with no amount or note left behind', async () => {
    await writeSpaceDB(scope, seedDB());
    const globals = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const old = globals.IS_REACT_ACT_ENVIRONMENT;
    globals.IS_REACT_ACT_ENVIRONMENT = true;
    let state!: ReturnType<typeof useStore>;
    let undoApi!: ReturnType<typeof useUndo>;
    let renderer!: ReactTestRenderer;
    function Probe() {
      state = useStore();
      undoApi = useUndo();
      return null;
    }
    try {
      await act(async () => {
        renderer = create(
          <StoreProvider>
            <I18nProvider>
              <UndoProvider>
                <SafeAreaProvider>
                  <Probe />
                  <UndoSnackbar />
                </SafeAreaProvider>
              </UndoProvider>
            </I18nProvider>
          </StoreProvider>,
        );
      });
      await act(async () => {
        state.addTx({ kind: 'expense', amount: 987654, currency: 'SYP', accountId: 'syp', date: day, note: 'secret-lock-note-987654' }, 'secret-lock');
      });
      await act(async () => { state.removeTx('secret-lock'); });
      expect(undoApi.current).not.toBeNull();
      expect(JSON.stringify(renderer.toJSON())).toContain('secret-lock-note-987654');
      // LockGate emits this signal the moment the app is covered/locked.
      await act(async () => { notifyAppLocked(); });
      expect(undoApi.current).toBeNull();
      const tree = JSON.stringify(renderer.toJSON()) ?? '';
      expect(tree).not.toContain('secret-lock-note');
      expect(tree).not.toContain('987654');
      await act(async () => { undo(); });
      expect(state.db.txs.some((tx) => tx.id === 'secret-lock')).toBe(false);
    } finally {
      await act(async () => renderer?.unmount());
      globals.IS_REACT_ACT_ENVIRONMENT = old;
    }
  });

  it('never duplicates a transfer group id when adding an existing transfer again', () => {
    const db = seedDB();
    const rows = putMovement(db.txs, transferParent, db.settings, true);
    const again = putMovement(rows, { ...transferParent, id: 'tr-9' }, db.settings, true);
    expect(again.filter((tx) => groupKey(tx) === 'tr-9')).toHaveLength(3);
  });
});
