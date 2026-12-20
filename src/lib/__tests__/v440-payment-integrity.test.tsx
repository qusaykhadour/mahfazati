// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset } from '../../__mocks__/async-storage';
import { __reset as resetSecure } from '../../__mocks__/expo-secure-store';
import { __resetCryptStateForTests } from '../crypt';
import { StoreProvider, useStore } from '../store';
import { defaultDB, readSpaceDBSnapshot, saveDB, setProfileScope, writeSpaceDB } from '../storage';
import { ACTIVE_PROFILE_KEY, PROFILES_KEY, USERS_KEY } from '../profiles';
import { accountBalance } from '../selectors';
import { recordDebtPayment, updateDebtInSpace } from '../user-wealth';
import { mergeAccounts } from '../account-operations';
import { withoutAccount } from '../wallet-changes';
import { putMovement } from '../transfer-group';
import { dismiss as dismissUndo } from '../../context/UndoContext';
import { isDebtPayment } from '../payment-integrity';

jest.mock('expo-local-authentication', () => ({}));
const scope = 'home';
const main = 'acc-cash';
const day = '2026-01-01';

beforeEach(async () => {
  __reset();
  await resetSecure();
  __resetCryptStateForTests();
  setProfileScope(scope);
  await AsyncStorage.setItem(ACTIVE_PROFILE_KEY, scope);
  await AsyncStorage.setItem(USERS_KEY, JSON.stringify([{id:'owner', name:'Owner', createdAt:day}]));
  await AsyncStorage.setItem(PROFILES_KEY, JSON.stringify(
    [scope, 'other'].map(id => ({ id, name:id, userId:'owner', createdAt:day, lastUsedAt:day }))));
});
afterEach(() => {
  dismissUndo();
  setProfileScope(null);
});

async function pay(accountSpace = scope, amount = 30, direction: 'owing' | 'owed' = 'owing') {
  const db = defaultDB();
  db.accounts[0].opening = 200;
  db.accounts.push({ ...db.accounts[0], id:'second' });
  const debt = { id:'debt', person:'A', amount:100, currency:'SYP' as const, direction, paid:0, date:day };
  db.debts.push(debt);
  await writeSpaceDB(scope, db);
  if (accountSpace !== scope) await writeSpaceDB(accountSpace, { ...db, debts:[] });
  const request = { debt, debtSpaceId:scope, paymentId:'p1', amountMinor:amount,
    account:{ account:db.accounts[0], spaceId:accountSpace, spaceName:'Wallet' } };
  expect(await recordDebtPayment(request)).toEqual({ ok:true, paid:amount, remaining:100-amount });
  return request;
}

async function persisted(accountSpace = scope, balance = 170, paid = 30) {
  const source = await readSpaceDBSnapshot(scope);
  const target = await readSpaceDBSnapshot(accountSpace);
  expect(source.ok && target.ok).toBe(true);
  expect(source.db.debts[0].paid).toBe(paid);
  expect(accountBalance(target.db, main)).toBe(balance);
  expect(target.db.txs).toHaveLength(1);
  expect(target.db.txs[0]).toMatchObject({id:'payment-p1', paymentDebtId:'debt', paymentSpaceId:scope});
  return target.db;
}

async function withStore(run: (get: () => ReturnType<typeof useStore>) => Promise<void>) {
  const globals = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const old = globals.IS_REACT_ACT_ENVIRONMENT;
  globals.IS_REACT_ACT_ENVIRONMENT = true;
  let state!: ReturnType<typeof useStore>;
  let renderer!: ReactTestRenderer;
  function Probe() { state = useStore(); return null; }
  try {
    await act(async () => { renderer = create(<StoreProvider><Probe /></StoreProvider>); });
    expect(state.ledgerBlocked).toBe(false);
    await run(() => state);
  } finally {
    await act(async () => renderer?.unmount());
    globals.IS_REACT_ACT_ENVIRONMENT = old;
  }
}

test('standalone edit and delete preserve 170 / 30 after payment and reload', async () => {
  await pay();
  await persisted();
  await withStore(async get => {
    const original = get().db;
    await act(async () => get().updateTx('payment-p1', { amount:99, paymentDebtId:undefined }));
    expect(get().db).toBe(original);
    await act(async () => get().removeTx('payment-p1'));
    expect(get().db).toBe(original);
    await act(async () => get().reloadActiveProfile());
    expect(accountBalance(get().db, main)).toBe(170);
    expect(get().db.debts[0].paid).toBe(30);
  });
  await persisted();
});

test.each([scope, 'other'])('rejects stale ledger writes and unilateral changes in %s', async accountSpace => {
  await pay(accountSpace);
  const db = await persisted(accountSpace);
  const tx = db.txs[0];
  const changed = { ...tx, amount: 99 };
  await expect(writeSpaceDB(accountSpace, { ...db, txs: [changed] })).rejects.toThrow('linked-debt-payment');
  await expect(writeSpaceDB(accountSpace, { ...db, txs: [] })).rejects.toThrow('linked-debt-payment');
  const stale = defaultDB();
  stale.accounts[0].opening = 200;
  await expect(saveDB(stale)).rejects.toThrow('linked-debt-payment');
  expect(await updateDebtInSpace(scope, 'debt', { paid: 0 })).toBe(false);
  expect(await updateDebtInSpace(scope, 'debt', { hasLinkedPayments: false })).toBe(false);
  await persisted(accountSpace);
});

test('account deletion, account merge and movement replacement cannot detach a payment', async () => {
  await pay();
  const db = await persisted();
  expect(withoutAccount(db, main) === db).toBe(true);
  expect(mergeAccounts(db, main, 'second')).toEqual({ ok: false, reason: 'linked-payment' });
  const unlinked = { ...db.txs[0], paymentDebtId: undefined, paymentSpaceId: undefined, amount: 50 };
  expect(putMovement(db.txs, unlinked, db.settings) === db.txs).toBe(true);
  await withStore(async get => {
    const original = get().db;
    await act(async () => {
      get().removeAccount(main);
      get().removeDebt('debt');
      get().updateDebt('debt', { paid: 0 });
      get().replaceDB({ ...original, txs: [] });
    });
    expect(get().db === original).toBe(true);
  });
  await persisted();
});

test('settled collections stay settled, while archiving and ordinary transactions still work', async () => {
  await pay(scope, 100, 'owed');
  expect(await updateDebtInSpace(scope, 'debt', { archived: true })).toBe(true);
  await withStore(async get => {
    expect(get().db.debts[0].archived).toBe(true);
    await act(async () => get().removeTx('payment-p1'));
    await act(async () => {
      get().addTx({ accountId: main, amount: 5, currency: 'SYP', date: day, kind: 'expense' }, 'ordinary');
    });
    expect(accountBalance(get().db, main)).toBe(295);
    await act(async () => get().updateTx('ordinary', { amount: 10 }));
    expect(accountBalance(get().db, main)).toBe(290);
    await act(async () => get().removeTx('ordinary'));
    expect(accountBalance(get().db, main)).toBe(300);
  });
  await persisted(scope, 300, 100);
});

test('recognizes remapped payment ids and legacy rows with partial metadata', () => {
  expect(isDebtPayment({ id: 'joined_1_payment-p1', paymentDebtId: 'debt' })).toBe(true);
  expect(isDebtPayment({ id: 'payment-p1' })).toBe(true);
  expect(isDebtPayment({ paymentSpaceId: scope })).toBe(true);
  expect(isDebtPayment({ id: 'ordinary' })).toBe(false);
});

test('a later installment and its retry use the payment journal exactly once', async () => {
  const request = await pay();
  const db = await persisted();
  const next = { ...request, debt: db.debts[0], paymentId: 'p2', amountMinor: 70 };
  for (let attempt = 0; attempt < 2; attempt++) {
    expect(await recordDebtPayment(next)).toEqual({ ok: true, paid: 100, remaining: 0 });
  }
  const loaded = await readSpaceDBSnapshot(scope);
  expect(loaded.db.debts[0].paid).toBe(100);
  expect(loaded.db.txs).toHaveLength(2);
  expect(accountBalance(loaded.db, main)).toBe(100);
});

test('rejects duplicate ids, stripped links and forged payments without blocking metadata edits', async () => {
  await pay();
  const db = await persisted();
  const tx = db.txs[0];
  const stripped = { ...tx, paymentDebtId: undefined, paymentSpaceId: undefined };
  for (const txs of [[tx, stripped], [stripped], [tx, { ...tx, id: 'fake' }]]) {
    await expect(saveDB({ ...db, txs })).rejects.toThrow('linked-debt-payment');
  }
  await saveDB({ ...db, debts: [{ ...db.debts[0], note: 'updated' }] });
  expect((await persisted()).debts[0].note).toBe('updated');
});
