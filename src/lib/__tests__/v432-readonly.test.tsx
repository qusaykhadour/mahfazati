// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset } from '../../__mocks__/async-storage';
import { StoreProvider, useStore } from '../store';
import { defaultDB, loadDB, saveDB, setProfileScope, writeSpaceDB } from '../storage';
import { ACTIVE_PROFILE_KEY, PROFILES_KEY, profileDataKey, importUserBundle } from '../profiles';
import { isLedgerLocked } from '../ledger-commit';
import { recordDebtPayment } from '../user-wealth';

jest.mock('expo-local-authentication', () => ({}));
jest.mock('../crypt', () => ({
  ...jest.requireActual('../crypt'),
  encryptRecovery: async () => 'test-only-recovery',
}));
const scope = 'failed';
const key = profileDataKey(scope, 'db.v2');
beforeEach(async () => {
  __reset();
  setProfileScope(scope);
  await AsyncStorage.setItem(ACTIVE_PROFILE_KEY, scope);
  await AsyncStorage.setItem(PROFILES_KEY, JSON.stringify([{ id: scope, name: 'Test', userId: 'owner' }]));
  await AsyncStorage.setItem(key, 'unreadable');
});

it('blocks edits, imports and direct writes after failed load until explicit reload', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  let store!: ReturnType<typeof useStore>;
  let renderer!: ReactTestRenderer;
  function Probe() { store = useStore(); return null; }
  await act(async () => { renderer = create(<StoreProvider><Probe /></StoreProvider>); });
  try {
    expect(store.ledgerBlocked).toBe(true);
    const original = store.db;
    await act(async () => {
      store.addTx({ kind: 'income', currency: 'SYP', amount: 10, accountId: 'acc-cash', date: '2026-01-01' });
      store.updateAccount('acc-cash', { opening: 100 });
      store.importFromText(JSON.stringify(defaultDB()));
      store.replaceDB(defaultDB());
      await store.updateSettingsNow({ hideAmounts: true });
    });
    expect(store.db).toBe(original);
    await expect(saveDB(defaultDB())).rejects.toThrow('ledger-read-only');
    await expect(writeSpaceDB(scope, defaultDB())).rejects.toThrow('ledger-read-only');
    expect(await AsyncStorage.getItem(key)).toBe('unreadable');
    const valid = defaultDB();
    valid.debts.push({ id: 'd', person: 'Test', amount: 10, paid: 0, currency: 'SYP', direction: 'owed', date: '2026-01-01' });
    await AsyncStorage.setItem(key, JSON.stringify(valid));
    expect((await loadDB()).ok).toBe(false);
    expect(await recordDebtPayment({ paymentId: 'retry', debt: valid.debts[0], debtSpaceId: scope,
      amountMinor: 5, account: { account: valid.accounts[0], spaceId: scope, spaceName: 'Test' } }))
      .toEqual({ ok: false, error: 'ledger-read-only' });
    expect(await AsyncStorage.getItem(key)).toBe(JSON.stringify(valid));
    await act(async () => { await store.reloadActiveProfile(); });
    expect(store.ledgerBlocked).toBe(false);
    expect(store.db.debts).toHaveLength(1);
  } finally { await act(async () => renderer.unmount()); }
}, 20000);

it('does not unlock on scope change, missing data or failed restore, but accepts verified restore', async () => {
  expect((await loadDB()).ok).toBe(false);
  setProfileScope('other');
  expect(isLedgerLocked('other')).toBe(false);
  setProfileScope(scope);
  await AsyncStorage.removeItem(key);
  expect((await loadDB({ explicitReload: true })).ok).toBe(false);
  await AsyncStorage.setItem(key, JSON.stringify({ accounts: [] }));
  expect((await loadDB({ explicitReload: true })).ok).toBe(false);
  const bundle = { kind: 'mahfazati-user' as const, version: 1 as const, exportedAt: '2026-01-01',
    user: { id: 'owner', name: 'Test' }, spaces: [{ id: scope, name: 'Test', db: defaultDB() }] };
  const write = jest.spyOn(AsyncStorage, 'multiSet').mockRejectedValueOnce(Error('write'));
  await expect(importUserBundle(bundle)).rejects.toThrow('write');
  write.mockRestore();
  expect(isLedgerLocked(scope)).toBe(true);
  await importUserBundle(bundle);
  expect(isLedgerLocked(scope)).toBe(false);
});
