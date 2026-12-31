// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * الدفتر الحي الصفّي — SQLite (v4.6.0 / M3، §5).
 *
 * الفكرة: بعد ترحيل متحقَّق منه فقط، تُكتب تغييرات الدفتر **صفّاً بصفّ** داخل
 * معاملة واحدة بدلاً من تسلسل وتشفير الدفتر كاملاً في AsyncStorage. حمولة
 * المصدر المشفّرة تبقى كما هي (للقراءة/الطوارئ)، وعلم الميزة
 * `ledgerSource` هو وحدة التحويل والرجوع.
 *
 * الضمانات هنا:
 *  - كل عملية = معاملة واحدة (حركة + تقسيماتها + صفوف مجموعة التحويل + بقية الفروق).
 *  - طابور كاتب واحد لكل مساحة + رقم مراجعة تصاعدي يُقارن داخل المعاملة
 *    (لا كتابة متأخرة تحلّ محل أحدث).
 *  - لا نجاح قبل التزام المعاملة؛ الفشل يرمي ويُبقي اللقطة السابقة كما هي.
 *  - الترحيل على دفعات 500 مع نقطة تحقق قابلة للاستئناف، وإعادة التشغيل idempotent
 *    (upsert بالمعرّف)، وبوابة مطابقة مالية كاملة قبل التفعيل.
 *  - الملفات المجمّدة (`sqlite-crypto.ts` وغيرها) تُستهلك كما هي بلا أي تعديل.
 *
 * @module db/live-ledger
 */

import type {
  Account,
  Budget,
  Category,
  DB,
  Debt,
  Goal,
  RatePoint,
  Settings,
  Tx,
} from '../lib/types';
import { openMahfazatiDb, withTransaction } from './connection';
import {
  createLiveTransactionWriter,
  createRepositories,
  loadRecurringRules,
  replaceSpaceSettings,
  saveRecurringRules,
  upsertSpaceRow,
  upsertUserRow,
  type RepositoryBundle,
} from './repositories';
import { decodeTxCursor, normalizeSearch } from './rows';
import { ensureSchema, type SqliteHandle } from './schema';
import {
  ensureSpaceCryptoKeys,
  type SpaceCryptoKeys,
  type SpaceKeysResolver,
} from './sqlite-crypto';
import {
  hashCanonicalDb,
  recomputeBalancesFromJsonBigInt,
  recomputeBalancesFromSQLiteBigInt,
  recomputeCurrencySumsFromJsonBigInt,
  recomputeCurrencySumsFromSQLiteBigInt,
  stableStringify,
} from './migration';
import { assertStandaloneWrite } from '../lib/ledger-commit';
import { LEGACY_LEDGER_SPACE, ledgerStorageId } from '../lib/ledger-source';

/* ==================== ثوابت ==================== */

/** حجم دفعة الترحيل الملزم (§5.4): 500 حركة */
export const LIVE_LEDGER_BATCH_SIZE = 500;

/** سقف قائمة الفروق المشروحة داخل تقرير المطابقة (لا نغرق التقرير) */
const MAX_REPORT_DIFFERENCES = 60;

/** تسميات الجداول الإدارية للدفتر الصفّي (تُنشأ idempotent بلا لمس مخطط 0040) */
export const LIVE_LEDGER_TABLES_SQL = `
CREATE TABLE IF NOT EXISTS live_ledger_state (
  space_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  updated_at_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS live_ledger_meta (
  space_id TEXT PRIMARY KEY NOT NULL,
  meta_json TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS live_ledger_migration (
  space_id TEXT PRIMARY KEY NOT NULL,
  source_hash TEXT NOT NULL,
  phase TEXT NOT NULL,
  next_index INTEGER NOT NULL DEFAULT -1,
  total_txs INTEGER NOT NULL DEFAULT 0,
  batch_size INTEGER NOT NULL DEFAULT 500,
  backup_key TEXT,
  error TEXT,
  started_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS live_ledger_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  intent_id TEXT NOT NULL,
  ciphertext TEXT NOT NULL
);
`;

/* ==================== أخطاء ==================== */

/** مراجعة مخزّنة أحدث من اللقطة التي يحملها الكاتب — يُرفض الكتابة المتأخرة */
export class LiveLedgerConflictError extends Error {
  readonly spaceId: string;
  readonly expected: number;
  readonly actual: number;

  constructor(spaceId: string, expected: number, actual: number) {
    super(`live-ledger-conflict:${spaceId}:${expected}!=${actual}`);
    this.name = 'LiveLedgerConflictError';
    this.spaceId = spaceId;
    this.expected = expected;
    this.actual = actual;
  }
}

/** لا يوجد صف حالة للمساحة — يجب الترحيل والتحقق أولاً */
export class LiveLedgerNotInitializedError extends Error {
  constructor(spaceId: string) {
    super(`live-ledger-not-initialized:${spaceId}`);
    this.name = 'LiveLedgerNotInitializedError';
  }
}

/* ==================== المقبض والاختبارات ==================== */

let injectedHandle: SqliteHandle | null = null;

export interface LiveLedgerOptions {
  /** مقبض بديل (اختبارات/تشخيص)؛ غيابه = الاتصال الحقيقي أو المحقون */
  handle?: SqliteHandle;
  resolveKeys?: SpaceKeysResolver;
  now?: () => number;
}

export function __setLiveLedgerHandleForTests(handle: SqliteHandle | null): void {
  injectedHandle = handle;
}

/** تصفير اللقطات والطوابير (بين الاختبارات أو بعد تبديل المساحة في التشخيص) */
export function __resetLiveLedgerForTests(): void {
  snapshots.clear();
  writeQueues.clear();
}

async function resolveHandle(explicit?: SqliteHandle): Promise<SqliteHandle> {
  if (explicit) return explicit;
  if (injectedHandle) return injectedHandle;
  return openMahfazatiDb();
}

async function ensureLiveTables(handle: SqliteHandle): Promise<void> {
  // المخطط الأساسي في الإنتاج يُطبَّق داخل openMahfazatiDb؛ هنا نضمن جداول
  // الدفتر الصفّي الإدارية فقط. في الاختبارات (fake-sqlite) تُسجَّل CREATE وتُتجاهل.
  await handle.execAsync(LIVE_LEDGER_TABLES_SQL);
}

/** للاختبارات التي تستدعي الدوال على fake-sqlite: يطبّق المخطط الكامل ثم جداول M3 */
export async function ensureLiveLedgerSchemaForTests(
  handle: SqliteHandle,
  now?: () => number
): Promise<void> {
  await ensureSchema(handle, now ? { now } : undefined);
  await ensureLiveTables(handle);
}

/* ==================== البيانات الوصفية للدفتر الصفّي ==================== */

export interface LiveOrderMeta {
  accounts?: string[];
  categories?: string[];
  budgets?: string[];
  goals?: string[];
  debts?: string[];
  rateHistory?: string[];
}

export interface LiveTxLink {
  paymentDebtId?: string;
  paymentSpaceId?: string;
}

export interface LiveLedgerMeta {
  ledgerSources?: string[];
  order?: LiveOrderMeta;
  txLinks?: Record<string, LiveTxLink>;
  debtLinked?: string[];
}

export function rateKeyOf(point: Pick<RatePoint, 'day' | 'currency' | 'market'>): string {
  return `${point.day}|${point.currency}|${point.market}`;
}

/** يبني البيانات الوصفية من نموذج الدفتر (حقول لا مكان لها في مخطط 0040) */
export function buildLiveMeta(db: DB): LiveLedgerMeta {
  const meta: LiveLedgerMeta = {
    order: {
      accounts: db.accounts.map((account) => account.id),
      categories: db.categories.map((category) => category.id),
      budgets: db.budgets.map((budget) => budget.id),
      goals: db.goals.map((goal) => goal.id),
      debts: db.debts.map((debt) => debt.id),
      rateHistory: db.rateHistory.map(rateKeyOf),
    },
  };
  if (db.ledgerSources) meta.ledgerSources = [...db.ledgerSources];
  const txLinks: Record<string, LiveTxLink> = {};
  for (const tx of db.txs) {
    if (!tx.paymentDebtId && !tx.paymentSpaceId) continue;
    const link: LiveTxLink = {};
    if (tx.paymentDebtId) link.paymentDebtId = tx.paymentDebtId;
    if (tx.paymentSpaceId) link.paymentSpaceId = tx.paymentSpaceId;
    txLinks[tx.id] = link;
  }
  if (Object.keys(txLinks).length > 0) meta.txLinks = txLinks;
  const debtLinked = db.debts.filter((debt) => debt.hasLinkedPayments === true).map((debt) => debt.id);
  if (debtLinked.length > 0) meta.debtLinked = debtLinked;
  return meta;
}

function parseMeta(raw: string): LiveLedgerMeta {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw Error('live-ledger-meta-corrupt');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw Error('live-ledger-meta-corrupt');
  }
  const source = parsed as Record<string, unknown>;
  const meta: LiveLedgerMeta = {};
  if (Array.isArray(source.ledgerSources)) {
    meta.ledgerSources = source.ledgerSources.filter((id): id is string => typeof id === 'string');
  }
  if (source.order && typeof source.order === 'object') {
    const order = source.order as Record<string, unknown>;
    const out: LiveOrderMeta = {};
    for (const key of ['accounts', 'categories', 'budgets', 'goals', 'debts', 'rateHistory'] as const) {
      const list = order[key];
      if (Array.isArray(list)) out[key] = list.filter((id): id is string => typeof id === 'string');
    }
    meta.order = out;
  }
  if (source.txLinks && typeof source.txLinks === 'object' && !Array.isArray(source.txLinks)) {
    const links: Record<string, LiveTxLink> = {};
    for (const [id, value] of Object.entries(source.txLinks as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const row = value as Record<string, unknown>;
      const link: LiveTxLink = {};
      if (typeof row.paymentDebtId === 'string') link.paymentDebtId = row.paymentDebtId;
      if (typeof row.paymentSpaceId === 'string') link.paymentSpaceId = row.paymentSpaceId;
      if (link.paymentDebtId || link.paymentSpaceId) links[id] = link;
    }
    if (Object.keys(links).length > 0) meta.txLinks = links;
  }
  if (Array.isArray(source.debtLinked)) {
    meta.debtLinked = source.debtLinked.filter((id): id is string => typeof id === 'string');
  }
  return meta;
}

function reorderById<T>(items: T[], order: string[] | undefined, idOf: (item: T) => string): T[] {
  if (!order || order.length === 0) return items;
  const remaining = new Map(items.map((item) => [idOf(item), item]));
  const out: T[] = [];
  for (const id of order) {
    const item = remaining.get(id);
    if (item !== undefined) {
      out.push(item);
      remaining.delete(id);
    }
  }
  for (const item of items) {
    if (remaining.delete(idOf(item))) out.push(item);
  }
  return out;
}

function applyMeta(db: DB, meta: LiveLedgerMeta): void {
  if (meta.ledgerSources) db.ledgerSources = [...meta.ledgerSources];
  const order = meta.order;
  if (order) {
    if (order.accounts) db.accounts = reorderById(db.accounts, order.accounts, (a) => a.id);
    if (order.categories) db.categories = reorderById(db.categories, order.categories, (c) => c.id);
    if (order.budgets) db.budgets = reorderById(db.budgets, order.budgets, (b) => b.id);
    if (order.goals) db.goals = reorderById(db.goals, order.goals, (g) => g.id);
    if (order.debts) db.debts = reorderById(db.debts, order.debts, (d) => d.id);
    if (order.rateHistory) db.rateHistory = reorderById(db.rateHistory, order.rateHistory, rateKeyOf);
  }
  if (meta.txLinks) {
    db.txs = db.txs.map((tx) => {
      const link = meta.txLinks?.[tx.id];
      if (!link) return tx;
      const next = { ...tx };
      if (link.paymentDebtId) next.paymentDebtId = link.paymentDebtId;
      if (link.paymentSpaceId) next.paymentSpaceId = link.paymentSpaceId;
      return next;
    });
  }
  if (meta.debtLinked && meta.debtLinked.length > 0) {
    const linked = new Set(meta.debtLinked);
    db.debts = db.debts.map((debt) => (linked.has(debt.id) ? { ...debt, hasLinkedPayments: true } : debt));
  }
}

async function writeMetaRow(
  handle: SqliteHandle,
  spaceId: string,
  meta: LiveLedgerMeta,
  timestamp: number
): Promise<void> {
  const json = stableStringify(meta);
  const existing = await handle.getFirstAsync<{ space_id: string }>(
    'SELECT space_id FROM live_ledger_meta WHERE space_id = ?',
    [spaceId]
  );
  if (existing) {
    await handle.runAsync(
      'UPDATE live_ledger_meta SET meta_json = ?, updated_at_ms = ? WHERE space_id = ?',
      [json, timestamp, spaceId]
    );
    return;
  }
  await handle.runAsync(
    'INSERT INTO live_ledger_meta (space_id, meta_json, updated_at_ms) VALUES (?, ?, ?)',
    [spaceId, json, timestamp]
  );
}

/* ==================== تمثيل حتمي ومقارنة دلالية ==================== */

function canonicalJson(value: unknown): string {
  // JSON.stringify يزيل مفاتيح undefined (نفس ما يفعله التخزين الفعلي) ثم نرتّب المفاتيح
  return stableStringify(JSON.parse(JSON.stringify(value ?? null)));
}

function dateMs(value: unknown): number | string {
  if (typeof value !== 'string') return '';
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : value;
}

function txCanonical(tx: Tx): unknown {
  const copy: Record<string, unknown> = { ...tx };
  copy.date = dateMs(tx.date);
  if (tx.appliedRate) copy.appliedRate = { ...tx.appliedRate, at: dateMs(tx.appliedRate.at) };
  if (tx.receipt) copy.receipt = { ...tx.receipt, addedAt: dateMs(tx.receipt.addedAt) };
  return copy;
}

function debtCanonical(debt: Debt): unknown {
  const copy: Record<string, unknown> = { ...debt };
  copy.date = dateMs(debt.date);
  if (debt.dueDate !== undefined && debt.dueDate !== null) copy.dueDate = dateMs(debt.dueDate);
  return copy;
}

function rateCanonical(point: RatePoint): unknown {
  return { ...point, at: dateMs(point.at) };
}

function entityEqual<T>(canonical: (item: T) => unknown, left: T, right: T): boolean {
  return canonicalJson(canonical(left)) === canonicalJson(canonical(right));
}

const plainCanonical = (item: unknown): unknown => item;

/* ==================== عزل المعرّفات الفيزيائية لكل مساحة ==================== */

/**
 * مخطط 0040 يعرّف `id TEXT PRIMARY KEY` عالماً (لا (space_id, id))، بينما IDs
 * البيانات الافتراضية (مثل `cat-food` و`acc-cash`) مشتركة بين كل المساحات.
 * لذلك يخزّن الدفتر الصفّي صفاً بمعرّف فيزيائي `L:<spaceId>:<logicalId>`،
 * ويُجرَّد عند القراءة ويعاد إلباسه عند الكتابة. بذلك لا تصطدم مساحتان أبداً،
 * ولا يتغيّر أي معرّف يراه المستخدم أو النسخ الاحتياطي.
 */
function idPrefixOf(spaceId: string): string {
  return `L:${spaceId}:`;
}

function toPhysicalId(spaceId: string, logicalId: string): string {
  const prefix = idPrefixOf(spaceId);
  return logicalId.startsWith(prefix) ? logicalId : `${prefix}${logicalId}`;
}

function toLogicalId(spaceId: string, storedId: string): string {
  const prefix = idPrefixOf(spaceId);
  return storedId.startsWith(prefix) ? storedId.slice(prefix.length) : storedId;
}

function physicalizeTx(spaceId: string, tx: Tx): Tx {
  const out: Tx = {
    ...tx,
    id: toPhysicalId(spaceId, tx.id),
    accountId: toPhysicalId(spaceId, tx.accountId),
  };
  if (tx.toAccountId) out.toAccountId = toPhysicalId(spaceId, tx.toAccountId);
  if (tx.transferGroupId) out.transferGroupId = toPhysicalId(spaceId, tx.transferGroupId);
  if (tx.categoryId && !tx.categoryId.startsWith('transfer:')) {
    out.categoryId = toPhysicalId(spaceId, tx.categoryId);
  }
  if (tx.splits) {
    out.splits = tx.splits.map((split) => ({
      ...split,
      id: toPhysicalId(spaceId, split.id),
      categoryId: toPhysicalId(spaceId, split.categoryId),
    }));
  }
  // paymentDebtId/paymentSpaceId يبقيان منطقيين: محفوظان في meta لا في صف SQLite
  return out;
}

function physicalizeAccount(spaceId: string, account: Account): Account {
  return { ...account, id: toPhysicalId(spaceId, account.id) };
}

function physicalizeCategory(spaceId: string, category: Category): Category {
  return { ...category, id: toPhysicalId(spaceId, category.id) };
}

function physicalizeBudget(spaceId: string, budget: Budget): Budget {
  return {
    ...budget,
    id: toPhysicalId(spaceId, budget.id),
    categoryId: toPhysicalId(spaceId, budget.categoryId),
  };
}

function physicalizeDebt(spaceId: string, debt: Debt): Debt {
  return { ...debt, id: toPhysicalId(spaceId, debt.id) };
}

function physicalizeGoal(spaceId: string, goal: Goal): Goal {
  return { ...goal, id: toPhysicalId(spaceId, goal.id) };
}

function logicalizeDb(spaceId: string, db: DB): DB {
  const logical = (id: string): string => toLogicalId(spaceId, id);
  return {
    ...db,
    accounts: db.accounts.map((account) =>
      account.id.startsWith(idPrefixOf(spaceId)) ? { ...account, id: logical(account.id) } : account
    ),
    categories: db.categories.map((category) =>
      category.id.startsWith(idPrefixOf(spaceId)) ? { ...category, id: logical(category.id) } : category
    ),
    budgets: db.budgets.map((budget) => ({
      ...budget,
      id: logical(budget.id),
      categoryId: logical(budget.categoryId),
    })),
    debts: db.debts.map((debt) => ({ ...debt, id: logical(debt.id) })),
    goals: db.goals.map((goal) => ({ ...goal, id: logical(goal.id) })),
    txs: db.txs.map((tx) => {
      const next: Tx = {
        ...tx,
        id: logical(tx.id),
        accountId: logical(tx.accountId),
      };
      if (tx.toAccountId) next.toAccountId = logical(tx.toAccountId);
      if (tx.transferGroupId) next.transferGroupId = logical(tx.transferGroupId);
      if (tx.categoryId && !tx.categoryId.startsWith('transfer:')) {
        next.categoryId = logical(tx.categoryId);
      }
      if (tx.splits) {
        next.splits = tx.splits.map((split) => ({
          ...split,
          id: logical(split.id),
          categoryId: logical(split.categoryId),
        }));
      }
      return next;
    }),
  };
}

/* ==================== قراءة اللقطة الكاملة ==================== */

export interface LiveLedgerSnapshot {
  db: DB;
  revision: number;
  meta: LiveLedgerMeta;
}

const snapshots = new Map<string, LiveLedgerSnapshot>();

function resolverOf(opts: LiveLedgerOptions): SpaceKeysResolver {
  return opts.resolveKeys ?? ensureSpaceCryptoKeys;
}

async function readSnapshotWithHandle(
  handle: SqliteHandle,
  resolveKeys: SpaceKeysResolver,
  clock: () => number,
  spaceId: string,
  verifyForRollback = false
): Promise<LiveLedgerSnapshot | null> {
  const stateRow = await handle.getFirstAsync<{ revision: number }>(
    'SELECT revision FROM live_ledger_state WHERE space_id = ?',
    [spaceId]
  );
  if (!stateRow) return null;

  const keys = await resolveKeys(spaceId);
  const repositories = createRepositories(handle, {
    resolveKeys: async () => keys,
    now: clock,
  });

  const accounts = await repositories.accounts.list(spaceId, { includeArchived: true });
  const categories = await repositories.budgetGoals.listCategories(spaceId);
  const budgets = await repositories.budgetGoals.listBudgets(spaceId);
  const goals = await repositories.budgetGoals.listGoals(spaceId);
  const debts = await repositories.debts.list(spaceId);

  const txs: Tx[] = [];
  let cursor: { occurredAtMs: number; id: string } | null = null;
  let pages = 0;
  for (;;) {
    const page = await repositories.tx.list({ spaceId, limit: 500, cursor });
    txs.push(...page.items);
    if (!page.nextCursor) break;
    const decoded = decodeTxCursor(page.nextCursor);
    if (!decoded) throw Error('live-ledger-invalid-cursor');
    if (decoded.occurredAtMs === cursor?.occurredAtMs && decoded.id === cursor?.id) {
      throw Error('live-ledger-cursor-loop');
    }
    cursor = decoded;
    pages += 1;
    if (pages > 1_000_000) throw Error('live-ledger-cursor-loop');
  }

  const rateHistory = await repositories.rates.getRateHistory(spaceId);
  const settings = await repositories.rates.getSettings(spaceId);
  const recurring = await loadRecurringRules(handle, keys, spaceId);

  const metaRow = await handle.getFirstAsync<{ meta_json: string }>(
    'SELECT meta_json FROM live_ledger_meta WHERE space_id = ?',
    [spaceId]
  );
  if (!metaRow) throw Error('live-ledger-meta-missing');
  const meta = parseMeta(String(metaRow.meta_json));

  const rawDb: DB = {
    version: 2,
    accounts,
    txs,
    debts,
    goals,
    categories,
    budgets,
    recurring,
    rateHistory,
    settings,
  };
  const db = logicalizeDb(spaceId, rawDb);
  applyMeta(db, meta);
  if (verifyForRollback) {
    // Normal reads can tolerate missing order entries and repository defaults; rollback cannot.
    if (!Number.isSafeInteger(stateRow.revision) || stateRow.revision < 0 ||
        canonicalJson(JSON.parse(metaRow.meta_json)) !== canonicalJson(buildLiveMeta(db))) {
      throw Error('rollback-snapshot-incomplete');
    }
    const settingsRow = await handle.getFirstAsync<{ space_id: string }>(
      'SELECT space_id FROM app_settings WHERE space_id = ? LIMIT 1', [spaceId]
    );
    const txRows = await handle.getAllAsync<{ id: string }>(
      'SELECT id FROM transactions WHERE space_id = ?', [spaceId]
    );
    const splitRows = await handle.getAllAsync<{ id: string }>(
      'SELECT id FROM transaction_splits WHERE space_id = ?', [spaceId]
    );
    const matchesRows = (rows: { id: string }[], items: { id: string }[]): boolean => {
      const ids = new Set(items.map(({ id }) => id));
      return ids.size === items.length && rows.length === items.length &&
        rows.every(({ id }) => ids.delete(toLogicalId(spaceId, id)));
    };
    if (settingsRow?.space_id !== spaceId || !matchesRows(txRows, db.txs) ||
        !matchesRows(splitRows, db.txs.flatMap(tx => tx.splits ?? []))) {
      throw Error('rollback-snapshot-incomplete');
    }
  }
  const revision = Number(stateRow.revision) || 0;
  return { db, revision, meta };
}

/**
 * يقرأ الدفتر الحي من SQLite (أو null إن لم تُرحَّل المساحة بعد).
 * يملأ لقطة الذاكرة التي يعتمد عليها فرق الكتابة التالي.
 */
export async function readLiveLedger(
  spaceId: string,
  options: LiveLedgerOptions = {}
): Promise<DB | null> {
  const id = ledgerStorageId(spaceId);
  const handle = await resolveHandle(options.handle);
  await ensureLiveTables(handle);
  const snapshot = await readSnapshotWithHandle(
    handle,
    resolverOf(options),
    options.now ?? Date.now,
    id
  );
  if (!snapshot) return null;
  snapshots.set(id, snapshot);
  return snapshot.db;
}

/** يقرأ اللقطة كاملةً (مع رقم المراجعة) — للتشخيص والاختبارات */
export async function readLiveLedgerSnapshot(
  spaceId: string,
  options: LiveLedgerOptions = {}
): Promise<LiveLedgerSnapshot | null> {
  const id = ledgerStorageId(spaceId);
  const handle = await resolveHandle(options.handle);
  await ensureLiveTables(handle);
  const snapshot = await readSnapshotWithHandle(
    handle,
    resolverOf(options),
    options.now ?? Date.now,
    id
  );
  if (snapshot) snapshots.set(id, snapshot);
  return snapshot;
}

/* ==================== الفرق والكتابة الصفّية ==================== */

export interface LiveChangeCounts {
  txInserted: number;
  txUpdated: number;
  txDeleted: number;
  accountUpserts: number;
  accountDeletes: number;
  categoryUpserts: number;
  categoryDeletes: number;
  budgetUpserts: number;
  budgetDeletes: number;
  debtUpserts: number;
  debtDeletes: number;
  goalUpserts: number;
  goalDeletes: number;
  rateUpserts: number;
  rateDeletes: number;
  settingsChanged: boolean;
  recurringChanged: boolean;
  metaChanged: boolean;
}

interface LiveDiff {
  any: boolean;
  counts: LiveChangeCounts;
  txInserts: Tx[];
  txUpdates: Tx[];
  txDeletes: string[];
  accountInserts: Account[];
  accountUpdates: Account[];
  accountDeleteIds: string[];
  categoryInserts: Category[];
  categoryUpdates: Category[];
  categoryDeleteIds: string[];
  budgetInserts: Budget[];
  budgetUpdates: Budget[];
  budgetDeleteIds: string[];
  debtInserts: Debt[];
  debtUpdates: Debt[];
  debtDeleteIds: string[];
  goalInserts: Goal[];
  goalUpdates: Goal[];
  goalDeleteIds: string[];
  rateInserts: RatePoint[];
  rateUpdates: RatePoint[];
  rateDeleteKeys: string[];
  nextMeta: LiveLedgerMeta;
}

function diffByKey<T>(
  before: T[],
  after: T[],
  idOf: (item: T) => string,
  canonical: (item: T) => unknown
): { inserts: T[]; updates: T[]; deletes: string[] } {
  const old = new Map(before.map((item) => [idOf(item), item]));
  const next = new Map(after.map((item) => [idOf(item), item]));
  const inserts: T[] = [];
  const updates: T[] = [];
  const deletes: string[] = [];
  for (const [id, item] of next) {
    const previous = old.get(id);
    if (!previous) inserts.push(item);
    // الحالة غير المتغيرة تُشارك المرجع نفسه بعد لصق src (store) — لا نُسلسل
    // ولا نشفّر شيئاً لها. هذا ما يُبقي الفرق O(التغيير) لا O(حجم الدفتر).
    else if (previous !== item && !entityEqual(canonical, previous, item)) updates.push(item);
  }
  for (const id of old.keys()) if (!next.has(id)) deletes.push(id);
  return { inserts, updates, deletes };
}

/** يحسب فرقاً دلالياً دقيقاً بين لقطة محفوظة والحالة القادمة (بلا أي كتابة) */
export function computeLiveDiff(before: DB, after: DB, beforeMeta?: LiveLedgerMeta): LiveDiff {
  const tx = diffByKey(before.txs, after.txs, (row) => row.id, txCanonical);
  const accounts = diffByKey(before.accounts, after.accounts, (row) => row.id, plainCanonical);
  const categories = diffByKey(before.categories, after.categories, (row) => row.id, plainCanonical);
  const budgets = diffByKey(before.budgets, after.budgets, (row) => row.id, plainCanonical);
  const debts = diffByKey(before.debts, after.debts, (row) => row.id, debtCanonical);
  const goals = diffByKey(before.goals, after.goals, (row) => row.id, plainCanonical);
  const rates = diffByKey(before.rateHistory, after.rateHistory, rateKeyOf, rateCanonical);

  const settingsChanged = canonicalJson(before.settings) !== canonicalJson(after.settings);
  const recurringChanged = canonicalJson(before.recurring) !== canonicalJson(after.recurring);
  const nextMeta = buildLiveMeta(after);
  const metaChanged = canonicalJson(beforeMeta ?? buildLiveMeta(before)) !== canonicalJson(nextMeta);

  const counts: LiveChangeCounts = {
    txInserted: tx.inserts.length,
    txUpdated: tx.updates.length,
    txDeleted: tx.deletes.length,
    accountUpserts: accounts.inserts.length + accounts.updates.length,
    accountDeletes: accounts.deletes.length,
    categoryUpserts: categories.inserts.length + categories.updates.length,
    categoryDeletes: categories.deletes.length,
    budgetUpserts: budgets.inserts.length + budgets.updates.length,
    budgetDeletes: budgets.deletes.length,
    debtUpserts: debts.inserts.length + debts.updates.length,
    debtDeletes: debts.deletes.length,
    goalUpserts: goals.inserts.length + goals.updates.length,
    goalDeletes: goals.deletes.length,
    rateUpserts: rates.inserts.length + rates.updates.length,
    rateDeletes: rates.deletes.length,
    settingsChanged,
    recurringChanged,
    metaChanged,
  };
  const any =
    tx.inserts.length + tx.updates.length + tx.deletes.length +
      accounts.inserts.length + accounts.updates.length + accounts.deletes.length +
      categories.inserts.length + categories.updates.length + categories.deletes.length +
      budgets.inserts.length + budgets.updates.length + budgets.deletes.length +
      debts.inserts.length + debts.updates.length + debts.deletes.length +
      goals.inserts.length + goals.updates.length + goals.deletes.length +
      rates.inserts.length + rates.updates.length + rates.deletes.length >
      0 ||
    settingsChanged ||
    recurringChanged ||
    metaChanged;

  return {
    any,
    counts,
    txInserts: tx.inserts,
    txUpdates: tx.updates,
    txDeletes: tx.deletes,
    accountInserts: accounts.inserts,
    accountUpdates: accounts.updates,
    accountDeleteIds: accounts.deletes,
    categoryInserts: categories.inserts,
    categoryUpdates: categories.updates,
    categoryDeleteIds: categories.deletes,
    budgetInserts: budgets.inserts,
    budgetUpdates: budgets.updates,
    budgetDeleteIds: budgets.deletes,
    debtInserts: debts.inserts,
    debtUpdates: debts.updates,
    debtDeleteIds: debts.deletes,
    goalInserts: goals.inserts,
    goalUpdates: goals.updates,
    goalDeleteIds: goals.deletes,
    rateInserts: rates.inserts,
    rateUpdates: rates.updates,
    rateDeleteKeys: rates.deletes,
    nextMeta,
  };
}

/**
 * تحقق بنيوي من المراجع قبل أي كتابة (قواعد FK في SQLite الحقيقي):
 * الحساب/التصنيف/التحويل يجب أن يشير إلى صف موجود في الحالة القادمة.
 */
export function validateLedgerReferences(db: DB): string | null {
  const accounts = new Set(db.accounts.map((account) => account.id));
  const categories = new Set(db.categories.map((category) => category.id));
  const txIds = new Set<string>();
  for (const tx of db.txs) {
    if (txIds.has(tx.id)) return `duplicate-tx:${tx.id}`;
    txIds.add(tx.id);
    if (!accounts.has(tx.accountId)) return `dangling-account:${tx.accountId}:${tx.id}`;
    if (tx.kind === 'transfer' && tx.toAccountId && !accounts.has(tx.toAccountId)) {
      return `dangling-to-account:${tx.toAccountId}:${tx.id}`;
    }
    if (tx.kind === 'transfer' && (!tx.toAccountId || tx.toAmount === undefined || tx.toAmount === null)) {
      return `incomplete-transfer:${tx.id}`;
    }
    const categoryId = tx.linkedTransferRole ? undefined : tx.categoryId;
    if (categoryId && !categoryId.startsWith('transfer:') && !categories.has(categoryId)) {
      return `dangling-category:${categoryId}:${tx.id}`;
    }
    for (const split of tx.splits ?? []) {
      if (!categories.has(split.categoryId)) return `dangling-split-category:${split.categoryId}:${tx.id}`;
    }
  }
  for (const budget of db.budgets) {
    if (!categories.has(budget.categoryId)) return `dangling-budget-category:${budget.categoryId}:${budget.id}`;
  }
  return null;
}

function emptyChangeCounts(): LiveChangeCounts {
  return {
    txInserted: 0,
    txUpdated: 0,
    txDeleted: 0,
    accountUpserts: 0,
    accountDeletes: 0,
    categoryUpserts: 0,
    categoryDeletes: 0,
    budgetUpserts: 0,
    budgetDeletes: 0,
    debtUpserts: 0,
    debtDeletes: 0,
    goalUpserts: 0,
    goalDeletes: 0,
    rateUpserts: 0,
    rateDeletes: 0,
    settingsChanged: false,
    recurringChanged: false,
    metaChanged: false,
  };
}

async function applyDiffInTransaction(
  txn: SqliteHandle,
  spaceId: string,
  snapshot: LiveLedgerSnapshot,
  nextDb: DB,
  keys: SpaceCryptoKeys,
  clock: () => number
): Promise<{ revision: number; diff: LiveDiff }> {
  const stateRow = await txn.getFirstAsync<{ revision: number }>(
    'SELECT revision FROM live_ledger_state WHERE space_id = ?',
    [spaceId]
  );
  if (!stateRow) throw new LiveLedgerNotInitializedError(spaceId);
  const stored = Number(stateRow.revision) || 0;
  if (stored !== snapshot.revision) {
    throw new LiveLedgerConflictError(spaceId, snapshot.revision, stored);
  }

  const diff = computeLiveDiff(snapshot.db, nextDb, snapshot.meta);
  if (!diff.any) return { revision: snapshot.revision, diff };

  const referenceError = validateLedgerReferences(nextDb);
  if (referenceError) throw Error(`live-ledger-invalid:${referenceError}`);

  const repositories = createRepositories(txn, {
    resolveKeys: async () => keys,
    now: clock,
  });
  const writer = createLiveTransactionWriter(txn, {
    resolveKeys: async () => keys,
    now: clock,
  });

  // (١) الحذف أولاً وبترتيب يحترم المفاتيح الأجنبية: الحركات ثم ما يشير إلى التصنيفات/الحسابات
  for (const id of diff.txDeletes) await writer.deleteExact(spaceId, toPhysicalId(spaceId, id));
  for (const id of diff.budgetDeleteIds) {
    await repositories.budgetGoals.removeBudget(spaceId, toPhysicalId(spaceId, id));
  }
  for (const id of diff.goalDeleteIds) {
    await repositories.budgetGoals.removeGoal(spaceId, toPhysicalId(spaceId, id));
  }
  for (const id of diff.debtDeleteIds) {
    await repositories.debts.remove(spaceId, toPhysicalId(spaceId, id));
  }
  for (const id of diff.rateDeleteKeys) {
    const [day, currency, market] = id.split('|');
    const rowId = `rh-${spaceId}-${currency}-${market}-${day}`;
    await txn.runAsync('DELETE FROM rate_history WHERE space_id = ? AND id = ?', [spaceId, rowId]);
  }
  for (const id of diff.categoryDeleteIds) {
    await repositories.budgetGoals.removeCategory(spaceId, toPhysicalId(spaceId, id));
  }
  for (const id of diff.accountDeleteIds) {
    await repositories.accounts.removeWithCascade(spaceId, toPhysicalId(spaceId, id));
  }

  // (٢) الإدراج/التحديث بترتيب التبعيات: الحسابات والتصنيفات قبل الحركات
  for (const account of diff.accountInserts) {
    await repositories.accounts.insert(spaceId, physicalizeAccount(spaceId, account));
  }
  for (const account of diff.accountUpdates) {
    const physical = physicalizeAccount(spaceId, account);
    await repositories.accounts.update(spaceId, physical.id, physical);
  }
  for (const category of diff.categoryInserts) {
    await repositories.budgetGoals.upsertCategory(spaceId, physicalizeCategory(spaceId, category));
  }
  for (const category of diff.categoryUpdates) {
    await repositories.budgetGoals.upsertCategory(spaceId, physicalizeCategory(spaceId, category));
  }
  for (const budget of diff.budgetInserts) {
    await repositories.budgetGoals.upsertBudget(spaceId, physicalizeBudget(spaceId, budget));
  }
  for (const budget of diff.budgetUpdates) {
    await repositories.budgetGoals.upsertBudget(spaceId, physicalizeBudget(spaceId, budget));
  }
  for (const debt of diff.debtInserts) {
    await repositories.debts.insert(spaceId, physicalizeDebt(spaceId, debt));
  }
  for (const debt of diff.debtUpdates) {
    const physical = physicalizeDebt(spaceId, debt);
    await repositories.debts.update(spaceId, physical.id, physical);
  }
  for (const goal of diff.goalInserts) {
    await repositories.budgetGoals.insertGoal(spaceId, physicalizeGoal(spaceId, goal));
  }
  for (const goal of diff.goalUpdates) {
    const physical = physicalizeGoal(spaceId, goal);
    await repositories.budgetGoals.updateGoal(spaceId, physical.id, physical);
  }
  for (const point of diff.rateInserts) await repositories.rates.upsertDailyRatePoint(spaceId, point);
  for (const point of diff.rateUpdates) await repositories.rates.upsertDailyRatePoint(spaceId, point);

  for (const tx of diff.txInserts) await writer.upsertExact(spaceId, physicalizeTx(spaceId, tx));
  for (const tx of diff.txUpdates) await writer.upsertExact(spaceId, physicalizeTx(spaceId, tx));

  if (diff.counts.settingsChanged) {
    await replaceSpaceSettings(txn, keys, spaceId, nextDb.settings);
  }
  if (diff.counts.recurringChanged) {
    await saveRecurringRules(txn, keys, spaceId, nextDb.recurring);
  }
  if (diff.counts.metaChanged) {
    await writeMetaRow(txn, spaceId, diff.nextMeta, clock());
  }

  const revision = snapshot.revision + 1;
  await txn.runAsync(
    'UPDATE live_ledger_state SET revision = ?, updated_at_ms = ? WHERE space_id = ?',
    [revision, clock(), spaceId]
  );
  return { revision, diff };
}

const writeQueues = new Map<string, Promise<unknown>>();

function enqueueMultiWrite<T>(spaceIds: string[], task: () => Promise<T>): Promise<T> {
  // ترتيب أبجدي ثابت + حجز متزامن لجميع المفاتيح لمنع السباق والجمود.
  const unique = [...new Set(spaceIds)].sort();
  if (unique.length === 0) return task();
  const previous = Promise.all(unique.map((id) => writeQueues.get(id) ?? Promise.resolve()));
  const run = previous.then(task, task);
  const tail = run.then(
    () => undefined,
    () => undefined
  );
  for (const id of unique) writeQueues.set(id, tail);
  void tail.then(() => {
    for (const id of unique) {
      if (writeQueues.get(id) === tail) writeQueues.delete(id);
    }
  });
  return run;
}

function enqueueWrite<T>(spaceId: string, task: () => Promise<T>): Promise<T> {
  return enqueueMultiWrite([spaceId], task);
}

export interface LiveCommitResult {
  revision: number;
  changed: LiveChangeCounts;
}

export interface LiveCommitOptions extends LiveLedgerOptions {
  /** إن مُرِّر: يجب أن تطابق اللقطة هذه المراجعة وإلا يُرفض (منع الكتابة المتأخرة) */
  expectedRevision?: number;
}

interface MixedLedgerOutbox {
  id: string;
  writes: ReadonlyMap<string, string>;
}

export async function readMixedLedgerOutbox(id: string): Promise<ReadonlyMap<string, string> | null> {
  const handle = await resolveHandle();
  await ensureLiveTables(handle);
  const rows = await handle.getAllAsync<{ intent_id: string; id: string; ciphertext: string }>(
    'SELECT intent_id, id, ciphertext FROM live_ledger_outbox'
  );
  if (rows.length === 0) return null;
  const writes = new Map<string, string>();
  for (const { intent_id, id: record_key, ciphertext } of rows) {
    if (intent_id !== id || !/^mahfazati\..+\.(?:db\.v2|recovery\.v1)$/.test(record_key) || !ciphertext) {
      throw Error('mixed-ledger-outbox-invalid');
    }
    writes.set(record_key, ciphertext);
  }
  for (const key of writes.keys()) {
    const peer = key.endsWith('.db.v2') ? key.replace(/\.db\.v2$/, '.recovery.v1') : key.replace(/\.recovery\.v1$/, '.db.v2');
    if (!writes.has(peer)) throw Error('mixed-ledger-outbox-incomplete');
  }
  return writes;
}

export async function clearMixedLedgerOutbox(id: string): Promise<void> {
  const handle = await resolveHandle();
  await withTransaction(handle, txn => deleteMixedLedgerOutbox(txn, id));
}

async function deleteMixedLedgerOutbox(txn: SqliteHandle, id: string): Promise<void> {
  await txn.runAsync('DELETE FROM live_ledger_outbox WHERE intent_id = ?', [id]);
  if ((await txn.getAllAsync('SELECT intent_id FROM live_ledger_outbox')).length) {
    throw Error('mixed-ledger-outbox-cleanup-unverified');
  }
}

/**
 * يكتب فرق الحالة القادمة صفّاً بصفّ داخل معاملة واحدة.
 * لا تُحدَّث اللقطة ولا يُعاد النجاح إلا بعد التزام المعاملة فعلياً.
 */
export async function commitLiveLedger(
  spaceId: string,
  nextDb: DB,
  options: LiveCommitOptions = {}
): Promise<LiveCommitResult> {
  const id = ledgerStorageId(spaceId);
  const handle = await resolveHandle(options.handle);
  await ensureLiveTables(handle);
  const resolveKeys = resolverOf(options);
  const clock = options.now ?? Date.now;

  return enqueueWrite(id, async () => {
    let snapshot = snapshots.get(id);
    if (!snapshot) {
      snapshot = (await readSnapshotWithHandle(handle, resolveKeys, clock, id)) ?? undefined;
      if (!snapshot) throw new LiveLedgerNotInitializedError(id);
      snapshots.set(id, snapshot);
    }
    if (options.expectedRevision !== undefined && snapshot.revision !== options.expectedRevision) {
      throw new LiveLedgerConflictError(id, options.expectedRevision, snapshot.revision);
    }
    // حارس سلامة الدفعات: نفس فحص مسار AsyncStorage قبل أي كتابة.
    assertStandaloneWrite(snapshot.db, nextDb);
    const preview = computeLiveDiff(snapshot.db, nextDb, snapshot.meta);
    if (!preview.any) {
      const stateRow = await handle.getFirstAsync<{ revision: number }>(
        'SELECT revision FROM live_ledger_state WHERE space_id = ?',
        [id]
      );
      const stored = stateRow ? Number(stateRow.revision) || 0 : 0;
      if (stored !== snapshot.revision) {
        throw new LiveLedgerConflictError(id, snapshot.revision, stored);
      }
      return { revision: snapshot.revision, changed: emptyChangeCounts() };
    }
    const keys = await resolveKeys(id);
    let revision = snapshot.revision;
    await withTransaction(handle, async (txn) => {
      const result = await applyDiffInTransaction(txn, id, snapshot!, nextDb, keys, clock);
      revision = result.revision;
    });
    // الالتزام تمّ الآن (بعد عودة withTransaction) — عندها فقط نُحدّث اللقطة.
    snapshots.set(id, { db: nextDb, revision, meta: buildLiveMeta(nextDb) });
    return { revision, changed: preview.counts };
  });
}

/**
 * التزام عدة مساحات في معاملة واحدة (لدفعات الدين العابرة للمساحات على SQLite).
 * كل مساحة تحمل لقطتها ومراجعتها المستقلة، لكن COMMIT واحد للجميع.
 */
export async function commitLiveLedgers(
  entries: Map<string, DB>,
  options: LiveLedgerOptions & { mixedIntent?: MixedLedgerOutbox } = {}
): Promise<Map<string, LiveCommitResult>> {
  const handle = await resolveHandle(options.handle);
  await ensureLiveTables(handle);
  const resolveKeys = resolverOf(options);
  const clock = options.now ?? Date.now;
  const ids = [...entries.keys()].map(ledgerStorageId);

  return enqueueMultiWrite(ids, async () => {
    const prepared: Array<{ id: string; db: DB; snapshot: LiveLedgerSnapshot; keys: SpaceCryptoKeys }> = [];
    for (const [rawId, db] of entries) {
      const id = ledgerStorageId(rawId);
      let snapshot = snapshots.get(id);
      if (!snapshot) {
        snapshot = (await readSnapshotWithHandle(handle, resolveKeys, clock, id)) ?? undefined;
        if (!snapshot) throw new LiveLedgerNotInitializedError(id);
      }
      // مسار دفعات الدين العابرة للمساحات يُنشئ حركة دفع جديدة مشروعة؛
      // نسمح بالصفوف المستوردة الجديدة مع بقاء منع تعديل/حذف دفعة قائمة.
      assertStandaloneWrite(snapshot.db, db, true);
      const keys = await resolveKeys(id);
      prepared.push({ id, db, snapshot, keys });
    }
    const results = new Map<string, LiveCommitResult>();
    try {
      await withTransaction(handle, async (txn) => {
        if (options.mixedIntent) {
          if ((await txn.getAllAsync('SELECT intent_id FROM live_ledger_outbox')).length) {
            throw Error('mixed-ledger-outbox-busy');
          }
          const { id, writes } = options.mixedIntent;
          if (!writes.size || !prepared.length) throw Error('mixed-ledger-outbox-empty');
          for (const [key, ciphertext] of writes) {
            await txn.runAsync('INSERT INTO live_ledger_outbox (id, intent_id, ciphertext) VALUES (?, ?, ?)',
              [key, id, ciphertext]);
          }
        }
        for (const entry of prepared) {
          const { revision, diff } = await applyDiffInTransaction(
            txn, entry.id, entry.snapshot, entry.db, entry.keys, clock
          );
          results.set(entry.id, { revision, changed: diffToCounts(diff) });
        }
      });
    } catch (error) {
      // A native error can leave the commit outcome unknown to JS. Reload before diffing again.
      for (const id of ids) snapshots.delete(id);
      throw error;
    }
    for (const entry of prepared) {
      const result = results.get(entry.id);
      if (result) snapshots.set(entry.id, { db: entry.db, revision: result.revision, meta: buildLiveMeta(entry.db) });
    }
    return results;
  });
}

/**
 * Restore explicit snapshots in one SQLite transaction, keeping revisions monotonic.
 * A mixed batch can compensate after verified AsyncStorage undo. The outbox stays
 * recoverable until it is deleted atomically with the SQLite compensation.
 */
export async function restoreLiveLedgersSnapshot(
  previous: Map<string, DB>,
  options: LiveLedgerOptions & { discardMixedIntent?: string } = {}
): Promise<void> {
  if (previous.size === 0) return;
  const handle = await resolveHandle(options.handle);
  await ensureLiveTables(handle);
  const resolveKeys = resolverOf(options);
  const clock = options.now ?? Date.now;
  const ids = [...previous.keys()].map(ledgerStorageId);

  return enqueueMultiWrite(ids, async () => {
    const prepared: Array<{ id: string; db: DB; snapshot: LiveLedgerSnapshot; keys: SpaceCryptoKeys }> = [];
    for (const [rawId, prevDb] of previous) {
      const id = ledgerStorageId(rawId);
      const snapshot = await readSnapshotWithHandle(handle, resolveKeys, clock, id);
      if (!snapshot) throw new LiveLedgerNotInitializedError(id);
      const keys = await resolveKeys(id);
      prepared.push({ id, db: prevDb, snapshot, keys });
    }
    const revisions = new Map<string, number>();
    try {
      await withTransaction(handle, async (txn) => {
        for (const entry of prepared) {
          const { revision } = await applyDiffInTransaction(
            txn, entry.id, entry.snapshot, entry.db, entry.keys, clock
          );
          revisions.set(entry.id, revision);
        }
        if (options.discardMixedIntent) await deleteMixedLedgerOutbox(txn, options.discardMixedIntent);
      });
    } catch (error) {
      for (const id of ids) snapshots.delete(id);
      throw error;
    }
    for (const entry of prepared) {
      const revision = revisions.get(entry.id);
      if (revision !== undefined) {
        snapshots.set(entry.id, { db: entry.db, revision, meta: buildLiveMeta(entry.db) });
      }
    }
  });
}

function diffToCounts(diff: LiveDiff): LiveChangeCounts {
  return diff.counts;
}

/* ==================== المطابقة المالية الكاملة ==================== */

export interface LedgerEntityDiff {
  missing: string[];
  extra: string[];
  changed: string[];
}

export interface LiveVerifyReport {
  ok: boolean;
  reason?: string;
  sourceHash: string;
  counts: Record<string, { source: number; target: number }>;
  ids: {
    transactions: LedgerEntityDiff;
    accounts: LedgerEntityDiff;
    categories: LedgerEntityDiff;
    budgets: LedgerEntityDiff;
    debts: LedgerEntityDiff;
    goals: LedgerEntityDiff;
    rateHistory: LedgerEntityDiff;
  };
  balances: Record<string, { source: string; target: string }>;
  currencySums: Record<string, { source: string; target: string }>;
  sqliteBalances: Record<string, { source: string; target: string }>;
  sqliteCurrencySums: Record<string, { source: string; target: string }>;
  splits: { source: number; target: number; mismatched: string[] };
  links: { source: number; target: number; mismatched: string[] };
  settings: boolean;
  recurring: boolean;
  ledgerSources: boolean;
  order: boolean;
  differences: string[];
}

function emptyEntityDiff(): LedgerEntityDiff {
  return { missing: [], extra: [], changed: [] };
}

function entityDiffCount(diff: LedgerEntityDiff): number {
  return diff.missing.length + diff.extra.length + diff.changed.length;
}

function linkFingerprint(tx: Tx): string | null {
  if (!tx.transferGroupId && tx.linkedTransferRole === undefined && tx.affectsBalance !== false && !tx.paymentDebtId && !tx.paymentSpaceId) {
    return null;
  }
  return [
    tx.id,
    tx.transferGroupId ?? '',
    tx.linkedTransferRole ?? '',
    tx.affectsBalance === false ? '0' : '1',
    tx.paymentDebtId ?? '',
    tx.paymentSpaceId ?? '',
  ].join('|');
}

/** مقارنة دلالية كاملة بين نموذج مصدر ونموذج هدف — بلا IO */
export function compareLedgers(source: DB, target: DB, sourceHash = ''): LiveVerifyReport {
  const differences: string[] = [];
  const push = (message: string): void => {
    if (differences.length < MAX_REPORT_DIFFERENCES) differences.push(message);
  };

  const txDiff = diffByKey(source.txs, target.txs, (row) => row.id, txCanonical);
  const accountsDiff = diffByKey(source.accounts, target.accounts, (row) => row.id, plainCanonical);
  const categoriesDiff = diffByKey(source.categories, target.categories, (row) => row.id, plainCanonical);
  const budgetsDiff = diffByKey(source.budgets, target.budgets, (row) => row.id, plainCanonical);
  const debtsDiff = diffByKey(source.debts, target.debts, (row) => row.id, debtCanonical);
  const goalsDiff = diffByKey(source.goals, target.goals, (row) => row.id, plainCanonical);
  const ratesDiff = diffByKey(source.rateHistory, target.rateHistory, rateKeyOf, rateCanonical);

  const toEntityDiff = <T,>(diff: { inserts: T[]; updates: T[]; deletes: string[] }, idOf: (item: T) => string): LedgerEntityDiff => ({
    missing: diff.deletes.slice(),
    extra: diff.inserts.map(idOf),
    changed: diff.updates.map(idOf),
  });

  const ids = {
    transactions: toEntityDiff(txDiff, (row) => row.id),
    accounts: toEntityDiff(accountsDiff, (row) => row.id),
    categories: toEntityDiff(categoriesDiff, (row) => row.id),
    budgets: toEntityDiff(budgetsDiff, (row) => row.id),
    debts: toEntityDiff(debtsDiff, (row) => row.id),
    goals: toEntityDiff(goalsDiff, (row) => row.id),
    rateHistory: toEntityDiff(ratesDiff, rateKeyOf),
  };

  for (const [name, diff] of Object.entries(ids)) {
    for (const id of diff.missing) push(`${name}:missing:${id}`);
    for (const id of diff.extra) push(`${name}:extra:${id}`);
    for (const id of diff.changed) push(`${name}:changed:${id}`);
  }

  const sourceSplits = source.txs.reduce((sum, tx) => sum + (tx.splits?.length ?? 0), 0);
  const targetSplits = target.txs.reduce((sum, tx) => sum + (tx.splits?.length ?? 0), 0);
  const splitMismatch: string[] = [];
  const targetById = new Map(target.txs.map((tx) => [tx.id, tx]));
  for (const tx of source.txs) {
    const other = targetById.get(tx.id);
    if (!other) {
      if ((tx.splits?.length ?? 0) > 0) splitMismatch.push(tx.id);
      continue;
    }
    if (canonicalJson(tx.splits ?? []) !== canonicalJson(other.splits ?? [])) splitMismatch.push(tx.id);
  }
  for (const id of splitMismatch) push(`splits:mismatch:${id}`);

  const sourceLinks = new Set<string>();
  for (const tx of source.txs) {
    const fp = linkFingerprint(tx);
    if (fp) sourceLinks.add(fp);
  }
  const targetLinks = new Set<string>();
  for (const tx of target.txs) {
    const fp = linkFingerprint(tx);
    if (fp) targetLinks.add(fp);
  }
  const sourceLinkedDebts = source.debts.filter((debt) => debt.hasLinkedPayments === true).map((debt) => debt.id);
  const targetLinkedDebts = target.debts.filter((debt) => debt.hasLinkedPayments === true).map((debt) => debt.id);
  for (const id of sourceLinkedDebts) sourceLinks.add(`debt:${id}`);
  for (const id of targetLinkedDebts) targetLinks.add(`debt:${id}`);
  const linkMismatch: string[] = [];
  for (const value of sourceLinks) if (!targetLinks.has(value)) linkMismatch.push(value);
  for (const value of targetLinks) if (!sourceLinks.has(value)) linkMismatch.push(value);
  for (const value of linkMismatch) push(`links:mismatch:${value}`);

  const sourceBalances = recomputeBalancesFromJsonBigInt(source);
  const targetBalances = recomputeBalancesFromJsonBigInt(target);
  const balances: Record<string, { source: string; target: string }> = {};
  const balanceIds = new Set([...sourceBalances.keys(), ...targetBalances.keys()]);
  for (const id of balanceIds) {
    const s = sourceBalances.get(id);
    const t = targetBalances.get(id);
    balances[id] = { source: s === undefined ? 'missing' : s.toString(), target: t === undefined ? 'missing' : t.toString() };
    if (s !== t) push(`balance:${id}:${balances[id].source}:${balances[id].target}`);
  }

  const sourceSums = recomputeCurrencySumsFromJsonBigInt(source);
  const targetSums = recomputeCurrencySumsFromJsonBigInt(target);
  const currencySums: Record<string, { source: string; target: string }> = {};
  const sumKeys = new Set([...sourceSums.keys(), ...targetSums.keys()]);
  for (const key of sumKeys) {
    const s = sourceSums.get(key) ?? BigInt(0);
    const t = targetSums.get(key) ?? BigInt(0);
    currencySums[key] = { source: s.toString(), target: t.toString() };
    if (s !== t) push(`currency-sum:${key}:${s.toString()}:${t.toString()}`);
  }

  const settings = canonicalJson(source.settings) === canonicalJson(target.settings);
  if (!settings) push('settings:changed');
  const recurring = canonicalJson(source.recurring) === canonicalJson(target.recurring);
  if (!recurring) push('recurring:changed');
  const ledgerSources =
    canonicalJson(source.ledgerSources ?? []) === canonicalJson(target.ledgerSources ?? []);
  if (!ledgerSources) push('ledgerSources:changed');
  const order =
    canonicalJson(source.accounts.map((a) => a.id)) === canonicalJson(target.accounts.map((a) => a.id)) &&
    canonicalJson(source.categories.map((c) => c.id)) === canonicalJson(target.categories.map((c) => c.id)) &&
    canonicalJson(source.budgets.map((b) => b.id)) === canonicalJson(target.budgets.map((b) => b.id)) &&
    canonicalJson(source.goals.map((g) => g.id)) === canonicalJson(target.goals.map((g) => g.id)) &&
    canonicalJson(source.debts.map((d) => d.id)) === canonicalJson(target.debts.map((d) => d.id)) &&
    canonicalJson(source.rateHistory.map(rateKeyOf)) === canonicalJson(target.rateHistory.map(rateKeyOf));
  if (!order) push('order:changed');

  const counts: Record<string, { source: number; target: number }> = {
    transactions: { source: source.txs.length, target: target.txs.length },
    accounts: { source: source.accounts.length, target: target.accounts.length },
    categories: { source: source.categories.length, target: target.categories.length },
    budgets: { source: source.budgets.length, target: target.budgets.length },
    debts: { source: source.debts.length, target: target.debts.length },
    goals: { source: source.goals.length, target: target.goals.length },
    rateHistory: { source: source.rateHistory.length, target: target.rateHistory.length },
    recurring: { source: source.recurring.length, target: target.recurring.length },
    splits: { source: sourceSplits, target: targetSplits },
  };
  for (const [name, pair] of Object.entries(counts)) {
    if (pair.source !== pair.target) push(`count:${name}:${pair.source}:${pair.target}`);
  }

  const ok =
    differences.length === 0 &&
    Object.values(counts).every((pair) => pair.source === pair.target) &&
    Object.values(ids).every((diff) => entityDiffCount(diff) === 0) &&
    Object.values(balances).every((pair) => pair.source === pair.target) &&
    Object.values(currencySums).every((pair) => pair.source === pair.target) &&
    splitMismatch.length === 0 &&
    linkMismatch.length === 0 &&
    settings &&
    recurring &&
    ledgerSources &&
    order;

  return {
    ok,
    reason: ok ? undefined : differences[0] ?? 'ledger-mismatch',
    sourceHash,
    counts,
    ids,
    balances,
    currencySums,
    sqliteBalances: {},
    sqliteCurrencySums: {},
    splits: { source: sourceSplits, target: targetSplits, mismatched: splitMismatch },
    links: { source: sourceLinks.size, target: targetLinks.size, mismatched: linkMismatch },
    settings,
    recurring,
    ledgerSources,
    order,
    differences,
  };
}

/**
 * تحقق الترحيل الكامل: يقرأ الهدف المفكوك من SQLite، يقارنه دلالياً بالمصدر
 * (معرّفات/أرصدة BigInt/تقسيمات/روابط/إعدادات/ترتيب)، ثم يتحقق من أعمدة
 * `*_sort_minor` الخام في SQLite بـBigInt أيضاً.
 */
export async function verifyLiveLedger(
  handle: SqliteHandle,
  spaceId: string,
  source: DB,
  options: { resolveKeys?: SpaceKeysResolver; now?: () => number } = {}
): Promise<LiveVerifyReport> {
  await ensureLiveTables(handle);
  const id = ledgerStorageId(spaceId);
  const sourceHash = await hashCanonicalDb(source);
  let snapshot: LiveLedgerSnapshot | null = null;
  try {
    snapshot = await readSnapshotWithHandle(
      handle,
      options.resolveKeys ?? ensureSpaceCryptoKeys,
      options.now ?? Date.now,
      id
    );
  } catch (error) {
    const report = compareLedgers(source, source, sourceHash);
    const reason = `target-unreadable:${errorMessage(error)}`;
    return { ...report, ok: false, reason, differences: [reason] };
  }
  if (!snapshot) {
    const report = compareLedgers(source, source, sourceHash);
    return {
      ...report,
      ok: false,
      reason: 'target-missing',
      differences: ['target-missing', ...report.differences],
    };
  }
  const report = compareLedgers(source, snapshot.db, sourceHash);
  const push = (message: string): void => {
    report.ok = false;
    if (report.differences.length < MAX_REPORT_DIFFERENCES) report.differences.push(message);
    if (!report.reason) report.reason = message;
  };

  const rawBalancesPhysical = await recomputeBalancesFromSQLiteBigInt(handle, id);
  const rawBalances = new Map<string, bigint>();
  for (const [accountId, balance] of rawBalancesPhysical) {
    rawBalances.set(toLogicalId(id, accountId), balance);
  }
  const sourceBalances = recomputeBalancesFromJsonBigInt(source);
  for (const [accountId, sourceBalance] of sourceBalances) {
    const raw = rawBalances.get(accountId);
    const target = raw === undefined ? 'missing' : raw.toString();
    report.sqliteBalances[accountId] = { source: sourceBalance.toString(), target };
    if (raw === undefined || raw !== sourceBalance) {
      push(`sqlite-balance:${accountId}:${sourceBalance.toString()}:${target}`);
    }
  }
  const rawSums = await recomputeCurrencySumsFromSQLiteBigInt(handle, id);
  const sourceSums = recomputeCurrencySumsFromJsonBigInt(source);
  for (const [key, sourceSum] of sourceSums) {
    const raw = rawSums.get(key) ?? BigInt(0);
    report.sqliteCurrencySums[key] = { source: sourceSum.toString(), target: raw.toString() };
    if (raw !== sourceSum) push(`sqlite-currency-sum:${key}:${sourceSum.toString()}:${raw.toString()}`);
  }
  return report;
}

/* ==================== الترحيل (دفعات/نقطة تحقق/قابل للاستئناف) ==================== */

export type LiveMigrationPhase = 'copying' | 'copied' | 'verified' | 'failed';

export interface LiveMigrationStateRow {
  space_id: string;
  source_hash: string;
  phase: LiveMigrationPhase;
  next_index: number;
  total_txs: number;
  batch_size: number;
  backup_key: string | null;
  error: string | null;
  started_at_ms: number;
  updated_at_ms: number;
}

async function readLiveMigrationState(
  handle: SqliteHandle,
  spaceId: string
): Promise<LiveMigrationStateRow | null> {
  const row = await handle.getFirstAsync<Record<string, unknown>>(
    'SELECT * FROM live_ledger_migration WHERE space_id = ?',
    [spaceId]
  );
  if (!row) return null;
  const phase = String(row.phase ?? 'failed') as LiveMigrationPhase;
  return {
    space_id: String(row.space_id),
    source_hash: String(row.source_hash ?? ''),
    phase,
    next_index: Number(row.next_index ?? -1),
    total_txs: Number(row.total_txs ?? 0),
    batch_size: Number(row.batch_size ?? LIVE_LEDGER_BATCH_SIZE),
    backup_key: row.backup_key === null || row.backup_key === undefined ? null : String(row.backup_key),
    error: row.error === null || row.error === undefined ? null : String(row.error),
    started_at_ms: Number(row.started_at_ms ?? 0),
    updated_at_ms: Number(row.updated_at_ms ?? 0),
  };
}

async function writeLiveMigrationState(
  handle: SqliteHandle,
  row: LiveMigrationStateRow
): Promise<void> {
  const existing = await handle.getFirstAsync<{ space_id: string }>(
    'SELECT space_id FROM live_ledger_migration WHERE space_id = ?',
    [row.space_id]
  );
  const values = [
    row.source_hash,
    row.phase,
    row.next_index,
    row.total_txs,
    row.batch_size,
    row.backup_key,
    row.error,
    row.updated_at_ms,
  ] as const;
  if (existing) {
    await handle.runAsync(
      `UPDATE live_ledger_migration SET source_hash = ?, phase = ?, next_index = ?, total_txs = ?, batch_size = ?, backup_key = ?, error = ?, updated_at_ms = ? WHERE space_id = ?`,
      [...values, row.space_id]
    );
    return;
  }
  await handle.runAsync(
    `INSERT INTO live_ledger_migration (space_id, source_hash, phase, next_index, total_txs, batch_size, backup_key, error, started_at_ms, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [row.space_id, ...values.slice(0, 7), row.started_at_ms, row.updated_at_ms]
  );
}

async function setLiveMigrationPhase(
  handle: SqliteHandle,
  spaceId: string,
  phase: LiveMigrationPhase,
  error: string | null,
  clock: () => number
): Promise<void> {
  const current = await readLiveMigrationState(handle, spaceId);
  if (!current) return;
  await writeLiveMigrationState(handle, { ...current, phase, error, updated_at_ms: clock() });
}

async function wipeTargetRows(handle: SqliteHandle, spaceId: string): Promise<void> {
  for (const table of [
    'app_settings',
    'rate_history',
    'goals',
    'debt_payments',
    'debts',
    'budgets',
    'transaction_splits',
    'transactions',
    'categories',
    'accounts',
  ]) {
    await handle.runAsync(`DELETE FROM ${table} WHERE space_id = ?`, [spaceId]);
  }
  await handle.runAsync('DELETE FROM spaces WHERE id = ?', [spaceId]);
  await handle.runAsync('DELETE FROM live_ledger_meta WHERE space_id = ?', [spaceId]);
  await handle.runAsync('DELETE FROM live_ledger_state WHERE space_id = ?', [spaceId]);
}

/**
 * فحص ما قبل النسخ: أي تكرار أو مرجع مفقود يعني أن النسخ «كما هو» مستحيل،
 * فنوقف الترحيل بدل حذف/دمج صف بصمت (أي فرق غير مفسّر = توقف).
 */
export function validateMigrationSource(db: DB): string | null {
  const accountIds = new Set<string>();
  for (const account of db.accounts) {
    if (accountIds.has(account.id)) return `duplicate-account:${account.id}`;
    accountIds.add(account.id);
  }
  const categoryIds = new Set<string>();
  const categoryKeys = new Set<string>();
  for (const category of db.categories) {
    if (categoryIds.has(category.id)) return `duplicate-category:${category.id}`;
    categoryIds.add(category.id);
    const key = `${category.kind}|${normalizeSearch(category.name) ?? ''}`;
    if (categoryKeys.has(key)) return `duplicate-category-name:${category.id}`;
    categoryKeys.add(key);
  }
  const budgetKeys = new Set<string>();
  for (const budget of db.budgets) {
    const key = `${budget.categoryId}|${budget.month}`;
    if (budgetKeys.has(key)) return `duplicate-budget:${budget.id}`;
    budgetKeys.add(key);
    if (!categoryIds.has(budget.categoryId)) return `dangling-budget-category:${budget.categoryId}:${budget.id}`;
  }
  const rateKeys = new Set<string>();
  for (const point of db.rateHistory) {
    const key = rateKeyOf(point);
    if (rateKeys.has(key)) return `duplicate-rate:${key}`;
    rateKeys.add(key);
  }
  const debtIds = new Set<string>();
  for (const debt of db.debts) {
    if (debtIds.has(debt.id)) return `duplicate-debt:${debt.id}`;
    debtIds.add(debt.id);
    if (debt.paid > debt.amount) return `debt-paid-above-amount:${debt.id}`;
  }
  const goalIds = new Set<string>();
  for (const goal of db.goals) {
    if (goalIds.has(goal.id)) return `duplicate-goal:${goal.id}`;
    goalIds.add(goal.id);
  }
  const txIds = new Set<string>();
  for (const tx of db.txs) {
    if (txIds.has(tx.id)) return `duplicate-tx:${tx.id}`;
    txIds.add(tx.id);
    if (!accountIds.has(tx.accountId)) return `dangling-account:${tx.accountId}:${tx.id}`;
    if (tx.kind === 'transfer') {
      if (!tx.toAccountId || !accountIds.has(tx.toAccountId)) {
        return `dangling-to-account:${tx.toAccountId ?? 'missing'}:${tx.id}`;
      }
      if (tx.toAmount === undefined || tx.toAmount === null) return `incomplete-transfer:${tx.id}`;
    }
    const categoryId = tx.linkedTransferRole ? undefined : tx.categoryId;
    if (categoryId && !categoryId.startsWith('transfer:') && !categoryIds.has(categoryId)) {
      return `dangling-category:${categoryId}:${tx.id}`;
    }
    for (const split of tx.splits ?? []) {
      if (!categoryIds.has(split.categoryId)) return `dangling-split-category:${split.categoryId}:${tx.id}`;
    }
  }
  return null;
}

async function copyBaseRows(
  txn: SqliteHandle,
  spaceId: string,
  keys: SpaceCryptoKeys,
  source: DB,
  repositories: RepositoryBundle,
  options: { userId: string; userName: string; spaceName: string; clock: () => number }
): Promise<void> {
  const timestamp = options.clock();
  await upsertUserRow(txn, keys, { id: options.userId, name: options.userName, isAdmin: true }, options.clock);
  await upsertSpaceRow(
    txn,
    keys,
    { id: spaceId, userId: options.userId, name: options.spaceName, lastUsedAtMs: timestamp },
    options.clock
  );
  for (const category of source.categories) {
    await repositories.budgetGoals.upsertCategory(spaceId, physicalizeCategory(spaceId, category));
  }
  for (const account of source.accounts) {
    await repositories.accounts.insert(spaceId, physicalizeAccount(spaceId, account));
  }
  for (const budget of source.budgets) {
    await repositories.budgetGoals.upsertBudget(spaceId, physicalizeBudget(spaceId, budget));
  }
  for (const debt of source.debts) {
    await repositories.debts.insert(spaceId, physicalizeDebt(spaceId, debt));
  }
  for (const goal of source.goals) {
    await repositories.budgetGoals.insertGoal(spaceId, physicalizeGoal(spaceId, goal));
  }
  for (const point of source.rateHistory) {
    await repositories.rates.upsertDailyRatePoint(spaceId, point);
  }
  await replaceSpaceSettings(txn, keys, spaceId, source.settings);
  if (source.recurring.length > 0) {
    await saveRecurringRules(txn, keys, spaceId, source.recurring);
  }
  await writeMetaRow(txn, spaceId, buildLiveMeta(source), timestamp);
}

export interface LiveMigrationOptions extends LiveLedgerOptions {
  spaceId: string;
  source: DB;
  batchSize?: number;
  /** نسخة احتياطية مشفّرة مستقلة تُؤخذ قبل أول كتابة على الهدف (فشلها يوقف الترحيل) */
  writeEmergencyBackup?: () => Promise<string | null>;
  userId?: string;
  userName?: string;
  spaceName?: string;
  /** خطّاف اختبار لمحاكاة القتل بعد كل دفعة (يرمي من المستدعي) */
  onBatch?: (info: { batch: number; nextIndex: number; total: number }) => void | Promise<void>;
}

export interface LiveMigrationReport {
  ok: boolean;
  phase: LiveMigrationPhase | 'blocked';
  reason?: string;
  resumed: boolean;
  sourceHash: string;
  batchSize: number;
  batches: number;
  backupKey: string | null;
  verify?: LiveVerifyReport;
}

/**
 * ترحيل مساحة إلى الدفتر الصفّي — بلا قلب علم الميزة.
 * يُستأنف من نقطة التحقق بعد الانقطاع وبلا مضاعفة (upsert بالمعرّف)، ويرفض
 * التفعيل إن لم تطابق المطابقة المالية كلياً. المصدر لا يُمسّ إطلاقاً.
 */
export async function migrateLiveLedger(
  options: LiveMigrationOptions
): Promise<LiveMigrationReport> {
  return enqueueWrite(ledgerStorageId(options.spaceId), () => migrateLiveLedgerUnderLock(options));
}

async function migrateLiveLedgerUnderLock(
  options: LiveMigrationOptions
): Promise<LiveMigrationReport> {
  const handle = options.handle ?? (await resolveHandle());
  const resolveKeys = resolverOf(options);
  const clock = options.now ?? Date.now;
  const spaceId = ledgerStorageId(options.spaceId);
  await ensureLiveTables(handle);
  const sourceHash = await hashCanonicalDb(options.source);
  const baseBatchSize = Math.max(1, Math.min(options.batchSize ?? LIVE_LEDGER_BATCH_SIZE, 10_000));

  let state = await readLiveMigrationState(handle, spaceId);

  // ترحيل سابق مكتمل لنفس المصدر: إعادة تحقق فقط (idempotent)
  if (state && state.source_hash === sourceHash && state.phase === 'verified') {
    const verify = await verifyLiveLedger(handle, spaceId, options.source, { resolveKeys, now: clock });
    if (verify.ok) {
      return {
        ok: true,
        phase: 'verified',
        resumed: true,
        sourceHash,
        batchSize: state.batch_size,
        batches: Math.ceil(state.total_txs / Math.max(1, state.batch_size)),
        backupKey: state.backup_key,
        verify,
      };
    }
    state = { ...state, phase: 'failed', error: verify.reason ?? 'verify-failed', updated_at_ms: clock() };
    await writeLiveMigrationState(handle, state);
  }

  // تحقق بنيوي من قابلية النسخ «كما هو»
  const invalid = validateMigrationSource(options.source);
  if (invalid) {
    if (state) {
      state = { ...state, phase: 'failed', error: invalid, updated_at_ms: clock() };
      await writeLiveMigrationState(handle, state);
    }
    return {
      ok: false,
      phase: 'failed',
      reason: invalid,
      resumed: false,
      sourceHash,
      batchSize: baseBatchSize,
      batches: 0,
      backupKey: state?.backup_key ?? null,
    };
  }

  const sameSource =
    !!state &&
    state.source_hash === sourceHash &&
    (state.phase === 'copying' || state.phase === 'copied') &&
    state.next_index >= -1;
  const resumable = sameSource && !!state && state.next_index >= 0;
  const total = options.source.txs.length;

  // نسخة الطوارئ المشفّرة قبل أول لمس للهدف — تُعاد الاستخدام إن كانت لنفس المصدر
  let backupKey = state && state.source_hash === sourceHash ? state.backup_key : null;
  if (!backupKey && options.writeEmergencyBackup) {
    try {
      backupKey = await options.writeEmergencyBackup();
      if (!backupKey) throw Error('empty-backup-key');
    } catch (error) {
      const reason = `backup-failed:${errorMessage(error)}`;
      if (state) {
        state = { ...state, phase: 'failed', error: reason, updated_at_ms: clock() };
        await writeLiveMigrationState(handle, state);
      }
      return {
        ok: false,
        phase: 'failed',
        reason,
        resumed: false,
        sourceHash,
        batchSize: baseBatchSize,
        batches: 0,
        backupKey: null,
      };
    }
  }

  const batchSize = resumable && state ? state.batch_size : baseBatchSize;

  if (!resumable) {
    snapshots.delete(spaceId);
    const startedAt = state && state.source_hash === sourceHash ? state.started_at_ms : clock();
    const fresh: LiveMigrationStateRow = {
      space_id: spaceId,
      source_hash: sourceHash,
      phase: 'copying',
      next_index: -1,
      total_txs: total,
      batch_size: batchSize,
      backup_key: backupKey,
      error: null,
      started_at_ms: startedAt,
      updated_at_ms: clock(),
    };
    try {
      await withTransaction(handle, async (txn) => {
        await wipeTargetRows(txn, spaceId);
        await writeLiveMigrationState(txn, fresh);
        await txn.runAsync(
          'INSERT INTO live_ledger_state (space_id, revision, updated_at_ms) VALUES (?, ?, ?)',
          [spaceId, 0, clock()]
        );
        const keys = await resolveKeys(spaceId);
        const repositories = createRepositories(txn, {
          resolveKeys: async () => keys,
          now: clock,
        });
        await copyBaseRows(txn, spaceId, keys, options.source, repositories, {
          userId: options.userId ?? `u-${spaceId}`,
          userName: options.userName ?? 'Mahfazati',
          spaceName: options.spaceName ?? spaceId,
          clock,
        });
        await txn.runAsync(
          'UPDATE live_ledger_migration SET next_index = ?, updated_at_ms = ? WHERE space_id = ?',
          [0, clock(), spaceId]
        );
      });
    } catch (error) {
      const reason = errorMessage(error);
      await setLiveMigrationPhase(handle, spaceId, 'failed', reason, clock);
      return {
        ok: false,
        phase: 'failed',
        reason,
        resumed: false,
        sourceHash,
        batchSize,
        batches: 0,
        backupKey,
      };
    }
    state = { ...fresh, next_index: 0 };
  } else {
    // الاستئناف: الحفاظ على نقطة التحقق، وتحديث النسخة الاحتياطية إن وجدت
    state = { ...(state as LiveMigrationStateRow), backup_key: backupKey, updated_at_ms: clock() };
    await writeLiveMigrationState(handle, state);
  }

  let nextIndex = resumable && state ? state.next_index : 0;
  let batches = 0;
  const startingAt = nextIndex;

  while (nextIndex < total) {
    const end = Math.min(nextIndex + batchSize, total);
    const batch = options.source.txs.slice(nextIndex, end);
    try {
      await withTransaction(handle, async (txn) => {
        const keys = await resolveKeys(spaceId);
        const writer = createLiveTransactionWriter(txn, { resolveKeys: async () => keys, now: clock });
        for (const tx of batch) await writer.upsertExact(spaceId, physicalizeTx(spaceId, tx));
        await txn.runAsync(
          'UPDATE live_ledger_migration SET next_index = ?, updated_at_ms = ? WHERE space_id = ?',
          [end, clock(), spaceId]
        );
      });
    } catch (error) {
      const reason = errorMessage(error);
      await setLiveMigrationPhase(handle, spaceId, 'failed', reason, clock);
      return {
        ok: false,
        phase: 'failed',
        reason,
        resumed: resumable,
        sourceHash,
        batchSize,
        batches,
        backupKey,
      };
    }
    batches += 1;
    nextIndex = end;
    // خطّاف القتل (اختبار): يُستدعى بعد التزام الدفعة، فيبقى checkpoint محفوظاً
    if (options.onBatch) await options.onBatch({ batch: batches, nextIndex, total });
  }
  void startingAt;

  await setLiveMigrationPhase(handle, spaceId, 'copied', null, clock);
  const verify = await verifyLiveLedger(handle, spaceId, options.source, { resolveKeys, now: clock });
  if (!verify.ok) {
    const reason = verify.reason ?? 'verify-failed';
    await setLiveMigrationPhase(handle, spaceId, 'failed', reason, clock);
    return {
      ok: false,
      phase: 'failed',
      reason,
      resumed: resumable,
      sourceHash,
      batchSize,
      batches,
      backupKey,
      verify,
    };
  }
  await setLiveMigrationPhase(handle, spaceId, 'verified', null, clock);
  return {
    ok: true,
    phase: 'verified',
    resumed: resumable,
    sourceHash,
    batchSize,
    batches,
    backupKey,
    verify,
  };
}

/* ==================== التفعيل/التراجع/المسح ==================== */

/**
 * يفعّل SQLite لهذه المساحة **فقط** إن كان آخر ترحيل لها بحالة `verified`
 * ولنفس بصمة المصدر. يعيد التقرير؛ لا يقلب العلم عند أي شك.
 */
export async function activateLiveLedger(
  spaceId: string,
  source: DB,
  options: LiveLedgerOptions & {
    setSource?: (spaceId: string, source: 'sqlite' | 'async') => Promise<void>;
    confirmSource?: () => Promise<boolean>;
  } = {}
): Promise<{ ok: boolean; reason?: string; verify?: LiveVerifyReport }> {
  const id = ledgerStorageId(spaceId);
  return enqueueWrite(id, async () => {
    const handle = await resolveHandle(options.handle);
    await ensureLiveTables(handle);
    const sourceHash = await hashCanonicalDb(source);
    const state = await readLiveMigrationState(handle, id);
    if (!state || state.phase !== 'verified' || state.source_hash !== sourceHash) {
      return { ok: false, reason: 'migration-not-verified' };
    }
    const verify = await verifyLiveLedger(handle, id, source, {
      resolveKeys: resolverOf(options),
      now: options.now,
    });
    if (!verify.ok) return { ok: false, reason: verify.reason ?? 'verify-failed', verify };
    if (options.confirmSource && !await options.confirmSource()) {
      return { ok: false, reason: 'migration-source-changed', verify };
    }
    if (options.setSource) await options.setSource(id === LEGACY_LEDGER_SPACE ? '' : id, 'sqlite');
    else {
      const { setLedgerSource } = await import('../lib/ledger-source');
      await setLedgerSource(id, 'sqlite', 'async');
    }
    snapshots.delete(id);
    return { ok: true, verify };
  });
}

/**
 * الرجوع الآمن إلى async: لا تبديل من دون لقطة مكتملة وحفظ متحقّق.
 * القراءة والنسخ والتبديل ضمن طابور الكتابة نفسه؛ لا يُمسح أي صف.
 */
export async function rollbackLiveLedger(
  spaceId: string,
  options: LiveLedgerOptions & {
    setSource?: (spaceId: string, source: 'sqlite' | 'async') => Promise<void>;
    syncToLegacy?: (snapshot: DB) => Promise<void>;
  } = {}
): Promise<{ synced: boolean }> {
  const id = ledgerStorageId(spaceId);
  return enqueueWrite(id, async () => {
    const { getLedgerSource, setLedgerSource } = await import('../lib/ledger-source');
    if (!options.setSource && await getLedgerSource(id) !== 'sqlite') return { synced: false };
    if (!options.syncToLegacy) throw Error('rollback-sync-required');

    const handle = await resolveHandle(options.handle);
    await ensureLiveTables(handle);
    const snapshot = await readSnapshotWithHandle(handle, resolverOf(options), options.now ?? Date.now, id, true);
    if (!snapshot) throw new LiveLedgerNotInitializedError(id);
    await options.syncToLegacy(snapshot.db);

    if (options.setSource) await options.setSource(id === LEGACY_LEDGER_SPACE ? '' : id, 'async');
    else await setLedgerSource(id, 'async', 'sqlite');
    snapshots.delete(id);
    return { synced: true };
  });
}

/** حذف كل صفوف مساحة من SQLite (عند حذف المساحة نهائياً) — بلا لمس أي مساحة أخرى */
export async function purgeLiveLedgerSpace(
  spaceId: string,
  options: LiveLedgerOptions = {}
): Promise<void> {
  const id = ledgerStorageId(spaceId);
  const handle = await resolveHandle(options.handle);
  await ensureLiveTables(handle);
  await withTransaction(handle, async (txn) => {
    await wipeTargetRows(txn, id);
    await txn.runAsync('DELETE FROM live_ledger_migration WHERE space_id = ?', [id]);
  });
  snapshots.delete(id);
  const { setLedgerSource } = await import('../lib/ledger-source');
  await setLedgerSource(id === LEGACY_LEDGER_SPACE ? '' : id, 'async');
}

/** مسح شامل لكل صفوف الدفتر الصفّي (resetAll) */
export async function purgeAllLiveLedgers(options: LiveLedgerOptions = {}): Promise<void> {
  const handle = await resolveHandle(options.handle);
  await ensureLiveTables(handle);
  await withTransaction(handle, async (txn) => {
    for (const table of [
      'app_settings',
      'rate_history',
      'goals',
      'debt_payments',
      'budgets',
      'transaction_splits',
      'transactions',
      'categories',
      'accounts',
      'spaces',
      'users',
      'live_ledger_meta',
      'live_ledger_state',
      'live_ledger_migration',
      'live_ledger_outbox',
    ]) {
      await txn.runAsync(`DELETE FROM ${table}`);
    }
  });
  snapshots.clear();
  writeQueues.clear();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? `${error.name}:${error.message}` : String(error);
}
