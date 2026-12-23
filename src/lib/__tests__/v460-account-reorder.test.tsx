// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset } from '../../__mocks__/async-storage';
import { __reset as resetSecure } from '../../__mocks__/expo-secure-store';
import { __resetCryptStateForTests } from '../crypt';
import { StoreProvider, useStore } from '../store';
import { defaultDB, readSpaceDBSnapshot, writeSpaceDB, setProfileScope } from '../storage';
import { ACTIVE_PROFILE_KEY, PROFILES_KEY, USERS_KEY } from '../profiles';
import { accountBalance } from '../selectors';
import { dismiss as dismissUndo, pushUndo } from '../../context/UndoContext';
import { UndoProvider, useUndo } from '../../context/UndoContext';
import {
  accountsWithOrder,
  dragTargetIndex,
  moveAccountId,
  orderAfterDrag,
  type ReorderableAccount,
} from '../account-reorder';

jest.mock('expo-local-authentication', () => ({}));
const scope = 'home';
const day = '2026-01-01';

beforeEach(async () => {
  __reset();
  await resetSecure();
  __resetCryptStateForTests();
  dismissUndo();
  setProfileScope(scope);
  await AsyncStorage.setItem(ACTIVE_PROFILE_KEY, scope);
  await AsyncStorage.setItem(USERS_KEY, JSON.stringify([{ id: 'owner', name: 'Owner', createdAt: day }]));
  await AsyncStorage.setItem(PROFILES_KEY, JSON.stringify([
    { id: scope, name: scope, userId: 'owner', createdAt: day, lastUsedAt: day },
  ]));
});

afterEach(() => {
  dismissUndo();
  setProfileScope(null);
});

function seedDB() {
  const db = defaultDB();
  db.accounts = [
    { id: 'a', name: 'A', kind: 'cash', currency: 'SYP', opening: 1000 },
    { id: 'old', name: 'Old', kind: 'bank', currency: 'SYP', opening: 500, archived: true },
    { id: 'b', name: 'B', kind: 'cash', currency: 'USD', opening: 200 },
    { id: 'c', name: 'C', kind: 'wallet', currency: 'SYP', opening: 300 },
  ];
  db.txs = [
    { id: 't1', accountId: 'a', amount: 120, currency: 'SYP', kind: 'expense', date: day },
    { id: 't2', accountId: 'c', amount: 80, currency: 'SYP', kind: 'income', date: day },
  ];
  return db;
}

describe('account reorder — pure policy', () => {
  const accounts: ReorderableAccount[] = [
    { id: 'a' }, { id: 'old', archived: true }, { id: 'b' }, { id: 'c' },
  ];

  it('moves one step up and down, and refuses out-of-range moves', () => {
    expect(moveAccountId(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveAccountId(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(moveAccountId(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moveAccountId(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c']);
    expect(moveAccountId(['a', 'b', 'c'], 'missing', 1)).toEqual(['a', 'b', 'c']);
  });

  it('orders ids after a drag between arbitrary indices', () => {
    expect(orderAfterDrag(['a', 'b', 'c', 'd'], 0, 3)).toEqual(['b', 'c', 'd', 'a']);
    expect(orderAfterDrag(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(orderAfterDrag(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });

  it('refills active slots only and keeps archived positions and identities', () => {
    const next = accountsWithOrder(accounts, ['c', 'a', 'b']);
    expect(next.map((a) => a.id)).toEqual(['c', 'old', 'a', 'b']);
    expect(next[1]).toBe(accounts[1]);
    // identical order returns the same reference (no write)
    expect(accountsWithOrder(accounts, ['a', 'b', 'c'])).toBe(accounts);
    // mismatched or duplicated ids are rejected without change
    expect(accountsWithOrder(accounts, ['a', 'b'])).toBe(accounts);
    expect(accountsWithOrder(accounts, ['a', 'a', 'b'])).toBe(accounts);
    expect(accountsWithOrder(accounts, ['a', 'b', 'old'])).toBe(accounts);
    expect(accountsWithOrder(accounts, ['a', 'b', 'x'])).toBe(accounts);
  });

  it('computes the drag target from measured card heights and gaps', () => {
    const heights = [90, 130, 96];
    expect(dragTargetIndex(heights, 0, 0, 10)).toBe(0);
    expect(dragTargetIndex(heights, 0, 125, 10)).toBe(1);
    expect(dragTargetIndex(heights, 0, 300, 10)).toBe(2);
    expect(dragTargetIndex(heights, 2, -290, 10)).toBe(0);
    expect(dragTargetIndex([], 1, 50, 10)).toBe(1);
  });
});

async function withStore(run: (get: () => ReturnType<typeof useStore>, undo: () => { current: unknown }) => Promise<void>) {
  const globals = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const old = globals.IS_REACT_ACT_ENVIRONMENT;
  globals.IS_REACT_ACT_ENVIRONMENT = true;
  let state!: ReturnType<typeof useStore>;
  let undoState!: { current: unknown };
  let renderer!: ReactTestRenderer;
  function Probe() {
    state = useStore();
    undoState = useUndo();
    return null;
  }
  try {
    await act(async () => {
      renderer = create(
        <StoreProvider>
          <UndoProvider>
            <Probe />
          </UndoProvider>
        </StoreProvider>,
      );
    });
    expect(state.ledgerBlocked).toBe(false);
    await run(() => state, () => undoState);
  } finally {
    await act(async () => renderer?.unmount());
    globals.IS_REACT_ACT_ENVIRONMENT = old;
  }
}

describe('account reorder — store update and persistence', () => {
  it('writes one reorder, keeps ids, balances, tx links, archived slot and the undo chance', async () => {
    const db = seedDB();
    await writeSpaceDB(scope, db);
    await withStore(async (get, undo) => {
      const before = get().db;
      const balances = before.accounts.map((account) => [account.id, accountBalance(before, account.id)]);
      const txIds = before.txs.map((tx) => `${tx.id}:${tx.accountId}`);
      await act(async () => { pushUndo({ label: 'pending', restore: () => undefined }); });
      expect(undo().current).not.toBeNull();
      await act(async () => { get().reorderAccounts(['c', 'a', 'b']); });
      const after = get().db;
      expect(after.accounts.map((a) => a.id)).toEqual(['c', 'old', 'a', 'b']);
      expect(after.accounts[1]).toMatchObject({ id: 'old', archived: true, opening: 500 });
      expect(after.txs.map((tx) => `${tx.id}:${tx.accountId}`)).toEqual(txIds);
      for (const [id, balance] of balances) {
        expect(accountBalance(after, id as string)).toBe(balance);
      }
      expect(undo().current).not.toBeNull();
      // Re-applying the same order is a no-op (same accounts reference).
      const accountsRef = get().db.accounts;
      await act(async () => { get().reorderAccounts(['c', 'a', 'b']); });
      expect(get().db.accounts).toBe(accountsRef);
      // Invalid set is ignored as well.
      await act(async () => { get().reorderAccounts(['a', 'b']); });
      expect(get().db.accounts).toBe(accountsRef);
    });
  });

  it('keeps the new order after reopening the stored space with unchanged balances', async () => {
    const db = seedDB();
    await writeSpaceDB(scope, db);
    const reordered = { ...db, accounts: accountsWithOrder(db.accounts, ['c', 'a', 'b']) as typeof db.accounts };
    await writeSpaceDB(scope, reordered);
    const snapshot = await readSpaceDBSnapshot(scope);
    expect(snapshot.ok).toBe(true);
    if (!snapshot.ok) return;
    expect(snapshot.db.accounts.map((a) => a.id)).toEqual(['c', 'old', 'a', 'b']);
    expect(accountBalance(snapshot.db, 'a')).toBe(accountBalance(db, 'a'));
    expect(accountBalance(snapshot.db, 'c')).toBe(accountBalance(db, 'c'));
    expect(accountBalance(snapshot.db, 'b')).toBe(accountBalance(db, 'b'));
    expect(snapshot.db.txs).toEqual(db.txs);
  });
});
