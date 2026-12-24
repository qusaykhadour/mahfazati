// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import fs from 'node:fs';
import path from 'node:path';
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
  commitPaymentSpaces,
  defaultDB,
  flushLiveSecondaryBackups,
  migrateActiveSpaceToSqliteLedger,
  readSpaceDBSnapshot,
  setProfileScope,
  writeSpaceDB,
} from '../storage';
import { ACTIVE_PROFILE_KEY, PROFILES_KEY, USERS_KEY } from '../profiles';
import { createFakeSqlite, type FakeSqlite } from '../../db/__tests__/fake-sqlite';
import {
  __resetLiveLedgerForTests,
  __setLiveLedgerHandleForTests,
  commitLiveLedger,
  commitLiveLedgers,
  ensureLiveLedgerSchemaForTests,
  migrateLiveLedger,
  readLiveLedger,
} from '../../db/live-ledger';
import { deriveSpaceKeys, setSpaceKeysResolver } from '../../db/sqlite-crypto';
import type { DB } from '../types';

jest.mock('expo-local-authentication', () => ({}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/',
}));

const resolveKeys = async (spaceId: string) =>
  deriveSpaceKeys(spaceId, 'a'.repeat(64), 'b'.repeat(64));

let fake: FakeSqlite;
const ORIGINAL_OS = Platform.OS;

function makeBaseDB(): DB {
  const db = defaultDB();
  db.accounts = [
    { id: 'acc-cash', name: 'نقداً', kind: 'cash', currency: 'SYP', opening: 100_000 },
  ];
  db.settings.hasChosenLanguage = true;
  db.settings.welcomed = true;
  return db;
}

async function seedTwoSpaces(userId = 'u1'): Promise<void> {
  await AsyncStorage.setItem(USERS_KEY, JSON.stringify([{ id: userId, name: 'Test', isAdmin: true }]));
  await AsyncStorage.setItem(
    PROFILES_KEY,
    JSON.stringify([
      { id: 's-live', userId, name: 'Live Space', createdAt: '2026-03-01T00:00:00.000Z' },
      { id: 's-async', userId, name: 'Async Space', createdAt: '2026-03-01T00:00:00.000Z' },
    ])
  );
  await AsyncStorage.setItem(ACTIVE_PROFILE_KEY, 's-live');
}

async function waitFor(condition: () => boolean, timeoutMs = 5000): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) throw Error('waitFor-timeout');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
    });
  }
}

beforeEach(async () => {
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  await flushLiveSecondaryBackups();
  resetAsyncStorage();
  resetSecureStore();
  __resetCryptStateForTests();
  __resetLiveLedgerForTests();
  fake = createFakeSqlite();
  __setLiveLedgerHandleForTests(fake);
  setSpaceKeysResolver(resolveKeys);
  await ensureLiveLedgerSchemaForTests(fake, () => 1_700_000_000_000);
});

afterEach(async () => {
  Object.defineProperty(Platform, 'OS', { value: ORIGINAL_OS, configurable: true });
  await flushLiveSecondaryBackups();
  __setLiveLedgerHandleForTests(null);
  __resetLiveLedgerForTests();
  jest.restoreAllMocks();
});

describe('Batch 1 — removeCategory integrity', () => {
  it('deletes linked budgets automatically and clears tx.categoryId without touching unrelated budgets', async () => {
    await seedTwoSpaces();
    setProfileScope('s-live');
    const seed = makeBaseDB();
    seed.budgets = [
      { id: 'b-food', categoryId: 'cat-food', month: '2026-03', capMinor: 50_000 },
      { id: 'b-bills', categoryId: 'cat-bills', month: '2026-03', capMinor: 30_000 },
    ];
    seed.txs = [
      {
        id: 't1',
        kind: 'expense',
        amount: 2_000,
        currency: 'SYP',
        accountId: 'acc-cash',
        categoryId: 'cat-food',
        date: '2026-03-01T10:00:00.000Z',
      },
    ];
    await writeSpaceDB('s-live', seed);

    let store!: ReturnType<typeof useStore>;
    let renderer!: ReactTestRenderer;
    function Probe() {
      store = useStore();
      return null;
    }
    await act(async () => {
      renderer = create(<StoreProvider><Probe /></StoreProvider>);
    });
    try {
      await waitFor(() => store.ready && store.bootReady);
      let res!: ReturnType<typeof store.removeCategory>;
      await act(async () => {
        res = store.removeCategory('cat-food');
      });
      expect(res).toEqual({ ok: true });
      expect(store.db.categories.some((c) => c.id === 'cat-food')).toBe(false);
      expect(store.db.budgets.map((b) => b.id)).toEqual(['b-bills']);
      expect(store.db.txs.find((tx) => tx.id === 't1')?.categoryId).toBeUndefined();
    } finally {
      await act(async () => {
        renderer.unmount();
      });
    }
  });

  it('blocks deletion when category is referenced in transaction splits and keeps budgets intact', async () => {
    await seedTwoSpaces();
    setProfileScope('s-live');
    const seed = makeBaseDB();
    seed.budgets = [
      { id: 'b-food', categoryId: 'cat-food', month: '2026-03', capMinor: 50_000 },
    ];
    seed.txs = [
      {
        id: 't-split',
        kind: 'expense',
        amount: 5_000,
        currency: 'SYP',
        accountId: 'acc-cash',
        date: '2026-03-01T10:00:00.000Z',
        splits: [
          { id: 'sp-1', categoryId: 'cat-food', amount: 3_000 },
          { id: 'sp-2', categoryId: 'cat-bills', amount: 2_000 },
        ],
      },
    ];
    await writeSpaceDB('s-live', seed);

    let store!: ReturnType<typeof useStore>;
    let renderer!: ReactTestRenderer;
    function Probe() {
      store = useStore();
      return null;
    }
    await act(async () => {
      renderer = create(<StoreProvider><Probe /></StoreProvider>);
    });
    try {
      await waitFor(() => store.ready && store.bootReady);
      let res!: ReturnType<typeof store.removeCategory>;
      await act(async () => {
        res = store.removeCategory('cat-food');
      });
      expect(res).toEqual({ ok: false, reason: 'used-in-splits' });
      expect(store.db.categories.some((c) => c.id === 'cat-food')).toBe(true);
      expect(store.db.budgets.map((b) => b.id)).toEqual(['b-food']);
      const splitSum = store.db.txs[0].splits!.reduce((s, r) => s + r.amount, 0);
      expect(splitSum).toBe(store.db.txs[0].amount);
    } finally {
      await act(async () => {
        renderer.unmount();
      });
    }
  });
});

describe('Batch 1 — live-ledger queue & mixed-source rollback', () => {
  it('serializes commitLiveLedgers against single-space commitLiveLedger on overlapping space', async () => {
    const dbA = makeBaseDB();
    const dbB = makeBaseDB();
    expect((await migrateLiveLedger({ spaceId: 'space-a', source: dbA, handle: fake, resolveKeys })).ok).toBe(true);
    expect((await migrateLiveLedger({ spaceId: 'space-b', source: dbB, handle: fake, resolveKeys })).ok).toBe(true);

    const nextA1: DB = {
      ...dbA,
      txs: [
        { id: 'tx-1', kind: 'expense', amount: 100, currency: 'SYP', accountId: 'acc-cash', categoryId: 'cat-food', date: '2026-03-01T10:00:00.000Z' },
      ],
    };
    const nextA2: DB = {
      ...nextA1,
      txs: [
        ...nextA1.txs,
        { id: 'tx-2', kind: 'expense', amount: 200, currency: 'SYP', accountId: 'acc-cash', categoryId: 'cat-food', date: '2026-03-01T11:00:00.000Z' },
      ],
    };

    const [multiRes, singleRes] = await Promise.all([
      commitLiveLedgers(new Map([['space-a', nextA1], ['space-b', dbB]]), { handle: fake, resolveKeys }),
      commitLiveLedger('space-a', nextA2, { handle: fake, resolveKeys }),
    ]);

    expect(multiRes.get('space-a')?.revision).toBeDefined();
    expect(singleRes.revision).toBeGreaterThan(multiRes.get('space-a')!.revision);
    const finalA = await readLiveLedger('space-a', { handle: fake, resolveKeys });
    expect(finalA?.txs.map((t) => t.id).sort()).toEqual(['tx-1', 'tx-2']);
  });

  it('rolls back SQLite space when AsyncStorage commit fails during mixed cross-space payment', async () => {
    await seedTwoSpaces();
    setProfileScope('s-live');
    const liveSeed = makeBaseDB();
    liveSeed.debts = [
      {
        id: 'd-1',
        direction: 'owing',
        person: 'Ali',
        amount: 10_000,
        paid: 0,
        currency: 'SYP',
        date: '2026-03-01T00:00:00.000Z',
      },
    ];
    await writeSpaceDB('s-live', liveSeed);
    const migrated = await migrateActiveSpaceToSqliteLedger();
    expect(migrated).toEqual(expect.objectContaining({ ok: true }));
    expect((await activateSqliteLedgerAfterVerification()).ok).toBe(true);

    const asyncSeed = makeBaseDB();
    await writeSpaceDB('s-async', asyncSeed);

    const nextLive: DB = {
      ...liveSeed,
      debts: [{ ...liveSeed.debts[0], paid: 3_000, hasLinkedPayments: true }],
    };
    const nextAsync: DB = {
      ...asyncSeed,
      txs: [
        {
          id: 'payment-p1',
          kind: 'expense',
          amount: 3_000,
          currency: 'SYP',
          accountId: 'acc-cash',
          categoryId: 'cat-other',
          paymentDebtId: 'd-1',
          paymentSpaceId: 's-live',
          date: '2026-03-01T12:00:00.000Z',
        },
      ],
    };

    const multiSetSpy = jest.spyOn(AsyncStorage, 'multiSet').mockRejectedValueOnce(Error('disk-full'));
    await expect(
      commitPaymentSpaces(
        new Map([
          ['s-live', nextLive],
          ['s-async', nextAsync],
        ])
      )
    ).rejects.toThrow();
    expect(multiSetSpy).toHaveBeenCalled();

    const afterLive = await readSpaceDBSnapshot('s-live');
    const afterAsync = await readSpaceDBSnapshot('s-async');
    expect(afterLive.ok).toBe(true);
    expect(afterAsync.ok).toBe(true);
    expect(afterLive.db.debts[0].paid).toBe(0);
    expect(afterLive.db.debts[0].hasLinkedPayments).toBeFalsy();
    expect(afterAsync.db.txs).toHaveLength(0);
  });
});

describe('Batch 1 — LockGate guards', () => {
  it('avoids stale bioReadyRef check on cold start and handles checkBiometric rejection', () => {
    const source = fs.readFileSync(
      path.join(__dirname, '..', '..', 'components', 'LockGate.tsx'),
      'utf8'
    );
    expect(source).toContain('if (deviceLock && bioEnabledRef.current)');
    expect(source).not.toContain('if (deviceLock && bioReadyRef.current)');
    expect(source).toMatch(/checkBiometric\(\)\.then\([\s\S]*?applyBiometricStatus\(status\)[\s\S]*?\}\)\.catch\(/);
  });
});
