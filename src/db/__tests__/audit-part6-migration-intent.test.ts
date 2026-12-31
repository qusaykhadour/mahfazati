// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MIXED_LEDGER_PENDING_KEY, withLedgerWrite } from '../../lib/ledger-commit';
import { commitPaymentSpaces, freshDB, getActiveDataKey, loadDB, migrateActiveSpaceToSqliteLedger,
  activateSqliteLedgerAfterVerification, saveDB, setProfileScope } from '../../lib/storage';
import { profileDataKey } from '../../lib/profiles';
import type { DB } from '../../lib/types';
import * as live from '../live-ledger';

jest.mock('@react-native-async-storage/async-storage', () => {
  const disk = new Map<string, string>();
  return { __esModule: true, default: {
    getItem: jest.fn(async (key: string) => disk.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => { disk.set(key, value); }),
    removeItem: jest.fn(async (key: string) => { disk.delete(key); }),
    getAllKeys: jest.fn(async () => [...disk.keys()]),
    multiSet: jest.fn(async (pairs: [string, string][]) => { for (const [key, value] of pairs) disk.set(key, value); }),
    multiRemove: jest.fn(async (keys: string[]) => { for (const key of keys) disk.delete(key); }),
  } };
});
jest.mock('../../lib/ledger-journal', () => ({
  recoverJournal: jest.fn(async () => undefined), prepareUndo: jest.fn(async () => 0), finishJournal: jest.fn(),
}));
jest.mock('../../lib/guarded-crypt', () => ({
  encryptText: jest.fn(async (text: string) => `enc:${text}`),
  encryptRecovery: jest.fn(async (text: string) => `enc:${text}`),
  decryptText: jest.fn(async (text: string) => text.slice(4)),
  isEncryptedPayload: (text: string) => text.startsWith('enc:'),
  getRecoveryStorageKey: () => 'mahfazati.db.recovery.v1', setCryptProfileScope: jest.fn(),
}));
jest.mock('../../lib/cleanup', () => ({ cleanupCacheDir: jest.fn(async () => undefined) }));
jest.mock('../../lib/backups', () => ({
  loadBackups: jest.fn(async () => []), saveDailyBackup: jest.fn(), setBackupProfileScope: jest.fn(),
}));
jest.mock('../../lib/profiles', () => ({
  profileDataKey: (id: string, suffix: string) => `mahfazati.profile.${id}.${suffix}`,
  getActiveProfileId: jest.fn(async () => 'live'),
  listProfiles: jest.fn(async () => ['live', 'old'].map(id => ({ id, userId: 'owner', name: id }))),
}));
jest.mock('../../lib/ledger-source', () => ({
  LEGACY_LEDGER_SPACE: 'legacy', LEDGER_SOURCE_KEY: 'mahfazati.ledger.source.v1',
  getLedgerSource: jest.fn(async (id: string) => id === 'live' ? 'sqlite' : 'async'),
  ledgerStorageId: (id: string) => id || 'legacy',
  isLiveLedgerSupported: () => true,
}));
jest.mock('../sqlite-crypto', () => ({ ensureSpaceCryptoKeys: jest.fn() }));
jest.mock('../repositories', () => ({
  createRepositories: () => ({
    accounts: { list: async () => [] }, budgetGoals: {
      listCategories: async () => [], listBudgets: async () => [], listGoals: async () => [],
    },
    debts: { list: async () => [] }, tx: { list: async () => ({ items: [] }) },
    rates: { getRateHistory: async () => [], getSettings: async () => ({}) },
  }),
  loadRecurringRules: async () => [], createLiveTransactionWriter: () => ({}),
}));
jest.mock('../live-ledger', () => ({
  ...jest.requireActual('../live-ledger'),
  migrateLiveLedger: jest.fn(async () => ({ ok: true, phase: 'verified' })),
  activateLiveLedger: jest.fn(async () => ({ ok: true })),
  readLiveLedger: jest.fn(), commitLiveLedger: jest.fn(), commitLiveLedgers: jest.fn(),
  readMixedLedgerOutbox: jest.fn(), clearMixedLedgerOutbox: jest.fn(),
  restoreLiveLedgersSnapshot: jest.fn(),
}));

function wallet(amount: number): DB {
  const db = freshDB();
  db.accounts = [{ id: 'cash', name: 'Cash', kind: 'cash', opening: 1000, currency: 'SYP' }];
  db.txs = [{ id: 'tx', kind: 'income', accountId: 'cash', amount, currency: 'SYP', date: '2026-12-01T00:00:00.000Z' }];
  db.debts = [{ id: 'debt', direction: 'owing', person: 'Person', amount: 100, paid: 0, currency: 'SYP', date: '2026-12-01' }];
  db.goals = [{ id: 'goal', name: 'Goal', target: 100, saved: 10, currency: 'SYP' }];
  return db;
}

const encrypted = (db: DB) => `enc:${JSON.stringify(db, null, 2)}`;
const writes = jest.mocked(AsyncStorage.setItem);
const multiSet = jest.mocked(AsyncStorage.multiSet);
const mockActivate = jest.mocked(live.activateLiveLedger);
const mockMigrate = jest.mocked(live.migrateLiveLedger);
const mockCommit = jest.mocked(live.commitLiveLedgers);

function barrier() {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return { wait, release };
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.multiRemove(await AsyncStorage.getAllKeys());
  setProfileScope(null);
  jest.mocked(live.readLiveLedger).mockResolvedValue(wallet(10));
});

describe('audit part 6', () => {
  it.each(['fractional amount', 'missing id', 'clamped debt', 'fractional goal'])('preserves the exact source and blocks migration: %s', async (fault) => {
    const db = wallet(10);
    if (fault === 'fractional amount') db.txs[0].amount = 10.25;
    if (fault === 'missing id') db.txs[0].id = '';
    if (fault === 'clamped debt') db.debts[0].paid = 110;
    if (fault === 'fractional goal') db.goals[0].saved = 1.5;
    const original = encrypted(db);
    const key = getActiveDataKey();
    await AsyncStorage.setItem(key, original);
    const result = await migrateActiveSpaceToSqliteLedger();
    expect(result).toMatchObject({ ok: false, reason: 'source-parity-mismatch', backupKey: expect.any(String) });
    expect(await AsyncStorage.getItem(result.backupKey!)).toBe(original);
    expect(await AsyncStorage.getItem(key)).toBe(original);
    expect(mockMigrate).not.toHaveBeenCalled();
  });

  it('passes a valid snapshot without replacing the original or a prior emergency copy', async () => {
    const db = wallet(10);
    const original = encrypted(db);
    const key = getActiveDataKey();
    const previous = 'mahfazati.ledger.pre-migration.v1';
    const old = encrypted(wallet(3));
    await AsyncStorage.setItem(previous, old);
    await AsyncStorage.setItem(key, original);
    mockMigrate.mockImplementationOnce(async options => ({
      ok: true, phase: 'verified', sourceHash: '', resumed: false, batches: 1, batchSize: 500,
      backupKey: await options.writeEmergencyBackup!(),
    }));
    const result = await migrateActiveSpaceToSqliteLedger();
    expect(result.ok).toBe(true);
    expect(await AsyncStorage.getItem(result.backupKey!)).toBe(original);
    expect(await AsyncStorage.getItem(previous)).toBe(old);
    expect(await AsyncStorage.getItem(key)).toBe(original);
    expect(mockMigrate.mock.calls[0][0].source.txs[0].amount).toBe(10);
  });

  it('encrypts the original legacy plaintext rather than a re-serialized or sanitized backup', async () => {
    const text = JSON.stringify({ ...wallet(10), version: 1 }, null, 2);
    await AsyncStorage.setItem(getActiveDataKey(), text);
    mockMigrate.mockImplementationOnce(async options => ({
      ok: true, phase: 'verified', sourceHash: '', resumed: false, batches: 1, batchSize: 500,
      backupKey: await options.writeEmergencyBackup!(),
    }));
    const result = await migrateActiveSpaceToSqliteLedger();
    expect(result.ok).toBe(true);
    expect(await AsyncStorage.getItem(result.backupKey!)).toBe(`enc:${text}`);
    expect(await AsyncStorage.getItem(getActiveDataKey())).toBe(text);
  });

  it('waits for a save already in progress before reading and verifying the activation source', async () => {
    const key = getActiveDataKey();
    const entered = barrier();
    const finish = barrier();
    await AsyncStorage.setItem(key, encrypted(wallet(10)));
    const write = writes.getMockImplementation()!;
    writes.mockImplementationOnce(async (k, value) => { entered.release(); await finish.wait; await write(k, value); });
    mockActivate.mockImplementationOnce(async (_id, source) => ({
      ok: source.txs[0].amount === 20, reason: source.txs[0].amount === 20 ? undefined : 'stale',
    }));
    const saving = saveDB(wallet(20));
    await entered.wait;
    const activating = activateSqliteLedgerAfterVerification();
    try {
      await new Promise<void>(resolve => setImmediate(resolve));
      expect(mockActivate).not.toHaveBeenCalled();
    } finally {
      finish.release();
      await saving;
      await activating;
    }
    expect(await activating).toMatchObject({ ok: true });
  });

  it('rejects activation if the original bytes change during the SQLite verification', async () => {
    await AsyncStorage.setItem(getActiveDataKey(), encrypted(wallet(10)));
    mockActivate.mockImplementationOnce(async (_id, _source, options) => {
      await AsyncStorage.setItem(getActiveDataKey(), encrypted(wallet(20)));
      return { ok: await options!.confirmSource!() };
    });
    await expect(activateSqliteLedgerAfterVerification()).resolves.toMatchObject({ ok: false });
    expect(await AsyncStorage.getItem(getActiveDataKey())).toBe(encrypted(wallet(20)));
  });

  it('replays a partial AsyncStorage write on first load without applying SQLite twice', async () => {
    const sqlDisk = new Map<string, ReadonlyMap<string, string>>();
    const asyncKey = profileDataKey('old', 'db.v2');
    const recoveryKey = profileDataKey('old', 'recovery.v1');
    const before = wallet(10);
    const after = wallet(20);
    const other = wallet(30);
    await AsyncStorage.setItem(asyncKey, encrypted(before));
    jest.mocked(live.readLiveLedger).mockResolvedValue(after);
    mockCommit.mockImplementationOnce(async (_entries, options) => {
      const intent = (options as { mixedIntent?: { id: string; writes: ReadonlyMap<string, string> } }).mixedIntent;
      if (intent) sqlDisk.set(intent.id, new Map(intent.writes));
      return new Map();
    });
    jest.mocked(live.readMixedLedgerOutbox).mockImplementation(async id => sqlDisk.get(id) ?? null);
    jest.mocked(live.clearMixedLedgerOutbox).mockImplementation(async id => { sqlDisk.delete(id); });
    const interrupted = barrier();
    const releaseOldProcess = barrier();
    multiSet.mockImplementationOnce(async entries => {
      const [key, value] = entries[0];
      await AsyncStorage.setItem(key, value);
      interrupted.release();
      // Stop before the original JS catch/finally can run, as on process death.
      await releaseOldProcess.wait;
    });
    const original = withLedgerWrite(() => commitPaymentSpaces(new Map([['live', after], ['old', other]])));
    try {
      await Promise.race([interrupted.wait, original]);
      expect(await AsyncStorage.getItem(MIXED_LEDGER_PENDING_KEY)).not.toBeNull();
      expect(sqlDisk.size).toBe(1);
      expect(await AsyncStorage.getItem(recoveryKey)).toBeNull();
      // Both stores survive process death. Reopen the ledger with a fresh coordinator and locks.
      await jest.isolateModulesAsync(async () => {
        const reopened = jest.requireActual<typeof import('../../lib/storage')>('../../lib/storage');
        const result = await reopened.loadDB();
        expect(result.ok).toBe(true);
        expect(await AsyncStorage.getItem(asyncKey)).toBe(`enc:${JSON.stringify(other)}`);
        expect(await AsyncStorage.getItem(recoveryKey)).toBe(`enc:${JSON.stringify(other)}`);
        expect(sqlDisk.size).toBe(0);
        expect(await AsyncStorage.getItem(MIXED_LEDGER_PENDING_KEY)).toBeNull();
        await expect(reopened.loadDB()).resolves.toMatchObject({ ok: true });
      });
    } finally {
      releaseOldProcess.release();
      await original;
    }
    expect(mockCommit).toHaveBeenCalledTimes(1);
    expect(live.restoreLiveLedgersSnapshot).not.toHaveBeenCalled();
  });

  it('abandons a discovery marker when SQLite never committed and preserves old AsyncStorage bytes', async () => {
    const key = profileDataKey('old', 'db.v2');
    const old = encrypted(wallet(10));
    await AsyncStorage.setItem(key, old);
    await AsyncStorage.setItem(getActiveDataKey(), old);
    mockCommit.mockRejectedValueOnce(Error('simulated-sqlite-rollback'));
    jest.mocked(live.readMixedLedgerOutbox).mockResolvedValueOnce(null);
    await expect(withLedgerWrite(() => commitPaymentSpaces(new Map([['live', wallet(20)], ['old', wallet(30)]]))))
      .rejects.toThrow('mixed-ledger-recovery-required');
    expect(await AsyncStorage.getItem(MIXED_LEDGER_PENDING_KEY)).not.toBeNull();
    await expect(loadDB({ explicitReload: true })).resolves.toMatchObject({ ok: true });
    expect(await AsyncStorage.getItem(key)).toBe(old);
    expect(await AsyncStorage.getItem(MIXED_LEDGER_PENDING_KEY)).toBeNull();
    expect(multiSet).not.toHaveBeenCalled();
  });

  it('commits the SQLite outbox and ledger revision together, and rolls both back on error', async () => {
    const actual = jest.requireActual<typeof live>('../live-ledger');
    const { DatabaseSync } = jest.requireActual<typeof import('node:sqlite')>('node:sqlite');
    const db = new DatabaseSync(':memory:');
    let abortCommit = true;
    const transact = async (task: () => Promise<void>) => {
      db.exec('BEGIN IMMEDIATE');
      try {
        await task();
        if (abortCommit) throw Error('simulated-abort-before-sqlite-commit');
        db.exec('COMMIT');
      } catch (error) { db.exec('ROLLBACK'); throw error; }
    };
    const adapter = {
      execAsync: async (sql: string) => db.exec(sql),
      getFirstAsync: async (sql: string, params: string[] = []) => db.prepare(sql).get(...params) ?? null,
      getAllAsync: async (sql: string, params: string[] = []) => db.prepare(sql).all(...params),
      runAsync: async (sql: string, params: string[] = []) => db.prepare(sql).run(...params),
      withTransactionAsync: transact,
      withExclusiveTransactionAsync: async (task: (handle: unknown) => Promise<void>) => transact(() => task(adapter)),
    };
    const handle = adapter as unknown as NonNullable<live.LiveLedgerOptions['handle']>;
    db.exec(actual.LIVE_LEDGER_TABLES_SQL);
    db.prepare('INSERT INTO live_ledger_state VALUES (?, ?, ?)').run('live', 0, 0);
    db.prepare('INSERT INTO live_ledger_meta VALUES (?, ?, ?)').run('live', '{}', 0);
    actual.__setLiveLedgerHandleForTests(handle);
    const resolveKeys = jest.fn();
    const records = new Map([
      [profileDataKey('old', 'db.v2'), 'enc:primary'], [profileDataKey('old', 'recovery.v1'), 'enc:recovery'],
    ]);
    try {
      const before = await actual.readLiveLedger('live', { resolveKeys });
      const next = { ...before!, ledgerSources: ['joined'] };
      const commit = () => actual.commitLiveLedgers(new Map([['live', next]]), {
        resolveKeys, mixedIntent: { id: '1:1', writes: records },
      });
      await expect(commit()).rejects.toThrow('simulated-abort-before-sqlite-commit');
      await expect(actual.readMixedLedgerOutbox('1:1')).resolves.toBeNull();
      expect((await actual.readLiveLedgerSnapshot('live', { resolveKeys }))?.revision).toBe(0);
      abortCommit = false;
      await commit();
      await expect(actual.readMixedLedgerOutbox('1:1')).resolves.toEqual(records);
      expect((await actual.readLiveLedgerSnapshot('live', { resolveKeys }))?.revision).toBe(1);
      await actual.clearMixedLedgerOutbox('1:1');
      await expect(actual.readMixedLedgerOutbox('1:1')).resolves.toBeNull();
    } finally {
      actual.__resetLiveLedgerForTests();
      actual.__setLiveLedgerHandleForTests(null);
      db.close();
    }
  });
});
