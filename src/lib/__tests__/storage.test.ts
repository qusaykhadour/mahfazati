import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset as resetAsyncStorage } from '../../__mocks__/async-storage';
import * as SecureStoreMock from '../../__mocks__/expo-secure-store';
import { __resetCryptStateForTests } from '../crypt';
import {
  autoSaveDB,
  parseImportedDB,
  defaultDB,
  isValidDueDate,
  loadDB,
  saveDB,
  setProfileScope,
  LEGACY_KEY,
} from '../storage';

describe('storage import sanitization', () => {
  it('round-trips archived records, valid due dates, and transfer endpoints', () => {
    const db = defaultDB();
    db.accounts = [
      { id: 'archived', name: 'قديم', kind: 'cash', currency: 'SYP', opening: 1000, archived: true },
      { id: 'active', name: 'حالي', kind: 'bank', currency: 'USD', opening: 0, archived: false },
    ];
    db.debts = [
      {
        id: 'debt',
        direction: 'owed',
        person: 'أحمد',
        amount: 5000,
        paid: 1000,
        currency: 'SYP',
        date: '2026-11-01',
        dueDate: '2026-12-31T23:59:00Z',
        archived: true,
      },
    ];
    db.txs = [
      {
        id: 'transfer',
        kind: 'transfer',
        amount: 3000,
        currency: 'SYP',
        accountId: 'archived',
        toAccountId: 'active',
        toAmount: 20,
        date: '2026-11-02',
      },
    ];

    const imported = parseImportedDB(JSON.stringify(db));
    expect(imported.accounts.map((account) => account.archived)).toEqual([true, false]);
    expect(imported.debts[0]).toMatchObject({
      dueDate: '2026-12-31T23:59:00Z',
      archived: true,
    });
    expect(imported.txs[0]).toMatchObject({
      kind: 'transfer',
      accountId: 'archived',
      toAccountId: 'active',
      toAmount: 20,
    });
  });

  it('rejects invalid due dates without discarding the debt', () => {
    const db = defaultDB();
    const invalidDebt = {
        id: 'debt',
        direction: 'owing',
        person: 'ليلى',
        amount: 1000,
        paid: 0,
        currency: 'SYP',
        date: '2026-11-01',
        dueDate: '2026-02-30',
        archived: 'true',
      };
    const imported = parseImportedDB(JSON.stringify({
      ...db,
      debts: [
        invalidDebt,
      ],
    }));
    expect(imported.debts[0]).not.toHaveProperty('dueDate');
    expect(imported.debts[0]).not.toHaveProperty('archived');
  });

  it('validates calendar dates in date-only and ISO datetime formats', () => {
    expect(isValidDueDate('2026-12-31')).toBe(true);
    expect(isValidDueDate('2026-12-31T23:59:00Z')).toBe(true);
    expect(isValidDueDate('2026-02-30')).toBe(false);
    expect(isValidDueDate('2026-12-31T23:59:00')).toBe(false);
  });
});

/**
 * 🈯 نافذة اختيار اللغة عند أول تشغيل — العقد:
 *  - تثبيت جديد (`defaultDB()` أو إعدادات محفوظة فارغة): `hasChosenLanguage === false`
 *    فتظهر النافذة مرة واحدة قبل أي تنقّل.
 *  - مستخدم قديم: إعدادات محفوظة **موجودة** بلا الحقل تُرقّى إلى `true`، فلا تُقفل
 *    عليه شاشة جديدة عند التحديث — هذا أهم ضمان في العقد.
 *  - القيمة الصريحة (`true`/`false`) تُحترم كما هي، حتى لو كانت `false` وسط إعدادات قديمة.
 *
 * نمرّ عبر مسار التحميل/التطبيع الحقيقي لا عبر دالة داخلية:
 *  - `loadDB()` هو مسار الإقلاع الفعلي (يستدعي `sanitize` ← `migrateSettings`).
 *  - `parseImportedDB()` يستدعي نفس `sanitize`، فنستعمله لبقية الحالات.
 */
describe('hasChosenLanguage — language gate on first launch', () => {
  beforeEach(async () => {
    resetAsyncStorage();
    await SecureStoreMock.__reset();
    __resetCryptStateForTests();
    setProfileScope(null);
  });

  /** قاعدة قديمة كما كانت تُحفظ قبل v3.7.1 (بلا hasChosenLanguage إطلاقاً) */
  const legacyPayload = () => ({
    version: 2,
    accounts: [{ id: 'acc-cash', name: 'نقداً', kind: 'cash', currency: 'SYP', opening: 0 }],
    txs: [],
    debts: [],
    goals: [],
    budgets: [],
    recurring: [],
    rateHistory: [],
    categories: [],
    settings: {
      theme: 'dark',
      baseCurrency: 'SYP',
      preferredMarket: 'parallel',
      rates: {},
      lockEnabled: true,
      welcomed: true,
      userName: 'قديم',
    },
  });

  it('a fresh install starts with hasChosenLanguage = false', () => {
    expect(defaultDB().settings.hasChosenLanguage).toBe(false);
  });

  it('loadDB on empty storage (fresh install) keeps hasChosenLanguage = false', async () => {
    const { db, ok } = await loadDB();
    expect(ok).toBe(true);
    expect(db.settings.hasChosenLanguage).toBe(false);
  });

  it('legacy settings saved without the field are upgraded to true (no re-prompt)', async () => {
    await AsyncStorage.setItem(LEGACY_KEY, JSON.stringify(legacyPayload()));

    const { db, ok } = await loadDB();
    expect(ok).toBe(true);
    // المستخدم القديم عمل بالتطبيق فعلاً: لا نافذة لغة جديدة فوقه
    expect(db.settings.hasChosenLanguage).toBe(true);
    // ولا يمسّ الترقيم بقية إعداداته
    expect(db.settings.welcomed).toBe(true);
    expect(db.settings.userName).toBe('قديم');
  });

  it('empty raw settings object counts as a fresh install', () => {
    const imported = parseImportedDB(JSON.stringify({ version: 2, accounts: [], txs: [], settings: {} }));
    expect(imported.settings.hasChosenLanguage).toBe(false);
  });

  it('an explicit false is respected even next to legacy-looking settings', () => {
    const payload = legacyPayload();
    const imported = parseImportedDB(
      JSON.stringify({
        ...payload,
        settings: { ...payload.settings, hasChosenLanguage: false },
      })
    );
    expect(imported.settings.hasChosenLanguage).toBe(false);
  });

  it('an explicit true survives a real save/load round-trip (encrypted store)', async () => {
    const db = defaultDB();
    db.settings.hasChosenLanguage = true;
    await saveDB(db);

    const { db: loaded, ok } = await loadDB();
    expect(ok).toBe(true);
    expect(loaded.settings.hasChosenLanguage).toBe(true);
  });

  it('an explicit false round-trips too (chooser must reappear)', async () => {
    const db = defaultDB();
    db.settings.hasChosenLanguage = false;
    await saveDB(db);

    const { db: loaded } = await loadDB();
    expect(loaded.settings.hasChosenLanguage).toBe(false);
  });
});

describe('storage continuity', () => {
  beforeEach(async () => {
    resetAsyncStorage();
    await SecureStoreMock.__reset();
    __resetCryptStateForTests();
    setProfileScope(null);
  });

  it('keeps every valid transaction across import and cold load beyond 50,000 rows', async () => {
    const db = defaultDB();
    const txs = Array.from({ length: 50_001 }, (_, i) => ({
      id: 'entry-' + i, accountId: 'cash', kind: 'expense', amount: i + 1,
      currency: 'SYP', date: '2026-01-01',
    }));
    const raw = JSON.stringify({ ...db, accounts: [
      { id: 'cash', name: 'Cash', kind: 'cash', currency: 'SYP', opening: 0 },
    ], txs });
    const check = (rows: typeof db.txs) => {
      expect(rows).toHaveLength(txs.length);
      expect(rows.every((row, i) => row.id === txs[i].id && row.amount === txs[i].amount)).toBe(true);
    };
    check(parseImportedDB(raw).txs);
    await AsyncStorage.setItem(LEGACY_KEY, raw);
    const loaded = await loadDB();
    expect(loaded.ok).toBe(true);
    check(loaded.db.txs);
  });

  it.each([19_999, 20_000, 20_001])('preserves %i rows through import, rejected autosave, retry and reopen', async count => {
    const txs = Array.from({ length: count }, (_, i) => ({
      id: 'row-' + i, accountId: 'cash', kind: 'expense', amount: i + 1,
      currency: 'SYP', date: '2026-01-01',
    }));
    const raw = JSON.stringify({ ...defaultDB(), accounts: [
      { id: 'cash', name: 'Cash', kind: 'cash', currency: 'SYP', opening: 0 },
    ], txs });
    const check = (rows: ReturnType<typeof defaultDB>['txs']) => {
      expect(rows).toHaveLength(count);
      expect(rows.every((row, i) => row.id === txs[i].id && row.amount === txs[i].amount)).toBe(true);
    };
    check(parseImportedDB(raw).txs);
    await AsyncStorage.setItem(LEGACY_KEY, raw);
    const loaded = await loadDB();
    expect(loaded.ok).toBe(true);
    check(loaded.db.txs);
    loaded.db.txs[count - 1].amount += 7;
    txs[count - 1].amount += 7;
    // Setup and background maintenance may write other keys before the wallet.
    const setItem = AsyncStorage.setItem.bind(AsyncStorage);
    const write = jest.spyOn(AsyncStorage, 'setItem').mockImplementation((key, value) =>
      key === LEGACY_KEY ? Promise.reject(new Error('test write rejected')) : setItem(key, value));
    const log = jest.spyOn(console, 'error').mockImplementation((...args) => {
      expect(args).toEqual(['[storage] primary-save-failed', 'Error']);
    });
    try {
      expect(await autoSaveDB(loaded.db)).toEqual({ ok: false, error: 'primary-save-failed' });
      expect(write.mock.calls.filter(([key]) => key === LEGACY_KEY)).toHaveLength(1);
      expect(log).toHaveBeenCalledTimes(1);
      expect(await AsyncStorage.getItem(LEGACY_KEY)).toBe(raw);
    } finally {
      write.mockRestore();
      log.mockRestore();
    }
    expect(await autoSaveDB(loaded.db)).toEqual({ ok: true });
    const reopened = await loadDB();
    expect(reopened.ok).toBe(true);
    check(reopened.db.txs);
  });

  it('reports a primary write failure safely and retries with the latest wallet', async () => {
    const db = defaultDB();
    await saveDB(db);
    const original = await AsyncStorage.getItem(LEGACY_KEY);
    const write = jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('private data'));
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(await autoSaveDB(db)).toEqual({ ok: false, error: 'primary-save-failed' });
      expect(log).toHaveBeenCalledWith('[storage] primary-save-failed', 'Error');
      expect(JSON.stringify(log.mock.calls)).not.toContain('private data');
      expect(await AsyncStorage.getItem(LEGACY_KEY)).toBe(original);
      db.settings.userName = 'Updated';
      expect(await autoSaveDB(db)).toEqual({ ok: true });
      expect((await loadDB()).db.settings.userName).toBe('Updated');
    } finally {
      write.mockRestore();
      log.mockRestore();
    }
  });
});
