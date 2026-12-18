/**
 * هجرة v3.4.0/v3.3.0 (JSON مشفّر) → SQLite v3.5.0 (حقول مشفّرة) — ذرّية وآمنة.
 *
 * المبادئ (docs/08 §9):
 *  - JSON القديم **لا يُمسح أبداً** ويبقى fallback للقراءة حتى v3.6.0 على الأقل.
 *  - نسخة طوارئ أولاً، ثم إنشاء SQLite، ثم نسخ داخل معاملة واحدة، ثم تحقق
 *    بـ`counts` و`BigInt` للأرصدة، ثم تفعيل. أي فشل ⇒ rollback وطور `failed`.
 *  - كل التبعيات الخارجية (قراءة legacy، كتابة النسخة، تعليم محرك التخزين) محقونة
 *    حتى يعمل الاختبار بلا AsyncStorage ولا نظام ملفات.
 *  - استئناف بعد انقطاع: `resumeInterruptedMigration` يقرأ `migration_state.phase`
 *    ويقرر الإكمال/الحذف وإعادة النسخ حسب جدول docs §9.6.
 *
 * @module db/migration
 */

import type { DB, Tx } from '../lib/types';
import { sha256Hex } from '../lib/crypt';
import { withTransaction } from './connection';
import {
  createRepositories,
  loadRecurringRules,
  saveRecurringRules,
  upsertSpaceRow,
  upsertUserRow,
  type RepositoryBundle,
} from './repositories';
import { assertMoneyMinor, bigintToMinorNumber, InvalidMoneyError, normalizeSearch } from './rows';
import { ensureSchema, type SqliteBindValue, type SqliteHandle } from './schema';
import type { SpaceCryptoKeys, SpaceKeysResolver } from './sqlite-crypto';

/* ==================== الأنواع ==================== */

export const MIGRATION_TO_VERSION = '3.5.0';

/** أطوار الهجرة كما في docs §9.2 (نفس الأسماء حرفياً) */
export type MigrationPhase =
  | 'idle'
  | 'backup-created'
  | 'sqlite-created'
  | 'copying'
  | 'copied'
  | 'verified'
  | 'activated'
  | 'failed'
  | 'rolled-back';

export type MigrationStatus = 'migrated' | 'already-migrated' | 'blocked' | 'failed' | 'rolled-back';

export type StorageEngine = 'sqlite-v35' | 'legacy-json';

export interface MigrationOutcome {
  status: MigrationStatus;
  spaceId: string;
  phase: MigrationPhase;
  reason?: string;
  backupKey?: string | null;
  verify?: MigrationVerifyReport;
}

export interface LegacyLoadResult {
  /** false = المصدر غير قابل للقراءة — لا نبدأ ولا نمسّ شيئاً */
  ok: boolean;
  db: DB;
  profileId?: string | null;
  userName?: string | null;
  spaceName?: string | null;
  userId?: string | null;
}

export interface EmergencyBackupInput {
  profileId: string | null;
  spaceId: string;
  db: DB;
  sourceHash: string;
  fromVersion: string;
  toVersion: string;
}

/** مصرف النسخة الاحتياطية الطارئة — في الإنتاج يكتب عبر helpers`lib` الحالية */
export interface EmergencyBackupSink {
  write(input: EmergencyBackupInput): Promise<string>;
}

export interface StorageEngineMarker {
  mark(input: {
    profileId: string | null;
    spaceId: string;
    engine: StorageEngine;
  }): Promise<void>;
}

/**
 * تبعيات الهجرة — كل ما يلمس العالم الخارجي محقون.
 * في الإنتاج: `loadLegacy` يلفّ `loadDB()` و`writeEmergencyBackup` يلفّ مساعد التصدير.
 */
export interface MigrationDeps {
  handle: SqliteHandle;
  loadLegacy(): Promise<LegacyLoadResult>;
  resolveKeys: SpaceKeysResolver;
  writeEmergencyBackup(input: EmergencyBackupInput): Promise<string>;
  markStorageEngine?: StorageEngineMarker;
  profileId?: string | null;
  spaceId?: string;
  userId?: string;
  userName?: string | null;
  spaceName?: string | null;
  now?: () => number;
}

export interface MigrationStateRow {
  id: string;
  from_version: string;
  to_version: string;
  phase: MigrationPhase;
  profile_id: string | null;
  space_id: string | null;
  started_at_ms: number;
  updated_at_ms: number;
  error: string | null;
  legacy_backup_key: string | null;
  sqlite_backup_path: string | null;
  source_hash: string | null;
  target_hash: string | null;
}

/* ==================== أخطاء الهجرة ==================== */

/** فشل تحقق ما بعد النسخ — يُسبب rollback كاملاً */
export class MigrationVerificationError extends Error {
  readonly report: MigrationVerifyReport;

  constructor(report: MigrationVerifyReport) {
    super(`migration-verify-failed:${report.reason ?? 'unknown'}`);
    this.name = 'MigrationVerificationError';
    this.report = report;
  }
}

/** بيانات legacy مشوّهة تمنع نسخاً أميناً (مرجع حساب مفقود مثلاً) */
export class MigrationDataError extends Error {
  constructor(reason: string) {
    super(`migration-data-invalid:${reason}`);
    this.name = 'MigrationDataError';
  }
}

/* ==================== أدوات الحالة ==================== */

export function migrationIdOf(spaceId: string): string {
  return `sqlite-v35:${spaceId}`;
}

const MIGRATION_STATE_COLUMNS: readonly string[] = [
  'id',
  'from_version',
  'to_version',
  'phase',
  'profile_id',
  'space_id',
  'started_at_ms',
  'updated_at_ms',
  'error',
  'legacy_backup_key',
  'sqlite_backup_path',
  'source_hash',
  'target_hash',
];

/** يقرأ صف حالة الهجرة لمساحة — null إن لم تبدأ */
export async function readMigrationState(
  handle: SqliteHandle,
  spaceId: string
): Promise<MigrationStateRow | null> {
  const row = await handle.getFirstAsync<Record<string, unknown>>(
    'SELECT * FROM migration_state WHERE id = ?',
    [migrationIdOf(spaceId)]
  );
  if (!row) return null;
  return {
    id: String(row.id),
    from_version: String(row.from_version ?? ''),
    to_version: String(row.to_version ?? ''),
    phase: (String(row.phase ?? 'idle') as MigrationPhase) || 'idle',
    profile_id: row.profile_id === null || row.profile_id === undefined ? null : String(row.profile_id),
    space_id: row.space_id === null || row.space_id === undefined ? null : String(row.space_id),
    started_at_ms: Number(row.started_at_ms ?? 0),
    updated_at_ms: Number(row.updated_at_ms ?? 0),
    error: row.error === null || row.error === undefined ? null : String(row.error),
    legacy_backup_key:
      row.legacy_backup_key === null || row.legacy_backup_key === undefined
        ? null
        : String(row.legacy_backup_key),
    sqlite_backup_path:
      row.sqlite_backup_path === null || row.sqlite_backup_path === undefined
        ? null
        : String(row.sqlite_backup_path),
    source_hash:
      row.source_hash === null || row.source_hash === undefined ? null : String(row.source_hash),
    target_hash:
      row.target_hash === null || row.target_hash === undefined ? null : String(row.target_hash),
  };
}

/** كتابة صف الحالة (upsert) — لا تفتح معاملة بنفسها */
async function writeMigrationState(
  handle: SqliteHandle,
  row: MigrationStateRow
): Promise<void> {
  const existing = await handle.getFirstAsync<{ id: string }>(
    'SELECT id FROM migration_state WHERE id = ?',
    [row.id]
  );
  const values: SqliteBindValue[] = [
    row.from_version,
    row.to_version,
    row.phase,
    row.profile_id,
    row.space_id,
    row.updated_at_ms,
    row.error,
    row.legacy_backup_key,
    row.sqlite_backup_path,
    row.source_hash,
    row.target_hash,
  ];
  if (existing) {
    await handle.runAsync(
      `UPDATE migration_state SET from_version = ?, to_version = ?, phase = ?, profile_id = ?, space_id = ?, updated_at_ms = ?, error = ?, legacy_backup_key = ?, sqlite_backup_path = ?, source_hash = ?, target_hash = ? WHERE id = ?`,
      [...values, row.id]
    );
    return;
  }
  await handle.runAsync(
    `INSERT INTO migration_state (${MIGRATION_STATE_COLUMNS.join(', ')}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id,
      row.from_version,
      row.to_version,
      row.phase,
      row.profile_id,
      row.space_id,
      row.started_at_ms,
      row.updated_at_ms,
      row.error,
      row.legacy_backup_key,
      row.sqlite_backup_path,
      row.source_hash,
      row.target_hash,
    ]
  );
}

/** يحدّث الطور فقط مع الحفاظ على بقية حقول الحالة */
async function setPhase(
  handle: SqliteHandle,
  spaceId: string,
  phase: MigrationPhase,
  extra?: Partial<Pick<MigrationStateRow, 'error' | 'target_hash' | 'legacy_backup_key'>>,
  now: () => number = Date.now
): Promise<void> {
  const current = await readMigrationState(handle, spaceId);
  const timestamp = now();
  if (!current) {
    await writeMigrationState(handle, {
      id: migrationIdOf(spaceId),
      from_version: 'unknown',
      to_version: MIGRATION_TO_VERSION,
      phase,
      profile_id: null,
      space_id: spaceId,
      started_at_ms: timestamp,
      updated_at_ms: timestamp,
      error: extra?.error ?? null,
      legacy_backup_key: extra?.legacy_backup_key ?? null,
      sqlite_backup_path: null,
      source_hash: null,
      target_hash: extra?.target_hash ?? null,
    });
    return;
  }
  await writeMigrationState(handle, {
    ...current,
    phase,
    updated_at_ms: timestamp,
    error: extra?.error !== undefined ? extra.error : current.error,
    target_hash: extra?.target_hash !== undefined ? extra.target_hash : current.target_hash,
    legacy_backup_key:
      extra?.legacy_backup_key !== undefined ? extra.legacy_backup_key : current.legacy_backup_key,
  });
}

/* ==================== تمثيل حتمي للبصمة ==================== */

/** JSON بترتيب مفاتيح ثابت — يسمح بمقارنة بصمات نفس البيانات عبر عمليات مختلفة */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const body = keys
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',');
  return `{${body}}`;
}

/** بصمة SHA-256 لقاعدة JSON المصدر — تُخزَّن في `source_hash` لمقارنة الاستئناف */
export function hashCanonicalDb(db: DB): Promise<string> {
  return sha256Hex(stableStringify(db));
}

/* ==================== التحقق (counts + BigInt) ==================== */

export interface CountPair {
  source: number;
  target: number;
}

export interface BalancePair {
  source: string;
  target: string;
}

export interface MigrationVerifyReport {
  ok: boolean;
  reason?: string;
  counts: Record<string, CountPair>;
  /** أرصدة الحسابات بـBigInt ممثلة نصاً (لا float) */
  balances: Record<string, BalancePair>;
  /** مجاميع (نوع الحركة:العملة) بـBigInt ممثلة نصاً */
  currencySums: Record<string, BalancePair>;
}

/**
 * أرصدة الحسابات من JSON المصدر بـBigInt:
 * افتتاحي + دخل − مصروف − تحويل صادر + تحويل وارد.
 */
export function recomputeBalancesFromJsonBigInt(db: DB): Map<string, bigint> {
  const balances = new Map<string, bigint>();
  for (const account of db.accounts) {
    balances.set(account.id, BigInt(assertMoneyMinor(account.opening ?? 0, 'account.opening')));
  }
  for (const tx of db.txs) {
    if (tx.affectsBalance===false) continue;
    const amount = BigInt(assertMoneyMinor(tx.amount, 'tx.amount'));
    const source = balances.get(tx.accountId);
    if (source !== undefined) {
      balances.set(tx.accountId, tx.kind === 'income' ? source + amount : source - amount);
    }
    if (tx.kind === 'transfer' && tx.toAccountId && tx.toAmount !== undefined) {
      const incoming = BigInt(assertMoneyMinor(tx.toAmount, 'tx.toAmount'));
      const target = balances.get(tx.toAccountId);
      if (target !== undefined) balances.set(tx.toAccountId, target + incoming);
    }
  }
  return balances;
}

/** أرصدة الحسابات من SQLite بـBigInt عبر أعمدة الفرز (المحمية بـrow_mac) */
export async function recomputeBalancesFromSQLiteBigInt(
  handle: SqliteHandle,
  spaceId: string
): Promise<Map<string, bigint>> {
  const accountRows = await handle.getAllAsync<Record<string, unknown>>(
    'SELECT id, currency, opening_sort_minor FROM accounts WHERE space_id = ?',
    [spaceId]
  );
  const balances = new Map<string, bigint>();
  const currencyOf = new Map<string, string>();
  for (const row of accountRows) {
    const id = String(row.id);
    currencyOf.set(id, String(row.currency));
    const opening = Number(row.opening_sort_minor ?? 0);
    balances.set(id, BigInt(assertMoneyMinor(opening, 'account.opening')));
  }

  const txRows = await handle.getAllAsync<Record<string, unknown>>(
    `SELECT kind, amount_sort_minor, to_amount_sort_minor, currency, account_id, to_account_id, affects_balance
     FROM transactions WHERE space_id = ?`,
    [spaceId]
  );
  for (const row of txRows) {
    if (row.affects_balance===0) continue;
    const kind = String(row.kind);
    const amount = Number(row.amount_sort_minor ?? 0);
    const currency = String(row.currency);
    const accountId = String(row.account_id);
    if (currencyOf.get(accountId) === currency && balances.has(accountId)) {
      const minor = BigInt(assertMoneyMinor(amount, 'tx.amount'));
      const current = balances.get(accountId) as bigint;
      balances.set(accountId, kind === 'income' ? current + minor : current - minor);
    }
    const toAccountId = row.to_account_id === null ? null : String(row.to_account_id);
    if (kind === 'transfer' && toAccountId && balances.has(toAccountId)) {
      const incomingRaw = row.to_amount_sort_minor;
      if (incomingRaw !== null && incomingRaw !== undefined) {
        const incoming = BigInt(assertMoneyMinor(Number(incomingRaw), 'tx.toAmount'));
        balances.set(toAccountId, (balances.get(toAccountId) as bigint) + incoming);
      }
    }
  }
  return balances;
}

/** مجاميع (النوع:العملة) من JSON المصدر بـBigInt */
export function recomputeCurrencySumsFromJsonBigInt(db: DB): Map<string, bigint> {
  const sums = new Map<string, bigint>();
  for (const tx of db.txs) {
    const key = `${tx.kind}:${tx.currency}`;
    const amount = BigInt(assertMoneyMinor(tx.amount, 'tx.amount'));
    sums.set(key, (sums.get(key) ?? BigInt(0)) + amount);
  }
  return sums;
}

/** مجاميع (النوع:العملة) من SQLite بـBigInt */
export async function recomputeCurrencySumsFromSQLiteBigInt(
  handle: SqliteHandle,
  spaceId: string
): Promise<Map<string, bigint>> {
  const rows = await handle.getAllAsync<Record<string, unknown>>(
    'SELECT kind, currency, amount_sort_minor FROM transactions WHERE space_id = ?',
    [spaceId]
  );
  const sums = new Map<string, bigint>();
  for (const row of rows) {
    const key = `${String(row.kind)}:${String(row.currency)}`;
    const amount = BigInt(assertMoneyMinor(Number(row.amount_sort_minor ?? 0), 'tx.amount'));
    sums.set(key, (sums.get(key) ?? BigInt(0)) + amount);
  }
  return sums;
}

async function countRows(handle: SqliteHandle, table: string, spaceId: string): Promise<number> {
  const row = await handle.getFirstAsync<{ c: number }>(
    `SELECT COUNT(*) AS c FROM ${table} WHERE space_id = ?`,
    [spaceId]
  );
  return row ? Number(row.c) : 0;
}

/** عدد نقاط السعر المتميزة (عملة، سوق، يوم) في المصدر — نفس مفتاح التكرار الفريد */
export function distinctRatePointCount(db: DB): number {
  const keys = new Set<string>();
  for (const point of db.rateHistory) {
    keys.add(`${point.day}|${point.currency}|${point.market}`);
  }
  return keys.size;
}

/** عدد التصنيفات المتميزة بمفتاح الفهرس الفريد (kind, name_norm) */
export function distinctCategoryCount(db: DB): number {
  const keys = new Set<string>();
  for (const category of db.categories) {
    keys.add(`${category.kind}|${normalizeSearch(category.name) ?? ''}`);
  }
  return keys.size;
}

/** عدد الموازنات القابلة للنسخ والمتميزة بمفتاح (category, month) */
export function distinctBudgetCount(db: DB): number {
  const categoryIds = new Set(db.categories.map((category) => category.id));
  const keys = new Set<string>();
  for (const budget of db.budgets) {
    if (!categoryIds.has(budget.categoryId)) continue;
    keys.add(`${budget.categoryId}|${budget.month}`);
  }
  return keys.size;
}

const TABLES_TO_COUNT: readonly string[] = [
  'categories',
  'accounts',
  'transactions',
  'budgets',
  'debts',
  'goals',
  'rate_history',
];

/**
 * تحقق ما بعد النسخ: عدد الصفوف لكل جدول + أرصدة كل حساب بـBigInt + مجاميع العملات.
 * أي اختلاف ⇒ `ok:false` مع سبب دقيق، والمستدعي يُلزم بالتراجع.
 */
export async function verifyMigration(
  handle: SqliteHandle,
  spaceId: string,
  source: DB
): Promise<MigrationVerifyReport> {
  // موازنة يشير لتصنيف غير موجود لا تُنسخ (قيد FK) — تُستثنى من عدد المصدر أيضاً
  const counts: Record<string, CountPair> = {
    categories: { source: distinctCategoryCount(source), target: await countRows(handle, 'categories', spaceId) },
    accounts: { source: source.accounts.length, target: await countRows(handle, 'accounts', spaceId) },
    transactions: { source: source.txs.length, target: await countRows(handle, 'transactions', spaceId) },
    budgets: { source: distinctBudgetCount(source), target: await countRows(handle, 'budgets', spaceId) },
    debts: { source: source.debts.length, target: await countRows(handle, 'debts', spaceId) },
    goals: { source: source.goals.length, target: await countRows(handle, 'goals', spaceId) },
    rate_history: {
      source: distinctRatePointCount(source),
      target: await countRows(handle, 'rate_history', spaceId),
    },
  };

  const report: MigrationVerifyReport = { ok: true, counts, balances: {}, currencySums: {} };

  for (const [name, pair] of Object.entries(counts)) {
    if (pair.source !== pair.target) {
      return { ...report, ok: false, reason: `count-mismatch:${name}` };
    }
  }

  const sourceBalances = recomputeBalancesFromJsonBigInt(source);
  const targetBalances = await recomputeBalancesFromSQLiteBigInt(handle, spaceId);
  for (const [accountId, sourceBalance] of sourceBalances) {
    const targetBalance = targetBalances.get(accountId);
    const targetText = targetBalance === undefined ? 'missing' : targetBalance.toString();
    report.balances[accountId] = { source: sourceBalance.toString(), target: targetText };
    if (targetBalance === undefined || targetBalance !== sourceBalance) {
      return {
        ...report,
        ok: false,
        reason: `balance-mismatch:${accountId}:${sourceBalance.toString()}:${targetText}`,
      };
    }
  }

  const sourceSums = recomputeCurrencySumsFromJsonBigInt(source);
  const targetSums = await recomputeCurrencySumsFromSQLiteBigInt(handle, spaceId);
  for (const [key, sourceSum] of sourceSums) {
    const targetSum = targetSums.get(key) ?? BigInt(0);
    report.currencySums[key] = { source: sourceSum.toString(), target: targetSum.toString() };
    if (targetSum !== sourceSum) {
      return {
        ...report,
        ok: false,
        reason: `currency-sum-mismatch:${key}:${sourceSum.toString()}:${targetSum.toString()}`,
      };
    }
  }

  return report;
}

/* ==================== النسخ ==================== */

function resolveSpaceId(deps: MigrationDeps): string {
  return deps.spaceId ?? deps.profileId ?? 'legacy-space';
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return `${error.name}:${error.message}`;
  return String(error);
}

/**
 * ينسخ محتوى قاعدة JSON إلى جداول SQLite عبر المستودعات (نفس التشفير والبصمات
 * التي ستُستخدم بعد التفعيل). يجب أن يُستدعى داخل معاملة واحدة.
 */
async function copySpaceRows(
  db: SqliteHandle,
  repositories: RepositoryBundle,
  keys: SpaceCryptoKeys,
  spaceId: string,
  source: DB,
  opts: { userId: string; userName: string; spaceName: string; now: () => number }
): Promise<void> {
  const { userId, userName, spaceName, now } = opts;

  await upsertUserRow(db, keys, { id: userId, name: userName || 'User', isAdmin: true }, now);
  await upsertSpaceRow(
    db,
    keys,
    { id: spaceId, userId, name: spaceName || 'Space', lastUsedAtMs: now() },
    now
  );

  const categoryIds = new Set<string>();
  const categoryKeys = new Set<string>();
  for (const category of source.categories) {
    // فهرس فريد (space, kind, name_norm): تكرار قديم لا يُسقط الهجرة — يُتجاوز فقط
    const uniqueKey = `${category.kind}|${normalizeSearch(category.name) ?? ''}`;
    if (categoryKeys.has(uniqueKey)) continue;
    categoryKeys.add(uniqueKey);
    await repositories.budgetGoals.upsertCategory(spaceId, category);
    categoryIds.add(category.id);
  }

  const accountIds = new Set<string>();
  for (const account of source.accounts) {
    await repositories.accounts.insert(spaceId, account);
    accountIds.add(account.id);
  }

  // مرجع حساب مفقود = بيانات مشوّهة: نرفض النسخ بدل تغيير معنى الأرصدة بصمت
  const children=new Map<string,Tx[]>();
  for(const tx of source.txs) if(tx.linkedTransferRole && tx.transferGroupId){
    const group=children.get(tx.transferGroupId)??[];
    group.push(tx);
    children.set(tx.transferGroupId,group);
  }
  for (const tx of source.txs) {
    if(tx.linkedTransferRole) continue;
    if (!accountIds.has(tx.accountId)) {
      throw new MigrationDataError(`dangling-account:${tx.accountId}:${tx.id}`);
    }
    if (tx.kind === 'transfer' && tx.toAccountId && !accountIds.has(tx.toAccountId)) {
      throw new MigrationDataError(`dangling-to-account:${tx.toAccountId}:${tx.id}`);
    }
    const safe = tx.categoryId && categoryIds.has(tx.categoryId)
      ? tx
      : { ...tx, categoryId: undefined };
    await repositories.tx.insert(spaceId, {
      ...safe,
      ...(safe.categoryId ? {} : { splits: safe.splits?.filter((s) => categoryIds.has(s.categoryId)) }),
    },children.get(tx.id)??[]);
  }

  const budgetKeys = new Set<string>();
  for (const budget of source.budgets) {
    if (!categoryIds.has(budget.categoryId)) continue; // قيد FK: تصنيف محذوف
    // فهرس فريد (space, category, month): تكرار قديم يُتجاوز بدل إفشال الهجرة
    const uniqueKey = `${budget.categoryId}|${budget.month}`;
    if (budgetKeys.has(uniqueKey)) continue;
    budgetKeys.add(uniqueKey);
    await repositories.budgetGoals.upsertBudget(spaceId, budget);
  }
  for (const debt of source.debts) {
    await repositories.debts.insert(spaceId, debt);
  }
  for (const goal of source.goals) {
    await repositories.budgetGoals.insertGoal(spaceId, goal);
  }

  // نقاط السعر: تُدمج بالتكرار الفريد (عملة/سوق/يوم) بلا كسر مفتاح فريد
  for (const point of source.rateHistory) {
    await repositories.rates.upsertDailyRatePoint(spaceId, point);
  }

  await repositories.rates.updateSettings(spaceId, source.settings);
  if (source.recurring && source.recurring.length) {
    await saveRecurringRules(db, keys, spaceId, source.recurring);
  }
}

/* ==================== الهجرة الرئيسية ==================== */

/**
 * الخطوات الذرية (docs §9.4):
 * idle → backup-created → sqlite-created → copying → copied → verified → activated.
 * أي فشل داخل المعاملة ⇒ rollback كامل + طور `failed` وبيانات legacy سليمة.
 */
export async function migrateActiveSpaceToSQLiteV35(
  deps: MigrationDeps
): Promise<MigrationOutcome> {
  const now = deps.now ?? Date.now;
  const handle = deps.handle;
  const spaceId = resolveSpaceId(deps);

  const legacy = await deps.loadLegacy();
  if (!legacy.ok) {
    return { status: 'blocked', spaceId, phase: 'idle', reason: 'legacy-db-not-readable' };
  }
  const source = legacy.db;
  const profileId = deps.profileId ?? legacy.profileId ?? null;
  const userId = deps.userId ?? legacy.userId ?? 'u-default';
  const userName = deps.userName ?? legacy.userName ?? 'User';
  const spaceName = deps.spaceName ?? legacy.spaceName ?? 'Space';
  const fromVersion = String((source as { version?: unknown }).version ?? 'unknown');

  // 0) المخطط أولاً: لا يمكن تسجيل أي طور قبل وجود جدول `migration_state`.
  //    إنشاء المخطط idempotent ولا يمسّ JSON المصدر بتاتاً.
  try {
    await ensureSchema(handle, { now });
  } catch (error) {
    // لا مكان لتسجيل الفشل بعد — نُبلّغ المستدعي والمصدر سليم
    return { status: 'failed', spaceId, phase: 'idle', reason: errorMessage(error) };
  }

  const existing = await readMigrationState(handle, spaceId);
  if (existing?.phase === 'activated') {
    return { status: 'already-migrated', spaceId, phase: 'activated' };
  }
  // بدء نظيف: أي صفوف هدف متبقية من محاولة سابقة تُمسح قبل إعادة النسخ
  // (تمنع تصادم المفاتيح الأساسية عند إعادة الهجرة بعد فشل).
  if (existing && existing.phase !== 'idle') {
    await deleteSpaceRows(handle, spaceId);
  }

  const sourceHash = await hashCanonicalDb(source);
  const startedAt = existing?.started_at_ms ?? now();
  const keys = await deps.resolveKeys(spaceId);

  const base: MigrationStateRow = {
    id: migrationIdOf(spaceId),
    from_version: fromVersion,
    to_version: MIGRATION_TO_VERSION,
    phase: 'backup-created',
    profile_id: profileId,
    space_id: spaceId,
    started_at_ms: startedAt,
    updated_at_ms: now(),
    error: null,
    legacy_backup_key: null,
    sqlite_backup_path: null,
    source_hash: sourceHash,
    target_hash: null,
  };

  // 1) نسخة طوارئ قبل أي لمس لـSQLite — فشلها يمنع البدء.
  //    إن وُجدت نسخة من محاولة سابقة نعيد استخدامها (المصدر للقراءة فقط ولم يتغيّر).
  let backupKey: string | null = existing?.legacy_backup_key ?? null;
  if (!backupKey) {
    try {
      backupKey = await deps.writeEmergencyBackup({
        profileId,
        spaceId,
        db: source,
        sourceHash,
        fromVersion,
        toVersion: MIGRATION_TO_VERSION,
      });
    } catch (error) {
      await writeMigrationState(handle, {
        ...base,
        phase: 'failed',
        error: `backup-failed:${errorMessage(error)}`,
        updated_at_ms: now(),
      });
      return { status: 'failed', spaceId, phase: 'failed', reason: 'backup-failed' };
    }
  }
  await writeMigrationState(handle, {
    ...base,
    phase: 'backup-created',
    legacy_backup_key: backupKey,
  });

  await setPhase(handle, spaceId, 'sqlite-created', { legacy_backup_key: backupKey }, now);

  // 3) النسخ + التحقق + التفعيل داخل معاملة واحدة
  let report: MigrationVerifyReport | undefined;

  try {
    await withTransaction(handle, async (db) => {
      // المستودعات تُبنى على **مقبض المعاملة** لا على المقبض الخارجي: expo-sqlite
      // تفتح اتصالاً منفصلاً للمعاملة الحصرية، والكتابة عبر المقبض الخارجي تخرج عنها.
      const repositories = createRepositories(db, { resolveKeys: deps.resolveKeys, now });
      await setPhase(db, spaceId, 'copying', undefined, now);
      await copySpaceRows(db, repositories, keys, spaceId, source, {
        userId,
        userName,
        spaceName,
        now,
      });
      await setPhase(db, spaceId, 'copied', undefined, now);

      report = await verifyMigration(db, spaceId, source);
      if (!report.ok) throw new MigrationVerificationError(report);
      await setPhase(db, spaceId, 'verified', undefined, now);

      if (deps.markStorageEngine) {
        await deps.markStorageEngine.mark({ profileId, spaceId, engine: 'sqlite-v35' });
      }
      await setPhase(db, spaceId, 'activated', undefined, now);
    });
  } catch (error) {
    // withTransaction تكفّلت بالـrollback — نثبت الفشل خارج المعاملة ونترك legacy كما هو
    await setPhase(handle, spaceId, 'failed', { error: errorMessage(error) }, now);
    return {
      status: 'failed',
      spaceId,
      phase: 'failed',
      reason: error instanceof MigrationVerificationError ? error.message : errorMessage(error),
      backupKey,
      verify: report,
    };
  }

  return {
    status: 'migrated',
    spaceId,
    phase: 'activated',
    backupKey,
    verify: report,
  };
}

/* ==================== الاستئناف بعد انقطاع ==================== */

/**
 * يحذف كل صفوف مساحة من SQLite (بترتيب يحترم المفاتيح الأجنبية) دون لمس JSON.
 * يُستدعى قبل إعادة النسخ أو عند التراجع.
 */
export async function deleteSpaceRows(handle: SqliteHandle, spaceId: string): Promise<void> {
  await withTransaction(handle, async (db) => {
    await db.runAsync('DELETE FROM app_settings WHERE space_id = ?', [spaceId]);
    await db.runAsync('DELETE FROM rate_history WHERE space_id = ?', [spaceId]);
    await db.runAsync('DELETE FROM goals WHERE space_id = ?', [spaceId]);
    await db.runAsync('DELETE FROM debt_payments WHERE space_id = ?', [spaceId]);
    await db.runAsync('DELETE FROM debts WHERE space_id = ?', [spaceId]);
    await db.runAsync('DELETE FROM budgets WHERE space_id = ?', [spaceId]);
    await db.runAsync('DELETE FROM transaction_splits WHERE space_id = ?', [spaceId]);
    await db.runAsync('DELETE FROM transactions WHERE space_id = ?', [spaceId]);
    await db.runAsync('DELETE FROM categories WHERE space_id = ?', [spaceId]);
    await db.runAsync('DELETE FROM accounts WHERE space_id = ?', [spaceId]);
    await db.runAsync('DELETE FROM spaces WHERE id = ?', [spaceId]);
  });
}

/**
 * التراجع الكامل عن v3.5.0 لمساحة (docs §9.7): يحذف صفوفها، يعيد محرك التخزين
 * إلى `legacy-json`، ويضع الطور `rolled-back`. JSON القديم لم يُمسّ فيُستخدم فوراً.
 */
export async function rollbackSQLiteV35(
  handle: SqliteHandle,
  spaceId: string,
  opts?: { markStorageEngine?: StorageEngineMarker; profileId?: string | null; now?: () => number }
): Promise<void> {
  const now = opts?.now ?? Date.now;
  await deleteSpaceRows(handle, spaceId);
  if (opts?.markStorageEngine) {
    await opts.markStorageEngine.mark({
      profileId: opts.profileId ?? null,
      spaceId,
      engine: 'legacy-json',
    });
  }
  await setPhase(handle, spaceId, 'rolled-back', { error: null, target_hash: null }, now);
}

/**
 * مدخل الإقلاع بعد انقطاع (docs §9.6): يقرأ الطور ويقرر:
 *  - `activated` ⇒ لا شيء (SQLite هو المحرك).
 *  - `failed`/`rolled-back`/`idle`/غياب الحالة ⇒ بدء هجرة نظيفة.
 *  - `backup-created`/`sqlite-created`/`copying` ⇒ حذف الهدف الجزئي وإعادة النسخ.
 *  - `copied` ⇒ إعادة التحقق ثم التفعيل أو الإعادة.
 *  - `verified` ⇒ تفعيل مباشر إن طابق `source_hash`، وإلا إعادة.
 */
export async function resumeInterruptedMigration(deps: MigrationDeps): Promise<MigrationOutcome> {
  const now = deps.now ?? Date.now;
  const handle = deps.handle;
  const spaceId = resolveSpaceId(deps);
  const state = await readMigrationState(handle, spaceId);

  if (!state) return migrateActiveSpaceToSQLiteV35(deps);

  switch (state.phase) {
    case 'activated':
      return { status: 'already-migrated', spaceId, phase: 'activated' };

    case 'backup-created':
    case 'sqlite-created':
    case 'copying': {
      await deleteSpaceRows(handle, spaceId);
      return migrateActiveSpaceToSQLiteV35(deps);
    }

    case 'copied': {
      const legacy = await deps.loadLegacy();
      if (!legacy.ok) {
        return { status: 'blocked', spaceId, phase: 'copied', reason: 'legacy-db-not-readable' };
      }
      const report = await verifyMigration(handle, spaceId, legacy.db);
      if (!report.ok) {
        await deleteSpaceRows(handle, spaceId);
        return migrateActiveSpaceToSQLiteV35(deps);
      }
      await setPhase(handle, spaceId, 'verified', undefined, now);
      if (deps.markStorageEngine) {
        await deps.markStorageEngine.mark({
          profileId: state.profile_id,
          spaceId,
          engine: 'sqlite-v35',
        });
      }
      await setPhase(handle, spaceId, 'activated', undefined, now);
      return { status: 'migrated', spaceId, phase: 'activated', verify: report };
    }

    case 'verified': {
      const legacy = await deps.loadLegacy();
      if (!legacy.ok) {
        return { status: 'blocked', spaceId, phase: 'verified', reason: 'legacy-db-not-readable' };
      }
      const sourceHash = await hashCanonicalDb(legacy.db);
      if (state.source_hash && sourceHash !== state.source_hash) {
        // المصدر تغيّر بعد التحقق: النسخة غير أمينة — نعيد من الصفر
        await deleteSpaceRows(handle, spaceId);
        return migrateActiveSpaceToSQLiteV35(deps);
      }
      if (deps.markStorageEngine) {
        await deps.markStorageEngine.mark({
          profileId: state.profile_id,
          spaceId,
          engine: 'sqlite-v35',
        });
      }
      await setPhase(handle, spaceId, 'activated', undefined, now);
      return { status: 'migrated', spaceId, phase: 'activated' };
    }

    case 'failed':
    case 'rolled-back':
    case 'idle':
    default: {
      await deleteSpaceRows(handle, spaceId);
      return migrateActiveSpaceToSQLiteV35(deps);
    }
  }
}

/* ==================== مساعدات للمنسّق ==================== */

/** يحوّل BigInt رصيداً إلى number آمناً للعرض (يرفض التجاوز) */
export function balanceToDisplayNumber(balance: bigint): number {
  return bigintToMinorNumber(balance < BigInt(0) ? -balance : balance, 'balance');
}

/** اسم الطور العربي — للواجهة التشخيصية */
export function describePhase(phase: MigrationPhase): string {
  switch (phase) {
    case 'idle':
      return 'لم تبدأ';
    case 'backup-created':
      return 'نسخة الطوارئ محفوظة';
    case 'sqlite-created':
      return 'قاعدة SQLite أُنشئت';
    case 'copying':
      return 'جاري النسخ';
    case 'copied':
      return 'انتهى النسخ';
    case 'verified':
      return 'تم التحقق';
    case 'activated':
      return 'SQLite هو المحرك';
    case 'failed':
      return 'فشلت — المصدر سليم';
    case 'rolled-back':
      return 'تراجعت بالكامل';
    default:
      return phase;
  }
}

/** إعادة تصدير مساعدات التقارير للمستدعين */
export { loadRecurringRules, saveRecurringRules, InvalidMoneyError };
