import { transferRows } from '../../lib/transfer-group';
/**
 * اختبارات الهجرة من JSON المشفّر إلى SQLite v3.5.0 (تشفير حقول + row MAC + تحقق BigInt).
 *
 * القاعدة الوهمية في `fake-sqlite.ts` تحاكي لهجة SQL التي تُصدرها الوحدات —
 * ليست محرّك SQL عاماً. الهدف إثبات منطق الطبقة (تشفير/بصمات/أطوار/تراجع)،
 * لا إثبات صحة SQLite نفسه (يُثبتها التشغيل على الجهاز).
 */

import type { Account, Category, DB, Debt, Goal, Tx } from '../../lib/types';
import { ensureSchema, type SqliteBindValue } from '../schema';
import { createRepositories } from '../repositories';
import {
  deriveSpaceKeys,
  DataTamperError,
  type SpaceCryptoKeys,
} from '../sqlite-crypto';
import {
  hashCanonicalDb,
  migrateActiveSpaceToSQLiteV35,
  migrationIdOf,
  readMigrationState,
  recomputeBalancesFromJsonBigInt,
  recomputeBalancesFromSQLiteBigInt,
  recomputeCurrencySumsFromJsonBigInt,
  recomputeCurrencySumsFromSQLiteBigInt,
  resumeInterruptedMigration,
  rollbackSQLiteV35,
  verifyMigration,
  type EmergencyBackupInput,
  type MigrationDeps,
} from '../migration';
import { InvalidMoneyError, MAX_MONEY_MINOR } from '../rows';
import { createFakeSqlite, type FakeSqlite } from './fake-sqlite';

/* ==================== أدوات مشتركة ==================== */

const SPACE_ID = 'p-test-space';
const USER_ID = 'u-default';
const NOW = 1_767_000_000_000;

const KEYS: SpaceCryptoKeys = deriveSpaceKeys(
  SPACE_ID,
  'a'.repeat(64),
  'b'.repeat(64)
);

const resolveKeys = async (): Promise<SpaceCryptoKeys> => KEYS;
const now = (): number => NOW;

function makeDb(count: number): DB {
  const accounts: Account[] = [
    { id: 'acc-1', name: 'نقداً', kind: 'cash', currency: 'SYP', opening: 100_000 },
    { id: 'acc-2', name: 'مصرف', kind: 'bank', currency: 'SYP', opening: 0 },
    { id: 'acc-3', name: 'محفظة', kind: 'wallet', currency: 'SYP', opening: 5_000 },
    { id: 'acc-4', name: 'مدخرات', kind: 'cash', currency: 'SYP', opening: 250_000 },
    { id: 'acc-usd', name: 'دولار', kind: 'cash', currency: 'USD', opening: 1_000 },
  ];

  const categories: Category[] = [
    { id: 'cat-food', name: 'طعام', kind: 'expense', color: '#F97316', emoji: '🍽️' },
    { id: 'cat-transport', name: 'مواصلات', kind: 'expense', color: '#0EA5E9', emoji: '🚕' },
    { id: 'cat-salary', name: 'راتب', kind: 'income', color: '#16A34A', emoji: '💼' },
    { id: 'cat-other', name: 'أخرى', kind: 'expense', color: '#64748B', emoji: '📦' },
  ];

  const txs: Tx[] = [];
  for (let index = 0; index < count; index += 1) {
    const accountId = accounts[index % 4].id;
    const amount = (index % 500) + 1;
    const day = String((index % 28) + 1).padStart(2, '0');
    const month = String((index % 12) + 1).padStart(2, '0');
    const date = `2026-${month}-${day}T09:00:00.000Z`;
    if (index % 10 === 0) {
      // تحويل بعملة مختلفة: الواصل بالدولار (أصغر وحدة)
      txs.push({
        id: `tx-${index}`,
        kind: 'transfer',
        amount,
        currency: 'SYP',
        accountId,
        toAccountId: 'acc-usd',
        toAmount: Math.max(1, Math.round(amount / 14)),
        date,
        note: index % 7 === 0 ? 'تحويل ادخار' : undefined,
      });
      continue;
    }
    txs.push({
      id: `tx-${index}`,
      kind: index % 10 === 1 ? 'income' : 'expense',
      amount,
      currency: 'SYP',
      accountId,
      categoryId: index % 10 === 1 ? 'cat-salary' : 'cat-food',
      date,
      note: index % 7 === 0 ? 'قهوة عربية' : undefined,
    });
  }

  const debts: Debt[] = [
    {
      id: 'debt-1',
      direction: 'owed',
      person: 'أبو أحمد',
      amount: 500_000,
      paid: 100_000,
      currency: 'SYP',
      date: '2026-01-05',
      dueDate: '2026-02-05',
      note: 'دين قديم',
    },
    {
      id: 'debt-2',
      direction: 'owing',
      person: 'سمير',
      amount: 20_000,
      paid: 0,
      currency: 'SYP',
      date: '2026-02-10',
    },
  ];

  const goals: Goal[] = [
    { id: 'goal-1', name: 'لابتوب', target: 5_000_000, saved: 750_000, currency: 'SYP' },
  ];

  const db: DB = {
    version: 3,
    accounts,
    categories,
    txs,
    debts,
    goals,
    budgets: [
      { id: 'budget-1', categoryId: 'cat-food', capMinor: 1_000_000, month: '2026-03' },
    ],
    recurring: [],
    rateHistory: [
      {
        day: '2026-03-01',
        currency: 'USD',
        market: 'parallel',
        buy: 14_500,
        sell: 14_600,
        at: '2026-03-01T08:00:00.000Z',
        source: 'س بي توداي',
      },
      {
        day: '2026-03-02',
        currency: 'USD',
        market: 'parallel',
        buy: 14_550,
        sell: 14_650,
        at: '2026-03-02T08:00:00.000Z',
      },
    ],
    settings: {
      theme: 'dark',
      baseCurrency: 'SYP',
      preferredMarket: 'parallel',
      rates: {
        SYP: {
          parallel: { buy: 1, sell: 1, manual: true },
          official: { buy: 1, sell: 1, manual: true },
        },
      },
      hideAmounts: false,
    },
  };
  return db;
}

interface Harness {
  fake: FakeSqlite;
  backups: EmergencyBackupInput[];
  engines: Array<{ spaceId: string; engine: string }>;
  deps: MigrationDeps;
  db: DB;
}

function makeHarness(count: number): Harness {
  const fake = createFakeSqlite();
  const db = makeDb(count);
  const backups: EmergencyBackupInput[] = [];
  const engines: Array<{ spaceId: string; engine: string }> = [];

  const deps: MigrationDeps = {
    handle: fake,
    loadLegacy: async () => ({
      ok: true,
      db,
      profileId: SPACE_ID,
      userId: USER_ID,
      userName: 'قُصي',
      spaceName: 'المساحة الرئيسية',
    }),
    resolveKeys,
    writeEmergencyBackup: async (input) => {
      backups.push(input);
      return `backup-${backups.length}`;
    },
    markStorageEngine: {
      mark: async (input) => {
        engines.push({ spaceId: input.spaceId, engine: input.engine });
      },
    },
    profileId: SPACE_ID,
    spaceId: SPACE_ID,
    now,
  };

  return { fake, backups, engines, deps, db };
}

/* ==================== 1) المخطط ==================== */

describe('schema bootstrap', () => {
  it('records both schema versions with checksums and is idempotent', async () => {
    const fake = createFakeSqlite();
    const first = await ensureSchema(fake, { now });
    expect(first.applied).toBe(true);
    expect(first.version).toBe(2);
    expect(first.checksum).toMatch(/^[0-9a-f]{64}$/);

    const rows = fake.rows<{ version: number; name: string; applied_at_ms: number; checksum: string }>(
      'schema_migrations'
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].version).toBe(1);
    expect(rows[0].applied_at_ms).toBe(NOW);
    expect(rows[0].checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[1].checksum).toBe(first.checksum);

    const second = await ensureSchema(fake, { now });
    expect(second.applied).toBe(false);
    expect(fake.count('schema_migrations')).toBe(2);
  });

  it('applies WAL/foreign_keys pragmas and the full DDL', async () => {
    const fake = createFakeSqlite();
    await ensureSchema(fake, { now });
    const joined = fake.statements.join('\n');
    expect(joined).toMatch(/PRAGMA journal_mode = WAL/i);
    expect(joined).toMatch(/PRAGMA foreign_keys = ON/i);
    expect(joined).toMatch(/PRAGMA busy_timeout = 5000/i);
    expect(joined).toMatch(/PRAGMA synchronous = NORMAL/i);
    expect(joined).toMatch(/PRAGMA temp_store = MEMORY/i);
    for (const table of [
      'schema_migrations',
      'users',
      'spaces',
      'accounts',
      'categories',
      'transactions',
      'transaction_splits',
      'budgets',
      'debts',
      'debt_payments',
      'goals',
      'rate_history',
      'app_settings',
      'migration_state',
    ]) {
      expect(joined).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`, 'i'));
    }
    expect(joined).toMatch(/idx_txs_space_occurred/);
    expect(joined).toMatch(/idx_txs_space_account_occurred/);
    expect(joined).toMatch(/idx_budgets_space_category_month/);
  });
});

/* ==================== 2) ذهاب وإياب (تشفير + فرز) ==================== */

describe('transaction round-trip', () => {
  it('decrypts fields back to the same values and keeps index columns readable', async () => {
    const fake = createFakeSqlite();
    await ensureSchema(fake, { now });
    const bundle = createRepositories(fake, { resolveKeys, now });

    await bundle.accounts.insert(SPACE_ID, {
      id: 'acc-1',
      name: 'نقداً',
      kind: 'cash',
      currency: 'SYP',
      opening: 12_345,
    });
    await bundle.accounts.insert(SPACE_ID, {
      id: 'acc-usd',
      name: 'دولار',
      kind: 'cash',
      currency: 'USD',
      opening: 0,
    });
    await bundle.budgetGoals.upsertCategory(SPACE_ID, {
      id: 'cat-food',
      name: 'طعام',
      kind: 'expense',
      color: '#F97316',
      emoji: '🍽️',
    });
    await bundle.budgetGoals.upsertCategory(SPACE_ID, {
      id: 'cat-fun',
      name: 'ترفيه',
      kind: 'expense',
      color: '#F59E0B',
      emoji: '🎬',
    });

    const tx: Tx = {
      id: 'tx-1',
      kind: 'transfer',
      amount: 125_000,
      currency: 'SYP',
      accountId: 'acc-1',
      toAccountId: 'acc-usd',
      toAmount: 8_900,
      categoryId: 'cat-food',
      note: 'قهوة عربية',
      date: '2026-12-01T10:20:30.000Z',
      appliedRate: { buy: 14_500, sell: 14_600, market: 'parallel', at: '2026-12-01T10:20:30.000Z' },
      receipt: { fileName: 'r1.jpg', mime: 'image/jpeg', bytes: 2048, addedAt: '2026-12-01T10:20:30.000Z' },
      splits: [
        { id: 'sp-1', categoryId: 'cat-food', amount: 100_000 },
        { id: 'sp-2', categoryId: 'cat-fun', amount: 25_000, note: 'سينما' },
      ],
    };
    await bundle.tx.insert(SPACE_ID, tx);

    const read = await bundle.tx.getById(SPACE_ID, 'tx-1');
    expect(read).not.toBeNull();
    expect(read?.amount).toBe(125_000);
    expect(read?.toAmount).toBe(8_900);
    expect(read?.note).toBe('قهوة عربية');
    expect(read?.appliedRate?.buy).toBe(14_500);
    expect(read?.appliedRate?.market).toBe('parallel');
    expect(read?.receipt?.fileName).toBe('r1.jpg');
    expect(read?.splits?.map((split) => split.amount)).toEqual([100_000, 25_000]);
    expect(read?.splits?.[1].note).toBe('سينما');

    const raw = fake.findRow('transactions', 'tx-1');
    expect(raw).toBeDefined();
    // أعمدة الفرز/الفهرسة واضحة (docs §6.3)
    expect(raw?.amount_sort_minor).toBe(125_000);
    expect(raw?.to_amount_sort_minor).toBe(8_900);
    expect(raw?.occurred_at_ms).toBe(Date.parse('2026-12-01T10:20:30.000Z'));
    expect(raw?.date_ymd).toBe('2026-12-01');
    expect(raw?.month_ym).toBe('2026-12');
    expect(raw?.note_norm).toBe('قهوه عربيه');
    // لا نص صريح للحقول الحساسة
    expect(JSON.stringify(raw)).not.toContain('قهوة عربية');
    expect(raw?.note_enc).not.toBe('قهوة عربية');
    const payload = JSON.parse(String(raw?.amount_enc)) as {
      v: number;
      alg: string;
      kid: string;
      iv: string;
      ct: string;
      mac: string;
    };
    expect(payload.v).toBe(1);
    expect(payload.alg).toBe('AES-256-CTR-HMAC-SHA256');
    expect(payload.kid).toBe(KEYS.keyId);
    expect(payload.iv).toMatch(/^[0-9a-f]{32}$/);
    expect(payload.mac).toMatch(/^[0-9a-f]{64}$/);

    // جدول الأجزاء أيضاً مشفّر ومحمي
    const splitRow = fake.findRow('transaction_splits', 'sp-1');
    expect(splitRow?.amount_sort_minor).toBe(100_000);
    expect(String(splitRow?.amount_enc)).not.toContain('100000');

    // الترقيم التدريجي لا يستخدم OFFSET
    const page = await bundle.tx.list({ spaceId: SPACE_ID, limit: 1 });
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBeNull();
  });

  it('paginates with a cursor (no offset)', async () => {
    const fake = createFakeSqlite();
    await ensureSchema(fake, { now });
    const bundle = createRepositories(fake, { resolveKeys, now });
    await bundle.accounts.insert(SPACE_ID, {
      id: 'acc-1',
      name: 'نقداً',
      kind: 'cash',
      currency: 'SYP',
      opening: 0,
    });
    for (let index = 0; index < 5; index += 1) {
      await bundle.tx.insert(SPACE_ID, {
        id: `tx-${index}`,
        kind: 'expense',
        amount: 100 + index,
        currency: 'SYP',
        accountId: 'acc-1',
        date: `2026-03-0${index + 1}T09:00:00.000Z`,
      });
    }
    const firstPage = await bundle.tx.list({ spaceId: SPACE_ID, limit: 2 });
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.nextCursor).not.toBeNull();
    const secondPage = await bundle.tx.list({
      spaceId: SPACE_ID,
      limit: 2,
      cursor: { occurredAtMs: Date.parse('2026-03-04T09:00:00.000Z'), id: 'tx-3' },
    });
    expect(secondPage.items.map((tx) => tx.id)).toEqual(['tx-2', 'tx-1']);
    expect(await bundle.tx.count(SPACE_ID)).toBe(5);
  });
});

/* ==================== 3) العبث بالبصمة والحقول ==================== */

describe('tamper detection', () => {
  async function seed(): Promise<{ fake: FakeSqlite; deps: MigrationDeps }> {
    const fake = createFakeSqlite();
    await ensureSchema(fake, { now });
    const bundle = createRepositories(fake, { resolveKeys, now });
    await bundle.accounts.insert(SPACE_ID, {
      id: 'acc-1',
      name: 'نقداً',
      kind: 'cash',
      currency: 'SYP',
      opening: 1_000,
    });
    await bundle.tx.insert(SPACE_ID, {
      id: 'tx-1',
      kind: 'expense',
      amount: 250_000,
      currency: 'SYP',
      accountId: 'acc-1',
      note: 'بقالة',
      date: '2026-04-02T12:00:00.000Z',
    });
    return { fake, deps: { handle: fake, loadLegacy: async () => ({ ok: true, db: makeDb(0) }), resolveKeys, writeEmergencyBackup: async () => 'k' } };
  }

  it('throws DataTamperError when an index column is modified', async () => {
    const { fake } = await seed();
    const bundle = createRepositories(fake, { resolveKeys, now });
    fake.patchRow('transactions', 'tx-1', { amount_sort_minor: 999_999 });
    await expect(bundle.tx.getById(SPACE_ID, 'tx-1')).rejects.toBeInstanceOf(DataTamperError);
    await expect(bundle.tx.getById(SPACE_ID, 'tx-1')).rejects.toThrow(
      'row-mac-failed:transactions:tx-1'
    );
  });

  it('throws DataTamperError when account_id is modified', async () => {
    const { fake } = await seed();
    const bundle = createRepositories(fake, { resolveKeys, now });
    fake.patchRow('transactions', 'tx-1', { account_id: 'acc-evil' });
    await expect(bundle.tx.getById(SPACE_ID, 'tx-1')).rejects.toBeInstanceOf(DataTamperError);
  });

  it('throws DataTamperError before decrypting when ciphertext is modified', async () => {
    const { fake } = await seed();
    const bundle = createRepositories(fake, { resolveKeys, now });
    const raw = fake.findRow('transactions', 'tx-1');
    const payload = JSON.parse(String(raw?.amount_enc)) as { ct: string };
    const flipped = (payload.ct[0] === 'a' ? 'b' : 'a') + payload.ct.slice(1);
    const tampered = JSON.stringify({ ...payload, ct: flipped });
    fake.patchRow('transactions', 'tx-1', { amount_enc: tampered });
    // الصف نفسه صار غير مطابق أيضاً؛ نعيد توقيع الصف لاختبار مسار MAC الحقل وحده
    const keys = KEYS;
    const { computeRowMac } = await import('../sqlite-crypto');
    const row = fake.findRow('transactions', 'tx-1') as Record<string, SqliteBindValue>;
    const mac = await computeRowMac(keys, 'transactions', row);
    fake.patchRow('transactions', 'tx-1', { row_mac: mac });

    await expect(bundle.tx.getById(SPACE_ID, 'tx-1')).rejects.toThrow(
      'field-mac-failed:transactions.amount_enc:tx-1'
    );
  });

  it('throws DataTamperError when note_norm is modified', async () => {
    const { fake } = await seed();
    const bundle = createRepositories(fake, { resolveKeys, now });
    fake.patchRow('transactions', 'tx-1', { note_norm: 'شيء-آخر' });
    await expect(bundle.tx.getById(SPACE_ID, 'tx-1')).rejects.toBeInstanceOf(DataTamperError);
  });

  it('rejects non-safe amounts before binding', async () => {
    const fake = createFakeSqlite();
    await ensureSchema(fake, { now });
    const bundle = createRepositories(fake, { resolveKeys, now });
    await bundle.accounts.insert(SPACE_ID, {
      id: 'acc-1',
      name: 'نقداً',
      kind: 'cash',
      currency: 'SYP',
      opening: 0,
    });

    await expect(
      bundle.tx.insert(SPACE_ID, {
        id: 'tx-overflow',
        kind: 'expense',
        amount: MAX_MONEY_MINOR + 1,
        currency: 'SYP',
        accountId: 'acc-1',
        date: '2026-05-01T00:00:00.000Z',
      })
    ).rejects.toBeInstanceOf(InvalidMoneyError);

    await expect(
      bundle.tx.insert(SPACE_ID, {
        id: 'tx-fraction',
        kind: 'expense',
        amount: 10.5,
        currency: 'SYP',
        accountId: 'acc-1',
        date: '2026-05-01T00:00:00.000Z',
      })
    ).rejects.toBeInstanceOf(InvalidMoneyError);

    await expect(
      bundle.tx.insert(SPACE_ID, {
        id: 'tx-unsafe',
        kind: 'expense',
        amount: Number.MAX_SAFE_INTEGER,
        currency: 'SYP',
        accountId: 'acc-1',
        date: '2026-05-01T00:00:00.000Z',
      })
    ).rejects.toBeInstanceOf(InvalidMoneyError);

    expect(fake.count('transactions')).toBe(0);
  });
});

/* ==================== 4) الانقطاع والاستئناف ==================== */

describe('interrupted migration', () => {
  it('rolls back on a mid-copy crash, then resumes cleanly', async () => {
    const harness = makeHarness(400);
    const { fake, deps, db, backups } = harness;
    const legacyBefore = JSON.stringify(db);

    fake.armFailureAtWrite(120);
    const failed = await migrateActiveSpaceToSQLiteV35(deps);

    expect(failed.status).toBe('failed');
    expect(failed.phase).toBe('failed');
    // كل ما نُسخ داخل المعاملة تراجع
    expect(fake.count('transactions')).toBe(0);
    expect(fake.count('accounts')).toBe(0);
    expect(fake.count('app_settings')).toBe(0);
    // JSON المصدر سليم كما هو
    expect(JSON.stringify(db)).toBe(legacyBefore);
    expect(backups).toHaveLength(1);

    const failedState = await readMigrationState(fake, SPACE_ID);
    expect(failedState?.phase).toBe('failed');
    expect(failedState?.error).toContain('simulated-crash');
    expect(failedState?.source_hash).toBe(await hashCanonicalDb(db));

    // استئناف: يحذف الهدف الجزئي ويكمل
    fake.disarmFailure();
    const resumed = await resumeInterruptedMigration(deps);
    expect(resumed.status).toBe('migrated');
    expect(resumed.phase).toBe('activated');
    expect(resumed.verify?.ok).toBe(true);
    expect(fake.count('transactions')).toBe(400);
    expect(fake.count('accounts')).toBe(5);

    const activated = await readMigrationState(fake, SPACE_ID);
    expect(activated?.phase).toBe('activated');
    // النسخة الطارئة أُنشئت مرة واحدة فقط وأُعيد استخدامها عند الاستئناف
    expect(backups).toHaveLength(1);
    expect(activated?.legacy_backup_key).toBe('backup-1');

    // إعادة التشغيل بعد التفعيل لا تُعيد النسخ
    const again = await migrateActiveSpaceToSQLiteV35(deps);
    expect(again.status).toBe('already-migrated');
    expect(fake.count('transactions')).toBe(400);
  });

  it('detects a tampered sort column during verification', async () => {
    const harness = makeHarness(20);
    const { fake, deps, db } = harness;
    const outcome = await migrateActiveSpaceToSQLiteV35(deps);
    expect(outcome.status).toBe('migrated');

    // تعديل يدوي في عمود الفرز (docs §15) يكسر تطابق الأرصدة
    fake.patchRow('transactions', 'tx-0', { amount_sort_minor: 1_000_000 });
    const report = await verifyMigration(fake, SPACE_ID, db);
    expect(report.ok).toBe(false);
    expect(report.reason).toContain('balance-mismatch');
  });

  it('rolls back and marks the phase failed when the copy throws', async () => {
    const harness = makeHarness(10);
    const { fake, deps } = harness;
    // حركة تشير لحساب غير موجود = بيانات مشوّهة ترفض الهجرة أميناً
    deps.loadLegacy = async () => {
      const db = makeDb(10);
      db.txs[0] = { ...db.txs[0], accountId: 'acc-missing' };
      return { ok: true, db, profileId: SPACE_ID, userId: USER_ID };
    };
    const failed = await migrateActiveSpaceToSQLiteV35(deps);
    expect(failed.status).toBe('failed');
    expect(failed.reason).toContain('dangling-account');
    expect(fake.count('transactions')).toBe(0);
    expect((await readMigrationState(fake, SPACE_ID))?.phase).toBe('failed');
  });

  it('supports rollback to legacy-json (docs 9.7)', async () => {
    const harness = makeHarness(30);
    const { fake, deps, engines } = harness;
    const migrated = await migrateActiveSpaceToSQLiteV35(deps);
    expect(migrated.status).toBe('migrated');
    expect(fake.count('transactions')).toBe(30);
    expect(engines.some((entry) => entry.engine === 'sqlite-v35')).toBe(true);

    await rollbackSQLiteV35(fake, SPACE_ID, {
      markStorageEngine: deps.markStorageEngine,
      profileId: SPACE_ID,
      now,
    });
    expect(fake.count('transactions')).toBe(0);
    expect(fake.count('accounts')).toBe(0);
    expect(fake.count('spaces')).toBe(0);
    expect((await readMigrationState(fake, SPACE_ID))?.phase).toBe('rolled-back');
    expect(engines[engines.length - 1].engine).toBe('legacy-json');
  });

  it('works on the explicit BEGIN/COMMIT/ROLLBACK path when exclusive transactions are absent', async () => {
    const harness = makeHarness(60);
    const { fake, deps } = harness;
    fake.disableExclusiveTransactions();

    const migrated = await migrateActiveSpaceToSQLiteV35(deps);
    expect(migrated.status).toBe('migrated');
    expect(fake.count('transactions')).toBe(60);
    expect(migrated.verify?.ok).toBe(true);
  });

  it('rolls back on the explicit BEGIN path when the copy crashes', async () => {
    const harness = makeHarness(200);
    const { fake, deps, db } = harness;
    const legacyBefore = JSON.stringify(db);
    fake.disableExclusiveTransactions();
    fake.armFailureAtWrite(30);

    const failed = await migrateActiveSpaceToSQLiteV35(deps);
    expect(failed.status).toBe('failed');
    expect(fake.count('transactions')).toBe(0);
    expect(JSON.stringify(db)).toBe(legacyBefore);
    expect((await readMigrationState(fake, SPACE_ID))?.phase).toBe('failed');
  });

  it('resumes from a persisted copying phase by discarding the partial target', async () => {
    const harness = makeHarness(40);
    const { fake, deps } = harness;
    await fake.runAsync(
      `INSERT INTO migration_state (id, from_version, to_version, phase, profile_id, space_id, started_at_ms, updated_at_ms, error, legacy_backup_key, sqlite_backup_path, source_hash, target_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        migrationIdOf(SPACE_ID),
        '3',
        '3.5.0',
        'copying',
        SPACE_ID,
        SPACE_ID,
        NOW,
        NOW,
        null,
        'old-backup',
        null,
        null,
        null,
      ]
    );
    const resumed = await resumeInterruptedMigration(deps);
    expect(resumed.status).toBe('migrated');
    expect(fake.count('transactions')).toBe(40);
    expect((await readMigrationState(fake, SPACE_ID))?.phase).toBe('activated');
  });

  it('activates directly from a persisted verified phase when source hash matches', async () => {
    const harness = makeHarness(15);
    const { fake, deps } = harness;
    const migrated = await migrateActiveSpaceToSQLiteV35(deps);
    expect(migrated.status).toBe('migrated');

    // كما لو انقطع الإقلاع بين verified وactivated
    await fake.runAsync('UPDATE migration_state SET phase = ? WHERE id = ?', [
      'verified',
      migrationIdOf(SPACE_ID),
    ]);
    const before = fake.count('transactions');

    const resumed = await resumeInterruptedMigration(deps);
    expect(resumed.status).toBe('migrated');
    expect(resumed.phase).toBe('activated');
    // لم يُعد النسخ: نفس عدد الصفوف
    expect(fake.count('transactions')).toBe(before);
    expect((await readMigrationState(fake, SPACE_ID))?.phase).toBe('activated');
  });
});

/* ==================== 5) هجرة 10,000 حركة + تطابق BigInt ==================== */

describe('10k migration with BigInt parity', () => {
  it('migrates 10,000 transactions and matches per-account balances exactly', async () => {
    const harness = makeHarness(10_000);
    const { fake, deps, db } = harness;

    const outcome = await migrateActiveSpaceToSQLiteV35(deps);
    expect(outcome.status).toBe('migrated');
    expect(outcome.verify?.ok).toBe(true);
    expect(fake.count('transactions')).toBe(10_000);
    expect(fake.count('accounts')).toBe(5);
    expect(fake.count('categories')).toBe(4);
    expect(fake.count('debts')).toBe(2);
    expect(fake.count('goals')).toBe(1);
    expect(fake.count('budgets')).toBe(1);
    expect(fake.count('rate_history')).toBe(2);
    expect(fake.count('app_settings')).toBe(1);

    const sourceBalances = recomputeBalancesFromJsonBigInt(db);
    const targetBalances = await recomputeBalancesFromSQLiteBigInt(fake, SPACE_ID);
    expect(sourceBalances.size).toBe(5);
    for (const [accountId, sourceBalance] of sourceBalances) {
      expect(targetBalances.get(accountId)).toBe(sourceBalance);
    }
    // حساب التحويل بالعملة الأجنبية استلم مبالغ `toAmount` فعلاً
    const usd = sourceBalances.get('acc-usd') as bigint;
    expect(usd).toBeGreaterThan(BigInt(db.accounts[4].opening));

    const sourceSums = recomputeCurrencySumsFromJsonBigInt(db);
    const targetSums = await recomputeCurrencySumsFromSQLiteBigInt(fake, SPACE_ID);
    expect(sourceSums.size).toBeGreaterThan(0);
    for (const [key, sourceSum] of sourceSums) {
      expect(targetSums.get(key)).toBe(sourceSum);
    }
    // مجاميع نصية في تقرير التحقق (لا float)
    const report = outcome.verify;
    for (const [accountId, pair] of Object.entries(report?.balances ?? {})) {
      expect(pair.source).toBe(sourceBalances.get(accountId)?.toString());
      expect(pair.target).toBe(pair.source);
    }
  });

  it('keeps legacy JSON untouched and readable after migration', async () => {
    const harness = makeHarness(50);
    const { deps, db } = harness;
    const before = JSON.stringify(db);
    const outcome = await migrateActiveSpaceToSQLiteV35(deps);
    expect(outcome.status).toBe('migrated');
    expect(JSON.stringify(db)).toBe(before);
  });
});

/* ==================== 6) خصائص أخرى للطبقة ==================== */

describe('repositories behaviour', () => {
  it('recomputes account balance with BigInt including transfers', async () => {
    const fake = createFakeSqlite();
    await ensureSchema(fake, { now });
    const bundle = createRepositories(fake, { resolveKeys, now });
    await bundle.accounts.insert(SPACE_ID, {
      id: 'acc-syp',
      name: 'نقداً',
      kind: 'cash',
      currency: 'SYP',
      opening: 1_000,
    });
    await bundle.accounts.insert(SPACE_ID, {
      id: 'acc-usd',
      name: 'دولار',
      kind: 'cash',
      currency: 'USD',
      opening: 0,
    });
    await bundle.tx.insert(SPACE_ID, {
      id: 'tx-in',
      kind: 'income',
      amount: 5_000,
      currency: 'SYP',
      accountId: 'acc-syp',
      date: '2026-06-01T00:00:00.000Z',
    });
    await bundle.tx.insert(SPACE_ID, {
      id: 'tx-out',
      kind: 'expense',
      amount: 2_000,
      currency: 'SYP',
      accountId: 'acc-syp',
      date: '2026-06-02T00:00:00.000Z',
    });
    await bundle.tx.insert(SPACE_ID, {
      id: 'tx-move',
      kind: 'transfer',
      amount: 1_000,
      currency: 'SYP',
      accountId: 'acc-syp',
      toAccountId: 'acc-usd',
      toAmount: 70,
      date: '2026-06-03T00:00:00.000Z',
    });
    expect(await bundle.accounts.recomputeBalanceMinor(SPACE_ID, 'acc-syp')).toBe(BigInt(3_000));
    expect(await bundle.accounts.recomputeBalanceMinor(SPACE_ID, 'acc-usd')).toBe(BigInt(70));
  });

  it('deletes an account together with its transactions (explicit cascade)', async () => {
    const fake = createFakeSqlite();
    await ensureSchema(fake, { now });
    const bundle = createRepositories(fake, { resolveKeys, now });
    await bundle.accounts.insert(SPACE_ID, {
      id: 'acc-1',
      name: 'نقداً',
      kind: 'cash',
      currency: 'SYP',
      opening: 0,
    });
    await bundle.tx.insert(SPACE_ID, {
      id: 'tx-1',
      kind: 'expense',
      amount: 100,
      currency: 'SYP',
      accountId: 'acc-1',
      date: '2026-07-01T00:00:00.000Z',
    });
    await bundle.accounts.removeWithCascade(SPACE_ID, 'acc-1');
    expect(fake.count('accounts')).toBe(0);
    expect(fake.count('transactions')).toBe(0);
  });

  it('stores settings and rate history encrypted and orders history by day', async () => {
    const fake = createFakeSqlite();
    await ensureSchema(fake, { now });
    const bundle = createRepositories(fake, { resolveKeys, now });
    await bundle.rates.updateSettings(SPACE_ID, {
      theme: 'light',
      baseCurrency: 'SYP',
      preferredMarket: 'official',
      rates: { SYP: { parallel: { buy: 1, sell: 1 }, official: { buy: 1, sell: 1 } } },
      hideAmounts: true,
    });
    const settings = await bundle.rates.getSettings(SPACE_ID);
    expect(settings.theme).toBe('light');
    expect(settings.preferredMarket).toBe('official');
    expect(settings.hideAmounts).toBe(true);

    const rawSettings = fake.findRow('app_settings', SPACE_ID);
    expect(String(rawSettings?.settings_enc)).toMatch(/AES-256-CTR-HMAC-SHA256/);
    // الحمولة نفسها مشفرة (أعمدة الفرز base_currency/preferred_market تبقى واضحة عمداً)
    expect(String(rawSettings?.settings_enc)).not.toContain('theme');
    expect(String(rawSettings?.settings_enc)).not.toContain('rates');

    await bundle.rates.upsertDailyRatePoint(SPACE_ID, {
      day: '2026-03-02',
      currency: 'USD',
      market: 'parallel',
      buy: 14_550,
      sell: 14_650,
      at: '2026-03-02T08:00:00.000Z',
      source: 'مصرفي',
    });
    await bundle.rates.upsertDailyRatePoint(SPACE_ID, {
      day: '2026-03-01',
      currency: 'USD',
      market: 'parallel',
      buy: 14_500,
      sell: 14_600,
      at: '2026-03-01T08:00:00.000Z',
    });
    const history = await bundle.rates.getRateHistory(SPACE_ID);
    expect(history.map((point) => point.day)).toEqual(['2026-03-01', '2026-03-02']);
    expect(history[1].source).toBe('مصرفي');

    // upsert لا يكرر نقطة نفس اليوم
    await bundle.rates.upsertDailyRatePoint(SPACE_ID, {
      day: '2026-03-02',
      currency: 'USD',
      market: 'parallel',
      buy: 14_700,
      sell: 14_800,
      at: '2026-03-02T09:00:00.000Z',
    });
    expect(fake.count('rate_history')).toBe(2);
    const filtered = await bundle.rates.getRateHistory(SPACE_ID, {
      currency: 'USD',
      market: 'parallel',
      fromDay: '2026-03-02',
    });
    expect(filtered).toHaveLength(1);
    expect(filtered[0].buy).toBe(14_700);
  });
});

describe('linked FX transaction storage',()=>{
  const transfer:Tx={id:'parent',kind:'transfer',currency:'USD',accountId:'from',amount:10000,
  toAccountId:'to',toAmount:11000,date:'2026-12-10T12:00:00.000Z',
  transferFx:{rate:111,referenceRate:112,referenceMinor:11200,differenceMinor:200,commissionMinor:100,currency:'SYP'}};
const accounts:Account[]=[{id:'from',kind:'cash',opening:20000,currency:'USD',name:'A'},
  {id:'to',kind:'cash',opening:500,currency:'SYP',name:'B'}];
  test('migration preserves encrypted FX, child ids and both balances',async()=>{
    const {db,deps,fake}=makeHarness(0);
    db.accounts=accounts;
    db.txs=transferRows(transfer);
    db.recurring=[];
    expect((await migrateActiveSpaceToSQLiteV35(deps)).status).toBe('migrated');
    const r=createRepositories(fake,{resolveKeys,now});
    expect(await r.tx.count(SPACE_ID)).toBe(3);
    expect((await r.tx.getById(SPACE_ID,'parent'))?.transferFx).toEqual(transfer.transferFx);
    expect(fake.findRow('transactions','parent')?.transfer_fx_enc).not.toContain('commissionMinor');
    expect(await r.accounts.recomputeBalanceMinor(SPACE_ID,'from')).toBe(10000n);
    expect(await r.accounts.recomputeBalanceMinor(SPACE_ID,'to')).toBe(11500n);
    await r.accounts.removeWithCascade(SPACE_ID,'to');
    expect(await r.tx.count(SPACE_ID)).toBe(0);
  });
  test('parent-only edits and grouped deletes are transactional',async()=>{
    const db=createFakeSqlite();
    await ensureSchema(db);
    const r=createRepositories(db,{resolveKeys,now});
    for(const a of accounts) await r.accounts.insert(SPACE_ID,a);
    await r.tx.insert(SPACE_ID,transfer);
    await expect(r.tx.update(SPACE_ID,'parent:fee',{amount:19})).rejects.toThrow('linked-row-readonly');
    await r.tx.update(SPACE_ID,'parent',{toAmount:11250});
    expect(await r.tx.getById(SPACE_ID,'parent:fx')).toMatchObject({kind:'income',amount:150,affectsBalance:false});
    await r.tx.remove(SPACE_ID,'parent:fee');
    expect(await r.tx.count(SPACE_ID)).toBe(0);
  });
});
