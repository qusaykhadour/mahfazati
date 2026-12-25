// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset as resetAsyncStorage } from '../../__mocks__/async-storage';
import { __reset as resetSecureStore } from '../../__mocks__/expo-secure-store';
import { __resetCryptStateForTests } from '../crypt';
import {
  activateSqliteLedgerAfterVerification,
  flushLiveSecondaryBackups,
  getActiveLedgerSource,
  loadDB,
  migrateActiveSpaceToSqliteLedger,
  readSpaceDBSnapshot,
  rollbackSqliteLedgerToAsync,
  saveDB,
  setProfileScope,
  writeSpaceDB,
} from '../storage';
import { ACTIVE_PROFILE_KEY, PROFILES_KEY, USERS_KEY, profileDataKey } from '../profiles';
import {
  LEGACY_LEDGER_SPACE,
  LEDGER_SOURCE_KEY,
  getLedgerSource,
  isLiveLedgerSupported,
  readLedgerSourceMap,
  setLedgerSource,
} from '../ledger-source';
import { isEncryptedPayload } from '../guarded-crypt';
import { defaultDB } from '../storage';
import type { DB, Tx } from '../types';
import { transferRows } from '../transfer-group';
import { createFakeSqlite, type FakeSqlite } from '../../db/__tests__/fake-sqlite';
import {
  __resetLiveLedgerForTests,
  __setLiveLedgerHandleForTests,
  commitLiveLedger,
  compareLedgers,
  migrateLiveLedger,
} from '../../db/live-ledger';
import { deriveSpaceKeys, setSpaceKeysResolver } from '../../db/sqlite-crypto';
import {
  decryptBackupFromMfz,
  encryptBackupToMfz,
  parseMfzHeader,
} from '../pin-crypto';
import { parseImportedDB } from '../storage';

const ORIGINAL_OS = Platform.OS;
const scope = 'home';
const other = 'other';
const DAY = '2026-03-01';

const resolveKeys = async (spaceId: string) =>
  deriveSpaceKeys(spaceId, 'c'.repeat(64), 'd'.repeat(64));

let sharedFake: FakeSqlite;

function seedLedger(): DB {
  const db = defaultDB();
  db.accounts = [
    { id: 'acc-cash', name: 'نقداً', kind: 'cash', currency: 'SYP', opening: 100_000 },
    { id: 'acc-usd', name: 'دولار', kind: 'cash', currency: 'USD', opening: 1_000 },
  ];
  db.categories = [
    { id: 'cat-food', name: 'طعام', kind: 'expense', color: '#F97316', emoji: '🍽️' },
    { id: 'cat-transport', name: 'مواصلات', kind: 'expense', color: '#0EA5E9', emoji: '🚕' },
    { id: 'cat-salary', name: 'راتب', kind: 'income', color: '#16A34A', emoji: '💼' },
  ];
  const transfer: Tx = {
    id: 'tr-storage',
    kind: 'transfer',
    currency: 'USD',
    accountId: 'acc-usd',
    amount: 100,
    toAccountId: 'acc-cash',
    toAmount: 1_400,
    date: '2026-03-02T10:00:00.000Z',
    note: 'تحويل',
  };
  db.txs = [
    {
      id: 'exp-storage',
      kind: 'expense',
      amount: 1_500,
      currency: 'SYP',
      accountId: 'acc-cash',
      categoryId: 'cat-food',
      date: DAY,
      note: 'غداء',
      splits: [
        { id: 'sp-s1', categoryId: 'cat-food', amount: 1_000 },
        { id: 'sp-s2', categoryId: 'cat-transport', amount: 500 },
      ],
    },
    {
      id: 'inc-storage',
      kind: 'income',
      amount: 50_000,
      currency: 'SYP',
      accountId: 'acc-cash',
      categoryId: 'cat-salary',
      date: '2026-03-01T09:00:00.000Z',
    },
    ...transferRows(transfer, db.settings),
  ];
  db.settings.hasChosenLanguage = true;
  db.settings.welcomed = true;
  // نمرّر البذرة عبر نفس تطبيع الاستيراد الذي يمر به المخزون الحقيقي (إعدادات
  // افتراضية/حقول محلّلة) كي تقارن المطابقة نموذجين متكافئين دلالياً.
  return parseImportedDB(JSON.stringify(db));
}

async function setupProfiles(ids: string[]): Promise<void> {
  await AsyncStorage.setItem(ACTIVE_PROFILE_KEY, ids[0]);
  await AsyncStorage.setItem(USERS_KEY, JSON.stringify([{ id: 'owner', name: 'Owner', createdAt: DAY }]));
  await AsyncStorage.setItem(
    PROFILES_KEY,
    JSON.stringify(ids.map((id) => ({ id, name: id, userId: 'owner', createdAt: DAY, lastUsedAt: DAY })))
  );
  setProfileScope(ids[0]);
}

async function resetAll(): Promise<void> {
  resetAsyncStorage();
  await resetSecureStore();
  __resetCryptStateForTests();
  __resetLiveLedgerForTests();
  __setLiveLedgerHandleForTests(null);
  setSpaceKeysResolver(null);
  setProfileScope(null);
}

describe('v4.6.0 / M3 — ledger source feature flag', () => {
  afterEach(async () => {
    Object.defineProperty(Platform, 'OS', { value: ORIGINAL_OS, configurable: true });
    await resetAll();
  });

  it('defaults to async for every space and flips only the chosen space', async () => {
    await resetAll();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    expect(await getLedgerSource('a')).toBe('async');
    expect(await getLedgerSource(null)).toBe('async');
    await setLedgerSource('a', 'sqlite');
    expect(await getLedgerSource('a')).toBe('sqlite');
    expect(await getLedgerSource('b')).toBe('async');
    expect(await readLedgerSourceMap()).toEqual({ a: 'sqlite' });
    await setLedgerSource('a', 'async');
    expect(await getLedgerSource('a')).toBe('async');
    expect(JSON.parse((await AsyncStorage.getItem(LEDGER_SOURCE_KEY)) ?? '{}')).toEqual({});
    expect(LEGACY_LEDGER_SPACE).toBe('legacy-space');
  });

  it('is a complete no-op on web: sqlite can neither be read nor activated', async () => {
    await resetAll();
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    expect(isLiveLedgerSupported()).toBe(false);
    await expect(setLedgerSource('a', 'sqlite')).rejects.toThrow('sqlite-ledger-web-unsupported');
    expect(await getLedgerSource('a')).toBe('async');
    // حتى لو حُقن العلم في التخزين من نسخة أخرى، الويب يتجاهله
    await AsyncStorage.setItem(LEDGER_SOURCE_KEY, JSON.stringify({ a: 'sqlite' }));
    expect(await getLedgerSource('a')).toBe('async');
  });
});

describe('v4.6.0 / M3 — storage switch after verified migration', () => {
  beforeEach(async () => {
    await resetAll();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    setSpaceKeysResolver(resolveKeys);
    sharedFake = createFakeSqlite();
    __setLiveLedgerHandleForTests(sharedFake);
    await setupProfiles([scope]);
  });

  afterEach(async () => {
    await flushLiveSecondaryBackups();
    Object.defineProperty(Platform, 'OS', { value: ORIGINAL_OS, configurable: true });
    await resetAll();
  });

  it('migrates, verifies, activates, writes row-level, keeps the source bytes untouched, and rolls back by flag', async () => {
    const seed = seedLedger();
    await writeSpaceDB(scope, seed);
    const dataKey = profileDataKey(scope, 'db.v2');
    const sourceRaw = await AsyncStorage.getItem(dataKey);
    expect(sourceRaw).not.toBeNull();
    expect(await getActiveLedgerSource()).toBe('async');

    const report = await migrateActiveSpaceToSqliteLedger();
    expect(report.ok).toBe(true);
    expect(report.phase).toBe('verified');
    expect(report.verify?.ok).toBe(true);
    expect(report.verify?.differences).toEqual([]);
    // لم يُقلب العلم بعد: الافتراضي يبقى async حتى التفعيل المنفصل
    expect(await getActiveLedgerSource()).toBe('async');

    const preBackup = await AsyncStorage.getItem(profileDataKey(scope, 'ledger.pre-migration.v1'));
    expect(preBackup).not.toBeNull();
    expect(isEncryptedPayload(preBackup!)).toBe(true);
    expect(preBackup).not.toContain('exp-storage');

    const beforeReload = await loadDB();
    expect(beforeReload.ok).toBe(true);
    expect(compareLedgers(seed, beforeReload.db).ok).toBe(true);

    const activation = await activateSqliteLedgerAfterVerification();
    expect(activation).toEqual({ ok: true, reason: undefined });
    expect(await getActiveLedgerSource()).toBe('sqlite');
    const loaded = await loadDB();
    expect(loaded.ok).toBe(true);
    expect(compareLedgers(seed, loaded.db).ok).toBe(true);

    // أول كتابة صفّية: حركة جديدة بتقسيماتها تُدرج في SQLite بينما حمولة المصدر لا تتغير بايتاً
    const newTx: Tx = {
      id: 'live-new',
      kind: 'expense',
      amount: 700,
      currency: 'SYP',
      accountId: 'acc-cash',
      categoryId: 'cat-food',
      date: '2026-03-03T10:00:00.000Z',
      note: 'حركة جديدة',
      splits: [
        { id: 'sp-n1', categoryId: 'cat-food', amount: 400 },
        { id: 'sp-n2', categoryId: 'cat-transport', amount: 300 },
      ],
    };
    await saveDB({ ...loaded.db, txs: [newTx, ...loaded.db.txs] });
    await flushLiveSecondaryBackups();
    expect(await AsyncStorage.getItem(dataKey)).toBe(sourceRaw);

    const afterSave = await loadDB();
    expect(afterSave.ok).toBe(true);
    expect(afterSave.db.txs.find((tx) => tx.id === 'live-new')?.splits).toEqual(newTx.splits);
    expect(compareLedgers(sourceWithSeedPlus(seed, newTx), afterSave.db).ok).toBe(true);

    // قراءة/كتابة مساحة أخرى عبر الـ snapshot تستعمل SQLite أيضاً
    const snapshot = await readSpaceDBSnapshot(scope);
    expect(snapshot.ok).toBe(true);
    expect(snapshot.db.txs.some((tx) => tx.id === 'live-new')).toBe(true);
    await writeSpaceDB(scope, {
      ...snapshot.db,
      settings: { ...snapshot.db.settings, hideAmounts: true },
    });
    await flushLiveSecondaryBackups();
    expect((await loadDB()).db.settings.hideAmounts).toBe(true);
    expect(await AsyncStorage.getItem(dataKey)).toBe(sourceRaw);

    // الرجوع الآمن (v4.6.4): يدمج/ينسخ أحدث حالة SQLite إلى AsyncStorage بتحقق قبل قلب العلم
    const rolled = await rollbackSqliteLedgerToAsync();
    expect(rolled).toEqual({ ok: true, synced: true });
    expect(await getActiveLedgerSource()).toBe('async');
    const rolledBack = await loadDB();
    expect(rolledBack.ok).toBe(true);
    // كل ما كُتب بعد التفعيل محفوظ بلا أي فقدان (لا حركة مفقودة ولا إعداد ضائع)
    expect(rolledBack.db.txs.some((tx) => tx.id === 'live-new')).toBe(true);
    expect(rolledBack.db.settings.hideAmounts).toBe(true);
    expect(compareLedgers(
      { ...sourceWithSeedPlus(seed, newTx), settings: { ...seed.settings, hideAmounts: true } },
      rolledBack.db
    ).ok).toBe(true);
    // حمولة المصدر جرى تحديثها فعلياً بنسخة مشفّرة بعد التحقق
    const syncedRaw = await AsyncStorage.getItem(dataKey);
    expect(syncedRaw).not.toBeNull();
    expect(syncedRaw).not.toBe(sourceRaw);
    expect(isEncryptedPayload(syncedRaw!)).toBe(true);
  });

  it('keeps sqlite active (fail-closed) when rollback write verification fails', async () => {
    const seed = seedLedger();
    await writeSpaceDB(scope, seed);
    expect((await migrateActiveSpaceToSqliteLedger()).ok).toBe(true);
    expect((await activateSqliteLedgerAfterVerification()).ok).toBe(true);
    expect(await getActiveLedgerSource()).toBe('sqlite');

    const origSetItem = AsyncStorage.setItem;
    const spy = jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (k, v) => {
      if (k === profileDataKey(scope, 'db.v2')) throw new Error('disk-full');
      return origSetItem(k, v);
    });
    try {
      const rolled = await rollbackSqliteLedgerToAsync();
      expect(rolled.ok).toBe(false);
      expect(rolled.synced).toBe(false);
      expect(await getActiveLedgerSource()).toBe('sqlite');
    } finally {
      spy.mockRestore();
    }
  });

  it('refuses activation when no verified migration exists for the current source', async () => {
    const seed = seedLedger();
    await writeSpaceDB(scope, seed);
    const activation = await activateSqliteLedgerAfterVerification();
    expect(activation.ok).toBe(false);
    expect(activation.reason).toBe('migration-not-verified');
    expect(await getActiveLedgerSource()).toBe('async');
  });

  it('serializes two sqlite spaces in one atomic payment commit and leaves their sources untouched', async () => {
    await setupProfiles([scope, other]);
    setProfileScope(scope);
    const homeSeed = seedLedger();
    const otherSeed = seedLedger();
    // المساحتان لنفس المالك ومدمجتان سلفاً في دفتر موحّد (نفس ما يفعله joinOwnedLedger)
    homeSeed.ledgerSources = [other];
    otherSeed.ledgerSources = [scope];
    otherSeed.txs = otherSeed.txs.map((tx) =>
      tx.id === 'inc-storage' ? { ...tx, accountId: 'acc-cash', note: 'دخل المساحة الثانية' } : tx
    );
    await writeSpaceDB(scope, homeSeed);
    await writeSpaceDB(other, otherSeed);
    const homeRaw = await AsyncStorage.getItem(profileDataKey(scope, 'db.v2'));
    const otherRaw = await AsyncStorage.getItem(profileDataKey(other, 'db.v2'));

    expect((await migrateActiveSpaceToSqliteLedger()).ok).toBe(true);
    expect((await activateSqliteLedgerAfterVerification()).ok).toBe(true);
    const otherLoaded = await readSpaceDBSnapshot(other);
    expect(otherLoaded.ok).toBe(true);
    const fakeReport = await migrateLiveLedger({
      spaceId: other,
      source: otherLoaded.db,
      resolveKeys,
      writeEmergencyBackup: async () => 'other-backup',
    });
    expect(fakeReport.ok).toBe(true);
    await setLedgerSource(other, 'sqlite');

    const home = await readSpaceDBSnapshot(scope);
    expect(home.ok).toBe(true);
    const changes = new Map<string, DB>();
    changes.set(scope, {
      ...home.db,
      txs: [
        {
          id: 'payment-p9',
          kind: 'income',
          amount: 250,
          currency: 'SYP',
          accountId: 'acc-cash',
          paymentDebtId: 'debt-x',
          paymentSpaceId: other,
          date: '2026-03-04T10:00:00.000Z',
        },
        ...home.db.txs,
      ],
    });
    changes.set(other, {
      ...otherLoaded.db,
      debts: [
        {
          id: 'debt-x',
          direction: 'owed',
          person: 'صديق',
          amount: 1_000,
          paid: 250,
          currency: 'SYP',
          date: DAY,
          hasLinkedPayments: true,
        },
      ],
    });
    const { commitPaymentSpaces } = await import('../storage');
    await commitPaymentSpaces(changes);
    await flushLiveSecondaryBackups();

    const homeAfter = await readSpaceDBSnapshot(scope);
    const otherAfter = await readSpaceDBSnapshot(other);
    expect(homeAfter.ok && otherAfter.ok).toBe(true);
    expect(homeAfter.db.txs.find((tx) => tx.id === 'payment-p9')).toMatchObject({
      paymentDebtId: 'debt-x',
      paymentSpaceId: other,
      amount: 250,
    });
    expect(otherAfter.db.debts.find((debt) => debt.id === 'debt-x')).toMatchObject({
      paid: 250,
      hasLinkedPayments: true,
    });
    expect(await AsyncStorage.getItem(profileDataKey(scope, 'db.v2'))).toBe(homeRaw);
    expect(await AsyncStorage.getItem(profileDataKey(other, 'db.v2'))).toBe(otherRaw);
  });

  it('a failed sqlite commit leaves the previous version readable and reports failure through autoSaveDB', async () => {
    const seed = seedLedger();
    await writeSpaceDB(scope, seed);
    expect((await migrateActiveSpaceToSqliteLedger()).ok).toBe(true);
    expect((await activateSqliteLedgerAfterVerification()).ok).toBe(true);
    const loaded = await loadDB();
    const before = compareLedgers(seed, loaded.db).ok;
    expect(before).toBe(true);
    const newTx: Tx = {
      id: 'fail-new',
      kind: 'expense',
      amount: 250,
      currency: 'SYP',
      accountId: 'acc-cash',
      categoryId: 'cat-food',
      date: '2026-03-06T10:00:00.000Z',
      splits: [
        { id: 'sp-f1', categoryId: 'cat-food', amount: 150 },
        { id: 'sp-f2', categoryId: 'cat-transport', amount: 100 },
      ],
    };
    const next: DB = { ...loaded.db, txs: [newTx, ...loaded.db.txs] };
    // نفشل أول كتابة داخل المعاملة (إدراج الحركة) — يجب أن تُلغى المعاملة كاملة
    sharedFake.armFailureAtWrite(1);
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { autoSaveDB } = await import('../storage');
    try {
      expect(await autoSaveDB(next)).toEqual({ ok: false, error: 'primary-save-failed' });
    } finally {
      log.mockRestore();
      sharedFake.disarmFailure();
    }
    __resetLiveLedgerForTests();
    const failed = await loadDB();
    expect(failed.ok).toBe(true);
    expect(failed.db.txs.some((tx) => tx.id === 'fail-new')).toBe(false);
    expect(compareLedgers(seed, failed.db).ok).toBe(true);
    // إعادة المحاولة بالحالة نفسها تنجح مرة واحدة (لا كتابة جزئية تراكمت)
    expect(await autoSaveDB(next)).toEqual({ ok: true });
    const retried = await loadDB();
    expect(retried.db.txs.filter((tx) => tx.id === 'fail-new')).toHaveLength(1);
    expect(retried.db.txs.find((tx) => tx.id === 'fail-new')?.splits).toEqual(newTx.splits);
    expect(sharedFake.count('transactions')).toBe(seed.txs.length + 1);
  });
});

function sourceWithSeedPlus(seed: DB, tx: Tx): DB {
  return { ...seed, txs: [tx, ...seed.txs] };
}

describe('v4.6.0 / M3 — backup format compatibility', () => {
  beforeEach(async () => {
    await resetAll();
  });

  it('keeps the mfz1 v2 format and round-trips a sqlite-loaded ledger through existing restore parsing', async () => {
    const seed = seedLedger();
    const mfz = await encryptBackupToMfz(
      JSON.stringify(seed),
      'wallet-2026-ok',
      { profileId: scope, profileName: scope },
      new Date('2026-03-05T00:00:00.000Z'),
      { iterations: 120 }
    );
    const header = parseMfzHeader(mfz);
    expect(header).toMatchObject({
      format: 'mfz1',
      version: 1,
      formatVersion: 2,
      rounds: 120,
      kdfIterations: 120,
      passphraseKind: 'strong',
    });
    expect(mfz).not.toContain('exp-storage');
    const decrypted = await decryptBackupFromMfz(mfz, 'wallet-2026-ok');
    const restored = parseImportedDB(decrypted.dbJson);
    expect(compareLedgers(seed, restored).ok).toBe(true);

    // استعادة داخل مساحة تعمل على الدفتر الصفّي: النسخة المقروءة تُكتب فرقاً صفّياً
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    setSpaceKeysResolver(resolveKeys);
    const fake = createFakeSqlite();
    __setLiveLedgerHandleForTests(fake);
    await setupProfiles([scope]);
    const migrated = await migrateLiveLedger({ spaceId: scope, source: restored, resolveKeys });
    expect(migrated.ok).toBe(true);
    const moved: DB = {
      ...restored,
      txs: [
        { ...restored.txs[0], id: 'restored-new', amount: 4321, splits: undefined },
        ...restored.txs.slice(1),
      ],
    };
    await commitLiveLedger(scope, moved, { resolveKeys });
    const { readLiveLedger } = await import('../../db/live-ledger');
    const live = await readLiveLedger(scope, { resolveKeys });
    expect(live!.txs.find((tx) => tx.id === 'restored-new')?.amount).toBe(4321);
    expect(compareLedgers(moved, live!).ok).toBe(true);
    Object.defineProperty(Platform, 'OS', { value: ORIGINAL_OS, configurable: true });
  });
});
