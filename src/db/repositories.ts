import { transferRows, isLinkedRole } from '../lib/transfer-group';
/**
 * مستودعات v3.5.0 فوق `SqliteHandle` (docs/08 §4, §11).
 *
 * عقد ثابت:
 *  - لا شاشة تعرف SQL: كل وصول للبيانات يمر من `createRepositories`.
 *  - كل قراءة تتحقق من `row_mac` ثم من MAC كل حقل قبل فك التشفير.
 *  - كل كتابة داخل معاملة (`withTransaction`)، والقيم دائماً عبر `?` لا بالتركيب النصي.
 *  - كل مبلغ وحدات صغرى صحيحة آمنة، وكل جمع تحقق بـ`BigInt`.
 *
 * @module db/repositories
 */

import type {
  Account,
  Budget,
  Category,
  Currency,
  Debt,
  DebtDirection,
  Goal,
  RateMarket,
  RatePoint,
  ReceiptRef,
  RecurringRule,
  Settings,
  Tx,
  TxKind,
  TxSplit,
} from '../lib/types';
import { withTransaction } from './connection';
import {
  assertMoneyMinor,
  assertNonNegativeMinor,
  assertRateValue,
  assertRowId,
  dayFromMs,
  encodeTxCursor,
  InvalidMoneyError,
  InvalidRowDataError,
  isoFromMs,
  decodeTxCursor,
  normalizeSearch,
  parseOptionalDateMs,
  parseTxDate,
  type TxCursor,
} from './rows';
import { type SqliteHandle, type SqliteBindValue } from './schema';
import {
  assertRowMac,
  computeRowMac,
  DataTamperError,
  decryptField,
  decryptNullableField,
  encryptField,
  encryptNullableField,
  type MacTable,
  type SpaceCryptoKeys,
  type SpaceKeysResolver,
  loadSpaceCryptoKeys,
} from './sqlite-crypto';

/* ==================== أنواع العقد ==================== */

export type SpaceId = string;
export type Millis = number;
export type ISODate = string;
export type YearMonth = string;

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
  totalKnown?: number;
}

export interface TxFilter {
  spaceId: SpaceId;
  kind?: TxKind;
  accountId?: string;
  toAccountId?: string;
  categoryId?: string;
  currency?: Currency;
  fromMs?: Millis;
  toMs?: Millis;
  search?: string;
  limit?: number;
  cursor?: TxCursor | null;
}

export interface TransactionRepository {
  getById(spaceId: SpaceId, id: string): Promise<Tx | null>;
  list(filter: TxFilter): Promise<Page<Tx>>;
  insert(spaceId: SpaceId, tx: Tx, importedChildren?: Tx[]): Promise<void>;
  update(spaceId: SpaceId, id: string, patch: Partial<Tx>): Promise<void>;
  remove(spaceId: SpaceId, id: string): Promise<void>;

  listByAccount(spaceId: SpaceId, accountId: string, limit: number): Promise<Tx[]>;
  listByCategoryMonth(spaceId: SpaceId, categoryId: string, month: YearMonth): Promise<Tx[]>;
  count(spaceId: SpaceId): Promise<number>;
}

export interface AccountRepository {
  list(spaceId: SpaceId, opts?: { includeArchived?: boolean }): Promise<Account[]>;
  getById(spaceId: SpaceId, id: string): Promise<Account | null>;
  insert(spaceId: SpaceId, account: Account): Promise<void>;
  update(spaceId: SpaceId, id: string, patch: Partial<Account>): Promise<void>;
  archive(spaceId: SpaceId, id: string, archived: boolean): Promise<void>;
  removeWithCascade(spaceId: SpaceId, id: string): Promise<void>;
  recomputeBalanceMinor(spaceId: SpaceId, accountId: string): Promise<bigint>;
}

export interface DebtPaymentInput {
  id: string;
  amount: number;
  currency: Currency;
  paidAt: ISODate;
  note?: string;
}

export interface DebtPayment extends DebtPaymentInput {
  debtId: string;
}

export interface DebtRepository {
  list(
    spaceId: SpaceId,
    opts?: { archived?: boolean; direction?: DebtDirection }
  ): Promise<Debt[]>;
  getById(spaceId: SpaceId, id: string): Promise<Debt | null>;
  insert(spaceId: SpaceId, debt: Debt): Promise<void>;
  update(spaceId: SpaceId, id: string, patch: Partial<Debt>): Promise<void>;
  archive(spaceId: SpaceId, id: string, archived: boolean): Promise<void>;
  remove(spaceId: SpaceId, id: string): Promise<void>;
  addPayment(spaceId: SpaceId, debtId: string, payment: DebtPaymentInput): Promise<void>;
  listPayments(spaceId: SpaceId, debtId: string): Promise<DebtPayment[]>;
}

export interface BudgetGoalRepository {
  listCategories(spaceId: SpaceId): Promise<Category[]>;
  upsertCategory(spaceId: SpaceId, category: Category): Promise<void>;
  removeCategory(spaceId: SpaceId, id: string): Promise<void>;

  listBudgets(spaceId: SpaceId, month?: YearMonth): Promise<Budget[]>;
  upsertBudget(spaceId: SpaceId, budget: Budget): Promise<void>;
  removeBudget(spaceId: SpaceId, id: string): Promise<void>;

  listGoals(spaceId: SpaceId): Promise<Goal[]>;
  getGoal(spaceId: SpaceId, id: string): Promise<Goal | null>;
  insertGoal(spaceId: SpaceId, goal: Goal): Promise<void>;
  updateGoal(spaceId: SpaceId, id: string, patch: Partial<Goal>): Promise<void>;
  removeGoal(spaceId: SpaceId, id: string): Promise<void>;
}

/** فلتر سجل الأسعار — نسخة بنيوية مطابقة لعقد `src/lib/rates.ts` بلا استيراده */
export interface RateHistoryFilter {
  currency?: Currency;
  market?: RateMarket;
  fromDay?: string;
  toDay?: string;
}

export interface ExchangeRateAdapter {
  getSettings(spaceId: SpaceId): Promise<Settings>;
  updateSettings(spaceId: SpaceId, patch: Partial<Settings>): Promise<void>;
  appendRatePoint(spaceId: SpaceId, point: RatePoint): Promise<void>;
  upsertDailyRatePoint(spaceId: SpaceId, point: RatePoint): Promise<void>;
  getRateHistory(spaceId: SpaceId, filter?: RateHistoryFilter): Promise<RatePoint[]>;
}

export interface RepositoryBundle {
  tx: TransactionRepository;
  accounts: AccountRepository;
  debts: DebtRepository;
  budgetGoals: BudgetGoalRepository;
  rates: ExchangeRateAdapter;
}

export interface RepositoryOptions {
  /** محقن المفاتيح — الاختبارات تمرر مفاتيح مباشرة (بلا SecureStore) */
  resolveKeys?: SpaceKeysResolver;
  /** ساعة قابلة للحقن — الاختبارات تجعل الطوابع حتمية */
  now?: () => number;
}

/* ==================== أخطاء المستودع ==================== */

/** سجل مطلوب غير موجود (تحديث/أرشفة معرّف مجهول) */
export class RepositoryNotFoundError extends Error {
  constructor(table: string, id: string) {
    super(`not-found:${table}:${id}`);
    this.name = 'RepositoryNotFoundError';
  }
}

/** تكرار نقطة سعر (space_id, day, currency, market) في `append` الصارم */
export class RatePointConflictError extends Error {
  constructor(spaceId: string, point: RatePoint) {
    super(`rate-point-exists:${spaceId}:${point.currency}:${point.market}:${point.day}`);
    this.name = 'RatePointConflictError';
  }
}

/** دفعة دين تتجاوز أصل الدين — يُرفض قبل الكتابة */
export class DebtPaymentError extends Error {
  constructor(debtId: string, reason: string) {
    super(`debt-payment-invalid:${debtId}:${reason}`);
    this.name = 'DebtPaymentError';
  }
}

/* ==================== بنية الأعمدة ==================== */

const TX_COLUMNS = [
  'id',
  'space_id',
  'kind',
  'amount_enc',
  'amount_sort_minor',
  'currency',
  'account_id',
  'to_account_id',
  'to_amount_enc',
  'to_amount_sort_minor',
  'category_id',
  'note_enc',
  'note_norm',
  'occurred_at_ms',
  'date_ymd',
  'month_ym',
  'applied_rate_buy_enc',
  'applied_rate_sell_enc',
  'applied_rate_market',
  'applied_rate_at_ms',
  'receipt_file_enc',
  'receipt_mime',
  'receipt_bytes',
  'splits_enc',
  'transfer_group_id', 'linked_transfer_role', 'affects_balance', 'transfer_fx_enc',
  'created_at_ms',
  'updated_at_ms',
  'row_mac',
] as const;

const SPLIT_COLUMNS = [
  'id',
  'tx_id',
  'space_id',
  'category_id',
  'amount_enc',
  'amount_sort_minor',
  'note_enc',
  'note_norm',
  'created_at_ms',
  'updated_at_ms',
  'row_mac',
] as const;

const ACCOUNT_COLUMNS = [
  'id',
  'space_id',
  'name_enc',
  'name_norm',
  'kind',
  'currency',
  'opening_enc',
  'opening_sort_minor',
  'archived',
  'created_at_ms',
  'updated_at_ms',
  'row_mac',
] as const;

const CATEGORY_COLUMNS = [
  'id',
  'space_id',
  'name_enc',
  'name_norm',
  'kind',
  'color',
  'emoji_enc',
  'sort_order',
  'created_at_ms',
  'updated_at_ms',
  'row_mac',
] as const;

const BUDGET_COLUMNS = [
  'id',
  'space_id',
  'category_id',
  'cap_enc',
  'cap_sort_minor',
  'month_ym',
  'created_at_ms',
  'updated_at_ms',
  'row_mac',
] as const;

const DEBT_COLUMNS = [
  'id',
  'space_id',
  'direction',
  'party_enc',
  'party_norm',
  'amount_enc',
  'amount_sort_minor',
  'paid_enc',
  'paid_sort_minor',
  'currency',
  'note_enc',
  'note_norm',
  'opened_at_ms',
  'due_at_ms',
  'reminder_id_enc',
  'archived',
  'created_at_ms',
  'updated_at_ms',
  'row_mac',
] as const;

const DEBT_PAYMENT_COLUMNS = [
  'id',
  'debt_id',
  'space_id',
  'amount_enc',
  'amount_sort_minor',
  'currency',
  'paid_at_ms',
  'note_enc',
  'created_at_ms',
  'updated_at_ms',
  'row_mac',
] as const;

const GOAL_COLUMNS = [
  'id',
  'space_id',
  'title_enc',
  'title_norm',
  'target_enc',
  'target_sort_minor',
  'saved_enc',
  'saved_sort_minor',
  'currency',
  'note_enc',
  'note_norm',
  'due_at_ms',
  'archived',
  'created_at_ms',
  'updated_at_ms',
  'row_mac',
] as const;

const RATE_COLUMNS = [
  'id',
  'space_id',
  'day_ymd',
  'currency',
  'market',
  'buy_enc',
  'buy_sort_minor',
  'sell_enc',
  'sell_sort_minor',
  'source_enc',
  'captured_at_ms',
  'created_at_ms',
  'updated_at_ms',
  'row_mac',
] as const;

const SETTINGS_COLUMNS = [
  'space_id',
  'settings_enc',
  'base_currency',
  'preferred_market',
  'hide_amounts',
  'updated_at_ms',
  'row_mac',
] as const;

const USER_COLUMNS = [
  'id',
  'name_enc',
  'name_norm',
  'is_admin',
  'created_at_ms',
  'updated_at_ms',
  'row_mac',
] as const;

const SPACE_COLUMNS = [
  'id',
  'user_id',
  'name_enc',
  'name_norm',
  'active',
  'created_at_ms',
  'last_used_at_ms',
  'updated_at_ms',
  'row_mac',
] as const;

/* ==================== أدوات SQL صغيرة ==================== */

type Row = Record<string, SqliteBindValue>;

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

function toValues(columns: readonly string[], row: Row): SqliteBindValue[] {
  return columns.map((column) => {
    const value = row[column];
    return value === undefined ? null : value;
  });
}

function insertSql(table: string, columns: readonly string[]): string {
  return `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders(columns.length)})`;
}

function updateSql(
  table: string,
  columns: readonly string[],
  skip: readonly string[],
  whereColumns: readonly string[]
): string {
  const sets = columns
    .filter((column) => !skip.includes(column))
    .map((column) => `${column} = ?`)
    .join(', ');
  const where = whereColumns.map((column) => `${column} = ?`).join(' AND ');
  return `UPDATE ${table} SET ${sets} WHERE ${where}`;
}

function updateValues(
  columns: readonly string[],
  skip: readonly string[],
  row: Row,
  whereValues: SqliteBindValue[]
): SqliteBindValue[] {
  const sets = columns.filter((column) => !skip.includes(column)).map((column) => row[column] ?? null);
  return [...sets, ...whereValues];
}

function num(row: Record<string, unknown>, key: string): number | null {
  const value = row[key];
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function str(row: Record<string, unknown>, key: string): string | null {
  const value = row[key];
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return null;
  return String(value);
}

function flag(row: Record<string, unknown>, key: string): boolean {
  return num(row, key) === 1;
}

function mergePatch<T extends object>(base: T, patch: Partial<T>): T {
  const out = { ...base } as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) out[key] = value;
  }
  return out as T;
}

function assertCurrency(value: unknown, field = 'currency'): Currency {
  if (
    value === 'SYP' ||
    value === 'USD' ||
    value === 'EUR' ||
    value === 'TRY' ||
    value === 'CNY'
  ) {
    return value;
  }
  throw new InvalidRowDataError(field, 'unknown-currency');
}

function assertMarket(value: unknown, fallback: RateMarket = 'parallel'): RateMarket {
  return value === 'official' ? 'official' : fallback;
}

/** إعدادات افتراضية مطابقة لسلوك legacy (ليرة أساساً، سوق موازٍ، أسعار 1/1) */
export function defaultSqliteSettings(): Settings {
  return {
    theme: 'dark',
    baseCurrency: 'SYP',
    preferredMarket: 'parallel',
    rates: {
      SYP: {
        parallel: { buy: 1, sell: 1, source: 'أصل', manual: true },
        official: { buy: 1, sell: 1, source: 'أصل', manual: true },
      },
    },
  };
}

/**
 * مغلّف `settings_enc`: يحمل الإعدادات + قواعد الحركات المتكررة (لا جدول لها في
 * DDL المعتمد، فتُحفظ داخل نفس الحقل المشفّر بدل إضافة جدول مخالف للعقد).
 */
interface SettingsEnvelope {
  settings: Settings;
  recurring: RecurringRule[];
}

function readEnvelope(decoded: unknown): SettingsEnvelope {
  if (!decoded || typeof decoded !== 'object') {
    return { settings: defaultSqliteSettings(), recurring: [] };
  }
  const record = decoded as Record<string, unknown>;
  const maybeEnvelope = record as Partial<SettingsEnvelope>;
  if (maybeEnvelope.settings && typeof maybeEnvelope.settings === 'object') {
    return {
      settings: maybeEnvelope.settings as Settings,
      recurring: Array.isArray(maybeEnvelope.recurring) ? (maybeEnvelope.recurring as RecurringRule[]) : [],
    };
  }
  // حمولة قديمة = Settings مباشرة
  return { settings: decoded as Settings, recurring: [] };
}

/* ==================== الصفوف المشتركة (users/spaces) ==================== */

export interface UserRowInput {
  id: string;
  name: string;
  isAdmin?: boolean;
}

export interface SpaceRowInput {
  id: string;
  userId: string;
  name: string;
  active?: boolean;
  lastUsedAtMs?: number;
}

/** كتابة صف مستخدم (upsert) مع تشفير الاسم وبصمة الصف */
export async function upsertUserRow(
  db: SqliteHandle,
  keys: SpaceCryptoKeys,
  input: UserRowInput,
  now: () => number = Date.now
): Promise<void> {
  const id = assertRowId(input.id, 'user.id');
  const name = input.name || 'User';
  const timestamp = now();
  const nameEnc = await encryptField(keys, name, { table: 'users', column: 'name_enc', rowId: id });
  const row: Row = {
    id,
    name_enc: nameEnc,
    name_norm: normalizeSearch(name),
    is_admin: input.isAdmin === false ? 0 : 1,
    created_at_ms: timestamp,
    updated_at_ms: timestamp,
  };
  row.row_mac = await computeRowMac(keys, 'users', row);
  const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM users WHERE id = ?', [id]);
  if (existing) {
    await db.runAsync(
      updateSql('users', USER_COLUMNS, ['id', 'created_at_ms'], ['id']),
      updateValues(USER_COLUMNS, ['id', 'created_at_ms'], row, [id])
    );
    return;
  }
  await db.runAsync(insertSql('users', USER_COLUMNS), toValues(USER_COLUMNS, row));
}

/** كتابة صف مساحة (upsert) مع تشفير الاسم وبصمة الصف */
export async function upsertSpaceRow(
  db: SqliteHandle,
  keys: SpaceCryptoKeys,
  input: SpaceRowInput,
  now: () => number = Date.now
): Promise<void> {
  const id = assertRowId(input.id, 'space.id');
  const userId = assertRowId(input.userId, 'space.user_id');
  const name = input.name || 'Space';
  const timestamp = now();
  const nameEnc = await encryptField(keys, name, {
    table: 'spaces',
    column: 'name_enc',
    rowId: id,
  });
  const row: Row = {
    id,
    user_id: userId,
    name_enc: nameEnc,
    name_norm: normalizeSearch(name),
    active: input.active === false ? 0 : 1,
    created_at_ms: timestamp,
    last_used_at_ms: input.lastUsedAtMs ?? timestamp,
    updated_at_ms: timestamp,
  };
  row.row_mac = await computeRowMac(keys, 'spaces', row);
  const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM spaces WHERE id = ?', [id]);
  if (existing) {
    await db.runAsync(
      updateSql('spaces', SPACE_COLUMNS, ['id', 'created_at_ms'], ['id']),
      updateValues(SPACE_COLUMNS, ['id', 'created_at_ms'], row, [id])
    );
    return;
  }
  await db.runAsync(insertSql('spaces', SPACE_COLUMNS), toValues(SPACE_COLUMNS, row));
}

/** يقرأ اسم المستخدم/المساحة المفكوك (null عند الغياب) */
export async function readSpaceName(
  db: SqliteHandle,
  keys: SpaceCryptoKeys,
  spaceId: string
): Promise<string | null> {
  const row = await db.getFirstAsync<Record<string, unknown>>(
    'SELECT * FROM spaces WHERE id = ?',
    [spaceId]
  );
  if (!row) return null;
  await assertRowMac(keys, 'spaces', row);
  return decryptNullableField<string>(keys, str(row, 'name_enc'), {
    table: 'spaces',
    column: 'name_enc',
    rowId: spaceId,
  });
}

/* ==================== أدوات داخلية مشتركة ==================== */

/** مجموعة شروط WHERE تُبنى تدريجياً وبترتيب المعاملات نفسه */
class WhereSet {
  private readonly clauses: string[] = [];
  private readonly params: SqliteBindValue[] = [];

  add(clause: string, ...params: SqliteBindValue[]): void {
    this.clauses.push(clause);
    this.params.push(...params);
  }

  get sql(): string {
    return this.clauses.length ? `WHERE ${this.clauses.join(' AND ')}` : '';
  }

  get values(): SqliteBindValue[] {
    return this.params.slice();
  }
}

/* ==================== Repository: الحركات ==================== */

// Bind the extension to the authenticated v1 tuple without changing old MACs.
function macTransaction(row:Record<string,unknown>) {
  const extra=[row.transfer_group_id,row.linked_transfer_role,row.affects_balance,row.transfer_fx_enc];
  if(extra.every(x=>x==null)) return row;
  return {...row,splits_enc:JSON.stringify(['transfer-v2',row.splits_enc??null,...extra])};
}
async function deleteTxRow(db:SqliteHandle,spaceId:string,id:string) {
  await db.runAsync('DELETE FROM transaction_splits WHERE space_id = ? AND tx_id = ?',[spaceId,id]);
  await db.runAsync('DELETE FROM transactions WHERE space_id = ? AND id = ?',[spaceId,id]);
}

class SQLiteTransactionRepository implements TransactionRepository {
  private readonly db: SqliteHandle;
  private readonly resolveKeys: SpaceKeysResolver;
  private readonly now: () => number;
  private readonly keyCache = new Map<string, Promise<SpaceCryptoKeys>>();

  constructor(db: SqliteHandle, resolveKeys: SpaceKeysResolver, now: () => number) {
    this.db = db;
    this.resolveKeys = resolveKeys;
    this.now = now;
  }

  private keys(spaceId: string): Promise<SpaceCryptoKeys> {
    let pending = this.keyCache.get(spaceId);
    if (!pending) {
      pending = this.resolveKeys(spaceId);
      this.keyCache.set(spaceId, pending);
    }
    return pending;
  }

  /* ---------- بناء الصف من النموذج (تشفير كل حقل حساس) ---------- */

  private async buildRow(
    keys: SpaceCryptoKeys,
    spaceId: string,
    tx: Tx,
    createdAtMs: number
  ): Promise<Row> {
    const id = assertRowId(tx.id, 'tx.id');
    const parts = parseTxDate(tx.date);
    const amount = assertMoneyMinor(tx.amount, 'tx.amount');
    const currency = assertCurrency(tx.currency, 'tx.currency');
    const kind: TxKind = tx.kind;

    const amountEnc = await encryptField(keys, amount, {
      table: 'transactions',
      column: 'amount_enc',
      rowId: id,
    });

    let toAmountEnc: string | null = null;
    let toAmountMinor: number | null = null;
    if (kind === 'transfer') {
      if (tx.toAccountId) {
        toAmountMinor =
          tx.toAmount === undefined || tx.toAmount === null
            ? null
            : assertMoneyMinor(tx.toAmount, 'tx.toAmount');
        if (toAmountMinor !== null) {
          toAmountEnc = await encryptField(keys, toAmountMinor, {
            table: 'transactions',
            column: 'to_amount_enc',
            rowId: id,
          });
        }
      }
    }

    const note = tx.note ?? null;
    const noteEnc = await encryptNullableField(
      keys,
      note,
      { table: 'transactions', column: 'note_enc', rowId: id }
    );

    let rateBuyEnc: string | null = null;
    let rateSellEnc: string | null = null;
    let rateMarket: string | null = null;
    let rateAtMs: number | null = null;
    if (tx.appliedRate) {
      const buy = assertRateValue(tx.appliedRate.buy, 'tx.appliedRate.buy');
      const sell = assertRateValue(tx.appliedRate.sell, 'tx.appliedRate.sell');
      rateBuyEnc = await encryptField(keys, buy, {
        table: 'transactions',
        column: 'applied_rate_buy_enc',
        rowId: id,
      });
      rateSellEnc = await encryptField(keys, sell, {
        table: 'transactions',
        column: 'applied_rate_sell_enc',
        rowId: id,
      });
      rateMarket = tx.appliedRate.market === 'official' ? 'official' : 'parallel';
      rateAtMs = Date.parse(tx.appliedRate.at);
      if (!Number.isFinite(rateAtMs)) rateAtMs = parts.occurredAtMs;
    }

    let receiptEnc: string | null = null;
    let receiptMime: string | null = null;
    let receiptBytes: number | null = null;
    if (tx.receipt) {
      receiptEnc = await encryptField(keys, tx.receipt, {
        table: 'transactions',
        column: 'receipt_file_enc',
        rowId: id,
      });
      receiptMime = tx.receipt.mime ?? null;
      receiptBytes =
        typeof tx.receipt.bytes === 'number' ? assertMoneyMinor(tx.receipt.bytes, 'tx.receipt.bytes') : null;
    }

    let splitsEnc: string | null = null;
    if (tx.splits && tx.splits.length) {
      const normalized = tx.splits.map((split) => ({
        id: assertRowId(split.id, 'tx.splits.id'),
        categoryId: assertRowId(split.categoryId, 'tx.splits.categoryId'),
        amount: assertMoneyMinor(split.amount, 'tx.splits.amount'),
        ...(split.note ? { note: split.note } : {}),
      }));
      splitsEnc = await encryptField(keys, normalized, {
        table: 'transactions',
        column: 'splits_enc',
        rowId: id,
      });
    }

    const timestamp = this.now();
    const row: Row = {
      id,
      space_id: spaceId,
      kind,
      amount_enc: amountEnc,
      amount_sort_minor: amount,
      currency,
      account_id: assertRowId(tx.accountId, 'tx.accountId'),
      to_account_id: kind === 'transfer' && tx.toAccountId ? tx.toAccountId : null,
      to_amount_enc: toAmountEnc,
      to_amount_sort_minor: toAmountMinor,
      category_id: tx.linkedTransferRole ? null : tx.categoryId ?? null,
      note_enc: noteEnc,
      note_norm: normalizeSearch(note),
      occurred_at_ms: parts.occurredAtMs,
      date_ymd: parts.dateYmd,
      month_ym: parts.monthYm,
      applied_rate_buy_enc: rateBuyEnc,
      applied_rate_sell_enc: rateSellEnc,
      applied_rate_market: rateMarket,
      applied_rate_at_ms: rateAtMs,
      receipt_file_enc: receiptEnc,
      receipt_mime: receiptMime,
      receipt_bytes: receiptBytes,
      splits_enc: splitsEnc,
      transfer_group_id: tx.transferGroupId ?? null,
      linked_transfer_role: tx.linkedTransferRole ?? null,
      affects_balance: tx.affectsBalance===false ? 0 : null,
      transfer_fx_enc: tx.transferFx ? await encryptField(keys,tx.transferFx,{
        table:'transactions',column:'transfer_fx_enc',rowId:id,
      }) : null,
      created_at_ms: createdAtMs,
      updated_at_ms: timestamp,
    };
    row.row_mac = await computeRowMac(keys, 'transactions', macTransaction(row));
    return row;
  }

  /* ---------- قراءة صف وتحويله إلى نموذج ---------- */

  private async rowToTx(
    keys: SpaceCryptoKeys,
    row: Record<string, unknown>
  ): Promise<Tx> {
    // 1) بصمة الصف أولاً — تكشف تعديل أعمدة الفرز/الفهرسة
    await assertRowMac(keys, 'transactions', macTransaction(row));

    const id = assertRowId(str(row, 'id'), 'tx.id');
    const spaceId = assertRowId(str(row, 'space_id'), 'tx.space_id');
    const kindRaw = str(row, 'kind');
    if (kindRaw !== 'expense' && kindRaw !== 'income' && kindRaw !== 'transfer') {
      throw new InvalidRowDataError('kind', 'unknown-kind');
    }
    const kind: TxKind = kindRaw;
    const currency = assertCurrency(str(row, 'currency'));

    const amount = await decryptField<number>(keys, str(row, 'amount_enc') ?? '', {
      table: 'transactions',
      column: 'amount_enc',
      rowId: id,
    });
    assertMoneyMinor(amount, 'tx.amount');

    const note = await decryptNullableField<string>(keys, str(row, 'note_enc'), {
      table: 'transactions',
      column: 'note_enc',
      rowId: id,
    });

    const occurredAtMs = num(row, 'occurred_at_ms');
    if (occurredAtMs === null) throw new InvalidRowDataError('occurred_at_ms', 'missing');

    const tx: Tx = {
      id,
      kind,
      amount,
      currency,
      accountId: assertRowId(str(row, 'account_id'), 'tx.account_id'),
      date: isoFromMs(occurredAtMs),
    };

    const group=str(row,'transfer_group_id');
    if(group) tx.transferGroupId=group;
    const role=str(row,'linked_transfer_role');
    if(isLinkedRole(role)){
      if(!group || row.affects_balance!==0 || group===id) throw Error('linked-row-invalid');
      tx.linkedTransferRole=role;
      tx.affectsBalance=false;
      tx.categoryId='transfer:'+role;
    }
    const fx=str(row,'transfer_fx_enc');
    if(fx) tx.transferFx=await decryptField<NonNullable<Tx['transferFx']>>(keys,fx,{
      table:'transactions',column:'transfer_fx_enc',rowId:id,
    });
    const toAccountId = str(row, 'to_account_id');
    if (toAccountId) tx.toAccountId = toAccountId;

    const toAmountEnc = str(row, 'to_amount_enc');
    if (toAmountEnc) {
      const toAmount = await decryptField<number>(keys, toAmountEnc, {
        table: 'transactions',
        column: 'to_amount_enc',
        rowId: id,
      });
      assertMoneyMinor(toAmount, 'tx.toAmount');
      tx.toAmount = toAmount;
    }

    const categoryId = str(row, 'category_id');
    if (categoryId) tx.categoryId = categoryId;
    if (note) tx.note = note;

    const rateBuyEnc = str(row, 'applied_rate_buy_enc');
    const rateSellEnc = str(row, 'applied_rate_sell_enc');
    if (rateBuyEnc && rateSellEnc) {
      const buy = await decryptField<number>(keys, rateBuyEnc, {
        table: 'transactions',
        column: 'applied_rate_buy_enc',
        rowId: id,
      });
      const sell = await decryptField<number>(keys, rateSellEnc, {
        table: 'transactions',
        column: 'applied_rate_sell_enc',
        rowId: id,
      });
      tx.appliedRate = {
        buy,
        sell,
        market: assertMarket(str(row, 'applied_rate_market')),
        at: isoFromMs(num(row, 'applied_rate_at_ms') ?? occurredAtMs),
      };
    }

    const receiptEnc = str(row, 'receipt_file_enc');
    if (receiptEnc) {
      const receipt = await decryptField<ReceiptRef>(keys, receiptEnc, {
        table: 'transactions',
        column: 'receipt_file_enc',
        rowId: id,
      });
      if (receipt && typeof receipt === 'object') tx.receipt = receipt;
    }

    const splitsEnc = str(row, 'splits_enc');
    if (splitsEnc) {
      const splits = await decryptField<TxSplit[]>(keys, splitsEnc, {
        table: 'transactions',
        column: 'splits_enc',
        rowId: id,
      });
      if (Array.isArray(splits) && splits.length) tx.splits = splits;
    } else {
      const splits = await this.readSplits(keys, spaceId, id);
      if (splits.length) tx.splits = splits;
    }

    return tx;
  }

  /** أجزاء التقسيم من جدولها (تُتحقق بصمتها وتُفك مبالغها) */
  private async readSplits(
    keys: SpaceCryptoKeys,
    spaceId: string,
    txId: string
  ): Promise<TxSplit[]> {
    const rows = await this.db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM transaction_splits WHERE space_id = ? AND tx_id = ?',
      [spaceId, txId]
    );
    const out: TxSplit[] = [];
    for (const row of rows) {
      await assertRowMac(keys, 'transaction_splits', row);
      const splitId = assertRowId(str(row, 'id'), 'split.id');
      const amount = await decryptField<number>(keys, str(row, 'amount_enc') ?? '', {
        table: 'transaction_splits',
        column: 'amount_enc',
        rowId: splitId,
      });
      assertMoneyMinor(amount, 'split.amount');
      const note = await decryptNullableField<string>(keys, str(row, 'note_enc'), {
        table: 'transaction_splits',
        column: 'note_enc',
        rowId: splitId,
      });
      const split: TxSplit = {
        id: splitId,
        categoryId: assertRowId(str(row, 'category_id'), 'split.category_id'),
        amount,
      };
      if (note) split.note = note;
      out.push(split);
    }
    return out;
  }

  private async writeSplits(
    db: SqliteHandle,
    keys: SpaceCryptoKeys,
    spaceId: string,
    txId: string,
    splits: TxSplit[]
  ): Promise<void> {
    await db.runAsync('DELETE FROM transaction_splits WHERE space_id = ? AND tx_id = ?', [
      spaceId,
      txId,
    ]);
    for (const split of splits) {
      const splitId = assertRowId(split.id, 'split.id');
      const amount = assertMoneyMinor(split.amount, 'split.amount');
      const note = split.note ?? null;
      const timestamp = this.now();
      const row: Row = {
        id: splitId,
        tx_id: txId,
        space_id: spaceId,
        category_id: assertRowId(split.categoryId, 'split.categoryId'),
        amount_enc: await encryptField(keys, amount, {
          table: 'transaction_splits',
          column: 'amount_enc',
          rowId: splitId,
        }),
        amount_sort_minor: amount,
        note_enc: await encryptNullableField(keys, note, {
          table: 'transaction_splits',
          column: 'note_enc',
          rowId: splitId,
        }),
        note_norm: normalizeSearch(note),
        created_at_ms: timestamp,
        updated_at_ms: timestamp,
      };
      row.row_mac = await computeRowMac(keys, 'transaction_splits', row);
      await db.runAsync(insertSql('transaction_splits', SPLIT_COLUMNS), toValues(SPLIT_COLUMNS, row));
    }
  }

  /* ---------- الواجهة العامة ---------- */

  async getById(spaceId: SpaceId, id: string): Promise<Tx | null> {
    const keys = await this.keys(spaceId);
    const row = await this.db.getFirstAsync<Record<string, unknown>>(
      'SELECT * FROM transactions WHERE space_id = ? AND id = ?',
      [spaceId, id]
    );
    if (!row) return null;
    return this.rowToTx(keys, row);
  }

  async list(filter: TxFilter): Promise<Page<Tx>> {
    const spaceId = filter.spaceId;
    const keys = await this.keys(spaceId);
    const limit = Math.max(1, Math.min(filter.limit ?? 50, 500));
    const where = new WhereSet();
    where.add('space_id = ?', spaceId);
    if (filter.kind) where.add('kind = ?', filter.kind);
    if (filter.accountId) where.add('account_id = ?', filter.accountId);
    if (filter.toAccountId) where.add('to_account_id = ?', filter.toAccountId);
    if (filter.categoryId) where.add('category_id = ?', filter.categoryId);
    if (filter.currency) where.add('currency = ?', filter.currency);
    if (typeof filter.fromMs === 'number') where.add('occurred_at_ms >= ?', filter.fromMs);
    if (typeof filter.toMs === 'number') where.add('occurred_at_ms <= ?', filter.toMs);
    if (filter.search) {
      const norm = normalizeSearch(filter.search);
      if (norm) where.add('note_norm LIKE ?', `%${norm}%`);
    }
    const cursor = filter.cursor ?? null;
    if (cursor) {
      where.add(
        '(occurred_at_ms < ? OR (occurred_at_ms = ? AND id < ?))',
        cursor.occurredAtMs,
        cursor.occurredAtMs,
        cursor.id
      );
    }

    const sql = `SELECT * FROM transactions ${where.sql} ORDER BY occurred_at_ms DESC, id DESC LIMIT ?`;
    const rows = await this.db.getAllAsync<Record<string, unknown>>(sql, [
      ...where.values,
      limit + 1,
    ]);

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const items: Tx[] = [];
    for (const row of pageRows) items.push(await this.rowToTx(keys, row));

    let nextCursor: string | null = null;
    if (hasMore && pageRows.length > 0) {
      const last = pageRows[pageRows.length - 1];
      const ms = num(last, 'occurred_at_ms');
      const lastId = str(last, 'id');
      if (ms !== null && lastId) {
        nextCursor = encodeTxCursor({ occurredAtMs: ms, id: lastId });
      }
    }
    return { items, nextCursor };
  }

  private async insertOne(db:SqliteHandle,keys:SpaceCryptoKeys,spaceId:string,tx:Tx) {
    const row=await this.buildRow(keys,spaceId,tx,this.now());
    await db.runAsync(insertSql('transactions', TX_COLUMNS),toValues(TX_COLUMNS,row));
    if(tx.splits?.length) await this.writeSplits(db,keys,spaceId,tx.id,tx.splits);
  }

  async insert(spaceId: SpaceId, tx: Tx, importedChildren?:Tx[]): Promise<void> {
    if(tx.linkedTransferRole || tx.affectsBalance===false) throw Error('linked-row-readonly');
    const keys=await this.keys(spaceId);
    // Historical ungrouped transfers retain their exact row count during migration.
    const rows=importedChildren && !tx.transferGroupId ? [tx] : transferRows(tx,undefined,importedChildren);
    await withTransaction(this.db,async db=>{
      for(const row of rows) await this.insertOne(db,keys,spaceId,row);
    });
  }

  async update(spaceId: SpaceId, id: string, patch: Partial<Tx>): Promise<void> {
    const keys=await this.keys(spaceId);
    await withTransaction(this.db,async db=>{
      const existing=await db.getFirstAsync<Row>('SELECT * FROM transactions WHERE space_id = ? AND id = ?',[spaceId,id]);
      if(!existing) throw new RepositoryNotFoundError('transactions',id);
      const current=await this.rowToTx(keys,existing);
      if(current.linkedTransferRole) throw Error('linked-row-readonly');
      const merged={...current,...patch,id};
      if((merged.currency!==current.currency || merged.toAccountId!==current.toAccountId) && !patch.transferFx) delete merged.transferFx;
      const previous:Tx[]=[];
      if(current.transferGroupId) {
        const members=await db.getAllAsync<Row>('SELECT * FROM transactions WHERE space_id = ? AND transfer_group_id = ?',[spaceId,id]);
        for(const member of members) if(member.id!==id){
          const child=await this.rowToTx(keys,member);
          previous.push(child);
          await deleteTxRow(db,spaceId,child.id);
        }
      }
      const [parent,...children]=transferRows(merged,undefined,previous);
      const row=await this.buildRow(keys,spaceId,parent,num(existing,'created_at_ms')??this.now());
      const excluded=['id','space_id','created_at_ms'];
      await db.runAsync(updateSql('transactions',TX_COLUMNS,excluded,['id','space_id']),
        updateValues(TX_COLUMNS,excluded,row,[id,spaceId]));
      if(parent.splits?.length) await this.writeSplits(db,keys,spaceId,id,parent.splits);
      else await db.runAsync('DELETE FROM transaction_splits WHERE space_id = ? AND tx_id = ?',[spaceId,id]);
      for(const child of children) await this.insertOne(db,keys,spaceId,child);
    });
  }

  async remove(spaceId: SpaceId, id: string): Promise<void> {
    const keys=await this.keys(spaceId);
    await withTransaction(this.db,async db=>{
      const row=await db.getFirstAsync<Row>('SELECT * FROM transactions WHERE space_id = ? AND id = ?',[spaceId,id]);
      if(!row) return;
      await assertRowMac(keys,'transactions',macTransaction(row));
      if(!row.transfer_group_id) return deleteTxRow(db,spaceId,id);
      const members=await db.getAllAsync<Row>('SELECT * FROM transactions WHERE space_id = ? AND transfer_group_id = ?',[spaceId,row.transfer_group_id]);
      for(const member of members){
        await assertRowMac(keys,'transactions',macTransaction(member));
        await deleteTxRow(db,spaceId,String(member.id));
      }
    });
  }

  /**
   * كتابة صف حركة **كما هو** (M3 — الدفتر الصفّي).
   *
   * بعكس `insert`/`update` لا يُعاد توليد صفوف مجموعة التحويل ولا تُرفض الصفوف
   * المرتبطة: المستدعي (live-ledger) يمرّر الحالة الكاملة للحركة ومجموعتها في
   * فرق واحد، فيجب أن يُكتب كل صف بمعرّفه وبصمته بلا أي اشتقاق إضافي. يعيد
   * استخدام نفس `buildRow` (نفس التشفير وrow MAC) داخل معاملة قائمة.
   */
  async upsertExact(spaceId: SpaceId, tx: Tx): Promise<void> {
    const keys = await this.keys(spaceId);
    const id = assertRowId(tx.id, 'tx.id');
    await withTransaction(this.db, async (db) => {
      const existing = await db.getFirstAsync<Row>(
        'SELECT * FROM transactions WHERE space_id = ? AND id = ?',
        [spaceId, id]
      );
      if (existing) await assertRowMac(keys, 'transactions', macTransaction(existing));
      const createdAt = existing ? num(existing, 'created_at_ms') ?? this.now() : this.now();
      const row = await this.buildRow(keys, spaceId, tx, createdAt);
      if (existing) {
        const excluded = ['id', 'space_id', 'created_at_ms'];
        await db.runAsync(
          updateSql('transactions', TX_COLUMNS, excluded, ['id', 'space_id']),
          updateValues(TX_COLUMNS, excluded, row, [id, spaceId])
        );
        if (tx.splits?.length) await this.writeSplits(db, keys, spaceId, id, tx.splits);
        else await db.runAsync('DELETE FROM transaction_splits WHERE space_id = ? AND tx_id = ?', [spaceId, id]);
        return;
      }
      await db.runAsync(insertSql('transactions', TX_COLUMNS), toValues(TX_COLUMNS, row));
      if (tx.splits?.length) await this.writeSplits(db, keys, spaceId, id, tx.splits);
    });
  }

  /** حذف صف حركة واحد (مع أجزاء تقسيمه) بعد التحقق من بصمته */
  async deleteExact(spaceId: SpaceId, id: string): Promise<void> {
    const keys = await this.keys(spaceId);
    await withTransaction(this.db, async (db) => {
      const row = await db.getFirstAsync<Row>(
        'SELECT * FROM transactions WHERE space_id = ? AND id = ?',
        [spaceId, id]
      );
      if (!row) return;
      await assertRowMac(keys, 'transactions', macTransaction(row));
      await deleteTxRow(db, spaceId, id);
    });
  }

  async listByAccount(spaceId: SpaceId, accountId: string, limit: number): Promise<Tx[]> {
    const keys = await this.keys(spaceId);
    const rows = await this.db.getAllAsync<Record<string, unknown>>(
      `SELECT * FROM transactions
       WHERE space_id = ? AND (account_id = ? OR to_account_id = ?)
       ORDER BY occurred_at_ms DESC, id DESC LIMIT ?`,
      [spaceId, accountId, accountId, Math.max(1, Math.min(limit, 500))]
    );
    const out: Tx[] = [];
    for (const row of rows) out.push(await this.rowToTx(keys, row));
    return out;
  }

  async listByCategoryMonth(
    spaceId: SpaceId,
    categoryId: string,
    month: YearMonth
  ): Promise<Tx[]> {
    const keys = await this.keys(spaceId);
    const rows = await this.db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM transactions WHERE space_id = ? AND category_id = ? AND month_ym = ? ORDER BY occurred_at_ms DESC, id DESC',
      [spaceId, categoryId, month]
    );
    const out: Tx[] = [];
    for (const row of rows) out.push(await this.rowToTx(keys, row));
    return out;
  }

  async count(spaceId: SpaceId): Promise<number> {
    const row = await this.db.getFirstAsync<{ c: number }>(
      'SELECT COUNT(*) AS c FROM transactions WHERE space_id = ?',
      [spaceId]
    );
    return row ? Number(row.c) : 0;
  }
}

/* ==================== Repository: الحسابات ==================== */

class SQLiteAccountRepository implements AccountRepository {
  private readonly db: SqliteHandle;
  private readonly resolveKeys: SpaceKeysResolver;
  private readonly now: () => number;
  private readonly keyCache = new Map<string, Promise<SpaceCryptoKeys>>();

  constructor(db: SqliteHandle, resolveKeys: SpaceKeysResolver, now: () => number) {
    this.db = db;
    this.resolveKeys = resolveKeys;
    this.now = now;
  }

  private keys(spaceId: string): Promise<SpaceCryptoKeys> {
    let pending = this.keyCache.get(spaceId);
    if (!pending) {
      pending = this.resolveKeys(spaceId);
      this.keyCache.set(spaceId, pending);
    }
    return pending;
  }

  private async buildRow(
    keys: SpaceCryptoKeys,
    spaceId: string,
    account: Account,
    createdAtMs: number
  ): Promise<Row> {
    const id = assertRowId(account.id, 'account.id');
    const nameEnc = await encryptField(keys, account.name, {
      table: 'accounts',
      column: 'name_enc',
      rowId: id,
    });
    const opening = assertNonNegativeMinor(account.opening, 'account.opening');
    const openingEnc = await encryptField(keys, opening, {
      table: 'accounts',
      column: 'opening_enc',
      rowId: id,
    });
    const timestamp = this.now();
    const row: Row = {
      id,
      space_id: spaceId,
      name_enc: nameEnc,
      name_norm: normalizeSearch(account.name),
      kind: account.kind,
      currency: assertCurrency(account.currency),
      opening_enc: openingEnc,
      opening_sort_minor: opening,
      archived: account.archived ? 1 : 0,
      created_at_ms: createdAtMs,
      updated_at_ms: timestamp,
    };
    row.row_mac = await computeRowMac(keys, 'accounts', row);
    return row;
  }

  private async rowToAccount(
    keys: SpaceCryptoKeys,
    row: Record<string, unknown>
  ): Promise<Account> {
    await assertRowMac(keys, 'accounts', row);
    const id = assertRowId(str(row, 'id'), 'account.id');
    const name = await decryptField<string>(keys, str(row, 'name_enc') ?? '', {
      table: 'accounts',
      column: 'name_enc',
      rowId: id,
    });
    const opening = await decryptField<number>(keys, str(row, 'opening_enc') ?? '', {
      table: 'accounts',
      column: 'opening_enc',
      rowId: id,
    });
    assertNonNegativeMinor(opening, 'account.opening');
    const kindRaw = str(row, 'kind');
    const account: Account = {
      id,
      name,
      kind: kindRaw === 'bank' ? 'bank' : kindRaw === 'wallet' ? 'wallet' : 'cash',
      currency: assertCurrency(str(row, 'currency')),
      opening,
    };
    if (flag(row, 'archived')) account.archived = true;
    return account;
  }

  async list(spaceId: SpaceId, opts?: { includeArchived?: boolean }): Promise<Account[]> {
    const keys = await this.keys(spaceId);
    const includeArchived = opts?.includeArchived === true;
    const sql = includeArchived
      ? 'SELECT * FROM accounts WHERE space_id = ? ORDER BY created_at_ms ASC, id ASC'
      : 'SELECT * FROM accounts WHERE space_id = ? AND archived = 0 ORDER BY created_at_ms ASC, id ASC';
    const rows = await this.db.getAllAsync<Record<string, unknown>>(sql, [spaceId]);
    const out: Account[] = [];
    for (const row of rows) out.push(await this.rowToAccount(keys, row));
    return out;
  }

  async getById(spaceId: SpaceId, id: string): Promise<Account | null> {
    const keys = await this.keys(spaceId);
    const row = await this.db.getFirstAsync<Record<string, unknown>>(
      'SELECT * FROM accounts WHERE space_id = ? AND id = ?',
      [spaceId, id]
    );
    if (!row) return null;
    return this.rowToAccount(keys, row);
  }

  async insert(spaceId: SpaceId, account: Account): Promise<void> {
    const keys = await this.keys(spaceId);
    const row = await this.buildRow(keys, spaceId, account, this.now());
    await withTransaction(this.db, async (db) => {
      await db.runAsync(insertSql('accounts', ACCOUNT_COLUMNS), toValues(ACCOUNT_COLUMNS, row));
    });
  }

  async update(spaceId: SpaceId, id: string, patch: Partial<Account>): Promise<void> {
    const keys = await this.keys(spaceId);
    const existing = await this.db.getFirstAsync<Record<string, unknown>>(
      'SELECT * FROM accounts WHERE space_id = ? AND id = ?',
      [spaceId, id]
    );
    if (!existing) throw new RepositoryNotFoundError('accounts', id);
    const current = await this.rowToAccount(keys, existing);
    const merged = mergePatch(current, { ...patch, id: current.id });
    const row = await this.buildRow(keys, spaceId, merged, num(existing, 'created_at_ms') ?? this.now());
    await withTransaction(this.db, async (db) => {
      await db.runAsync(
        updateSql('accounts', ACCOUNT_COLUMNS, ['id', 'space_id', 'created_at_ms'], ['id', 'space_id']),
        updateValues(ACCOUNT_COLUMNS, ['id', 'space_id', 'created_at_ms'], row, [id, spaceId])
      );
    });
  }

  async archive(spaceId: SpaceId, id: string, archived: boolean): Promise<void> {
    await this.update(spaceId, id, { archived });
  }

  /**
   * حذف حساب مع كل حركاته: قيد FK هو RESTRICT، فالحذف الصريح هو المسار الوحيد.
   * تُحذف أجزاء التقسيم أولاً ثم الحركات ثم الحساب داخل معاملة واحدة.
   */
  async removeWithCascade(spaceId: SpaceId, id: string): Promise<void> {
    const keys=await this.keys(spaceId);
    await withTransaction(this.db, async db=>{
      const rows=await db.getAllAsync<Row>(
        'SELECT * FROM transactions WHERE space_id = ? AND (account_id = ? OR to_account_id = ?)',[spaceId,id,id]);
      const ids=new Set<string>();
      for(const row of rows){
        await assertRowMac(keys,'transactions',macTransaction(row));
        ids.add(String(row.id));
        if(row.kind==='transfer' && row.transfer_group_id){
          const group=await db.getAllAsync<Row>('SELECT * FROM transactions WHERE space_id = ? AND transfer_group_id = ?',[spaceId,row.transfer_group_id]);
          for(const child of group){
            await assertRowMac(keys,'transactions',macTransaction(child));
            ids.add(String(child.id));
          }
        }
      }
      for(const txId of ids) await deleteTxRow(db,spaceId,txId);
      await db.runAsync('DELETE FROM accounts WHERE space_id = ? AND id = ?', [spaceId,id]);
    });
  }

  async recomputeBalanceMinor(spaceId: SpaceId, accountId: string): Promise<bigint> {
    const account = await this.getById(spaceId, accountId);
    if (!account) throw new RepositoryNotFoundError('accounts', accountId);
    let balance = BigInt(assertNonNegativeMinor(account.opening, 'account.opening'));

    const rows = await this.db.getAllAsync<Record<string, unknown>>(
      `SELECT *
       FROM transactions WHERE space_id = ? AND (account_id = ? OR to_account_id = ?)`,
      [spaceId, accountId, accountId]
    );

    const keys=await this.keys(spaceId);
    for (const row of rows) {
      await assertRowMac(keys,'transactions',macTransaction(row));
      if(row.affects_balance===0) continue;
      const kind = str(row, 'kind');
      const currency = row.currency;
      const amount = num(row, 'amount_sort_minor') ?? 0;
      const isSource = str(row, 'account_id') === accountId;
      if (isSource && currency === account.currency) {
        const minor = BigInt(assertMoneyMinor(amount, 'tx.amount'));
        if (kind === 'income') balance += minor;
        else balance -= minor; // expense أو transfer صادر
      }
      const isTarget = str(row, 'to_account_id') === accountId;
      if (isTarget && kind === 'transfer') {
        const incoming = num(row, 'to_amount_sort_minor');
        if (incoming !== null) {
          balance += BigInt(assertMoneyMinor(incoming, 'tx.toAmount'));
        }
      }
    }
    return balance;
  }
}

/* ==================== Repository: الديون ==================== */

class SQLiteDebtRepository implements DebtRepository {
  private readonly db: SqliteHandle;
  private readonly resolveKeys: SpaceKeysResolver;
  private readonly now: () => number;
  private readonly keyCache = new Map<string, Promise<SpaceCryptoKeys>>();

  constructor(db: SqliteHandle, resolveKeys: SpaceKeysResolver, now: () => number) {
    this.db = db;
    this.resolveKeys = resolveKeys;
    this.now = now;
  }

  private keys(spaceId: string): Promise<SpaceCryptoKeys> {
    let pending = this.keyCache.get(spaceId);
    if (!pending) {
      pending = this.resolveKeys(spaceId);
      this.keyCache.set(spaceId, pending);
    }
    return pending;
  }

  private async buildRow(
    keys: SpaceCryptoKeys,
    spaceId: string,
    debt: Debt,
    createdAtMs: number
  ): Promise<Row> {
    const id = assertRowId(debt.id, 'debt.id');
    const amount = assertMoneyMinor(debt.amount, 'debt.amount');
    const paid = assertNonNegativeMinor(debt.paid ?? 0, 'debt.paid');
    if (paid > amount) throw new DebtPaymentError(id, 'paid-above-amount');

    const timestamp = this.now();
    const row: Row = {
      id,
      space_id: spaceId,
      direction: debt.direction === 'owing' ? 'owing' : 'owed',
      party_enc: await encryptField(keys, debt.person, {
        table: 'debts',
        column: 'party_enc',
        rowId: id,
      }),
      party_norm: normalizeSearch(debt.person),
      amount_enc: await encryptField(keys, amount, {
        table: 'debts',
        column: 'amount_enc',
        rowId: id,
      }),
      amount_sort_minor: amount,
      paid_enc: await encryptField(keys, paid, {
        table: 'debts',
        column: 'paid_enc',
        rowId: id,
      }),
      paid_sort_minor: paid,
      currency: assertCurrency(debt.currency),
      note_enc: await encryptNullableField(keys, debt.note ?? null, {
        table: 'debts',
        column: 'note_enc',
        rowId: id,
      }),
      note_norm: normalizeSearch(debt.note),
      opened_at_ms: parseTxDate(debt.date).occurredAtMs,
      due_at_ms: parseOptionalDateMs(debt.dueDate),
      reminder_id_enc: await encryptNullableField(keys, debt.reminderId ?? null, {
        table: 'debts',
        column: 'reminder_id_enc',
        rowId: id,
      }),
      archived: debt.archived ? 1 : 0,
      created_at_ms: createdAtMs,
      updated_at_ms: timestamp,
    };
    row.row_mac = await computeRowMac(keys, 'debts', row);
    return row;
  }

  private async rowToDebt(keys: SpaceCryptoKeys, row: Record<string, unknown>): Promise<Debt> {
    await assertRowMac(keys, 'debts', row);
    const id = assertRowId(str(row, 'id'), 'debt.id');
    const direction: DebtDirection = str(row, 'direction') === 'owing' ? 'owing' : 'owed';
    const amount = await decryptField<number>(keys, str(row, 'amount_enc') ?? '', {
      table: 'debts',
      column: 'amount_enc',
      rowId: id,
    });
    const paid = await decryptField<number>(keys, str(row, 'paid_enc') ?? '', {
      table: 'debts',
      column: 'paid_enc',
      rowId: id,
    });
    assertMoneyMinor(amount, 'debt.amount');
    assertNonNegativeMinor(paid, 'debt.paid');
    const person = await decryptField<string>(keys, str(row, 'party_enc') ?? '', {
      table: 'debts',
      column: 'party_enc',
      rowId: id,
    });
    const note = await decryptNullableField<string>(keys, str(row, 'note_enc'), {
      table: 'debts',
      column: 'note_enc',
      rowId: id,
    });
    const reminderId = await decryptNullableField<string>(keys, str(row, 'reminder_id_enc'), {
      table: 'debts',
      column: 'reminder_id_enc',
      rowId: id,
    });
    const openedAt = num(row, 'opened_at_ms') ?? 0;
    const dueAt = num(row, 'due_at_ms');
    const debt: Debt = {
      id,
      direction,
      person,
      amount,
      paid,
      currency: assertCurrency(str(row, 'currency')),
      date: isoFromMs(openedAt),
    };
    if (note) debt.note = note;
    if (dueAt !== null) debt.dueDate = isoFromMs(dueAt);
    if (reminderId) debt.reminderId = reminderId;
    if (flag(row, 'archived')) debt.archived = true;
    return debt;
  }

  async list(
    spaceId: SpaceId,
    opts?: { archived?: boolean; direction?: DebtDirection }
  ): Promise<Debt[]> {
    const keys = await this.keys(spaceId);
    const where = new WhereSet();
    where.add('space_id = ?', spaceId);
    if (typeof opts?.archived === 'boolean') where.add('archived = ?', opts.archived ? 1 : 0);
    if (opts?.direction) where.add('direction = ?', opts.direction);
    const rows = await this.db.getAllAsync<Record<string, unknown>>(
      `SELECT * FROM debts ${where.sql} ORDER BY opened_at_ms DESC, id DESC`,
      where.values
    );
    const out: Debt[] = [];
    for (const row of rows) out.push(await this.rowToDebt(keys, row));
    return out;
  }

  async getById(spaceId: SpaceId, id: string): Promise<Debt | null> {
    const keys = await this.keys(spaceId);
    const row = await this.db.getFirstAsync<Record<string, unknown>>(
      'SELECT * FROM debts WHERE space_id = ? AND id = ?',
      [spaceId, id]
    );
    if (!row) return null;
    return this.rowToDebt(keys, row);
  }

  async insert(spaceId: SpaceId, debt: Debt): Promise<void> {
    const keys = await this.keys(spaceId);
    const row = await this.buildRow(keys, spaceId, debt, this.now());
    await withTransaction(this.db, async (db) => {
      await db.runAsync(insertSql('debts', DEBT_COLUMNS), toValues(DEBT_COLUMNS, row));
    });
  }

  async update(spaceId: SpaceId, id: string, patch: Partial<Debt>): Promise<void> {
    const keys = await this.keys(spaceId);
    const existing = await this.db.getFirstAsync<Record<string, unknown>>(
      'SELECT * FROM debts WHERE space_id = ? AND id = ?',
      [spaceId, id]
    );
    if (!existing) throw new RepositoryNotFoundError('debts', id);
    const current = await this.rowToDebt(keys, existing);
    const merged = mergePatch(current, { ...patch, id: current.id });
    const row = await this.buildRow(keys, spaceId, merged, num(existing, 'created_at_ms') ?? this.now());
    await withTransaction(this.db, async (db) => {
      await db.runAsync(
        updateSql('debts', DEBT_COLUMNS, ['id', 'space_id', 'created_at_ms'], ['id', 'space_id']),
        updateValues(DEBT_COLUMNS, ['id', 'space_id', 'created_at_ms'], row, [id, spaceId])
      );
    });
  }

  async archive(spaceId: SpaceId, id: string, archived: boolean): Promise<void> {
    await this.update(spaceId, id, { archived });
  }

  async remove(spaceId: SpaceId, id: string): Promise<void> {
    await withTransaction(this.db, async (db) => {
      await db.runAsync('DELETE FROM debt_payments WHERE space_id = ? AND debt_id = ?', [spaceId, id]);
      await db.runAsync('DELETE FROM debts WHERE space_id = ? AND id = ?', [spaceId, id]);
    });
  }

  async addPayment(spaceId: SpaceId, debtId: string, payment: DebtPaymentInput): Promise<void> {
    const keys = await this.keys(spaceId);
    const debt = await this.getById(spaceId, debtId);
    if (!debt) throw new RepositoryNotFoundError('debts', debtId);
    if (payment.currency !== debt.currency) throw new DebtPaymentError(debtId, 'currency-mismatch');
    const amount = assertMoneyMinor(payment.amount, 'payment.amount');
    if (amount <= 0) throw new DebtPaymentError(debtId, 'non-positive');
    const nextPaid = debt.paid + amount;
    if (nextPaid > debt.amount) throw new DebtPaymentError(debtId, 'paid-above-amount');

    const paymentId = assertRowId(payment.id, 'payment.id');
    const timestamp = this.now();
    const row: Row = {
      id: paymentId,
      debt_id: debtId,
      space_id: spaceId,
      amount_enc: await encryptField(keys, amount, {
        table: 'debt_payments',
        column: 'amount_enc',
        rowId: paymentId,
      }),
      amount_sort_minor: amount,
      currency: assertCurrency(payment.currency),
      paid_at_ms: parseTxDate(payment.paidAt).occurredAtMs,
      note_enc: await encryptNullableField(keys, payment.note ?? null, {
        table: 'debt_payments',
        column: 'note_enc',
        rowId: paymentId,
      }),
      created_at_ms: timestamp,
      updated_at_ms: timestamp,
    };
    row.row_mac = await computeRowMac(keys, 'debt_payments', row);

    await withTransaction(this.db, async (db) => {
      await db.runAsync(
        insertSql('debt_payments', DEBT_PAYMENT_COLUMNS),
        toValues(DEBT_PAYMENT_COLUMNS, row)
      );
    });
    // تحديث المسدَّد يمر من `update` (يعيد بناء البصمة) — داخل معاملة مستقلة صغيرة
    await this.update(spaceId, debtId, { paid: nextPaid });
  }

  async listPayments(spaceId: SpaceId, debtId: string): Promise<DebtPayment[]> {
    const keys = await this.keys(spaceId);
    const rows = await this.db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM debt_payments WHERE space_id = ? AND debt_id = ? ORDER BY paid_at_ms DESC',
      [spaceId, debtId]
    );
    const out: DebtPayment[] = [];
    for (const row of rows) {
      await assertRowMac(keys, 'debt_payments', row);
      const id = assertRowId(str(row, 'id'), 'payment.id');
      const amount = await decryptField<number>(keys, str(row, 'amount_enc') ?? '', {
        table: 'debt_payments',
        column: 'amount_enc',
        rowId: id,
      });
      assertMoneyMinor(amount, 'payment.amount');
      const note = await decryptNullableField<string>(keys, str(row, 'note_enc'), {
        table: 'debt_payments',
        column: 'note_enc',
        rowId: id,
      });
      const payment: DebtPayment = {
        id,
        debtId,
        amount,
        currency: assertCurrency(str(row, 'currency')),
        paidAt: isoFromMs(num(row, 'paid_at_ms') ?? 0),
      };
      if (note) payment.note = note;
      out.push(payment);
    }
    return out;
  }
}

/* ==================== Repository: الموازنات/التصنيفات/الأهداف ==================== */

class SQLiteBudgetGoalRepository implements BudgetGoalRepository {
  private readonly db: SqliteHandle;
  private readonly resolveKeys: SpaceKeysResolver;
  private readonly now: () => number;
  private readonly keyCache = new Map<string, Promise<SpaceCryptoKeys>>();

  constructor(db: SqliteHandle, resolveKeys: SpaceKeysResolver, now: () => number) {
    this.db = db;
    this.resolveKeys = resolveKeys;
    this.now = now;
  }

  private keys(spaceId: string): Promise<SpaceCryptoKeys> {
    let pending = this.keyCache.get(spaceId);
    if (!pending) {
      pending = this.resolveKeys(spaceId);
      this.keyCache.set(spaceId, pending);
    }
    return pending;
  }

  /* ---------- التصنيفات ---------- */

  private async categoryRow(
    keys: SpaceCryptoKeys,
    spaceId: string,
    category: Category,
    createdAtMs: number
  ): Promise<Row> {
    const id = assertRowId(category.id, 'category.id');
    const timestamp = this.now();
    const row: Row = {
      id,
      space_id: spaceId,
      name_enc: await encryptField(keys, category.name, {
        table: 'categories',
        column: 'name_enc',
        rowId: id,
      }),
      name_norm: normalizeSearch(category.name),
      kind: category.kind === 'income' ? 'income' : 'expense',
      color: category.color || '#317058',
      emoji_enc: await encryptField(keys, category.emoji ?? '', {
        table: 'categories',
        column: 'emoji_enc',
        rowId: id,
      }),
      sort_order: 0,
      created_at_ms: createdAtMs,
      updated_at_ms: timestamp,
    };
    row.row_mac = await computeRowMac(keys, 'categories', row);
    return row;
  }

  private async categoryFrom(
    keys: SpaceCryptoKeys,
    row: Record<string, unknown>
  ): Promise<Category> {
    await assertRowMac(keys, 'categories', row);
    const id = assertRowId(str(row, 'id'), 'category.id');
    const name = await decryptField<string>(keys, str(row, 'name_enc') ?? '', {
      table: 'categories',
      column: 'name_enc',
      rowId: id,
    });
    const emoji = await decryptNullableField<string>(keys, str(row, 'emoji_enc'), {
      table: 'categories',
      column: 'emoji_enc',
      rowId: id,
    });
    return {
      id,
      name,
      kind: str(row, 'kind') === 'income' ? 'income' : 'expense',
      color: str(row, 'color') ?? '#317058',
      emoji: emoji ?? '',
    };
  }

  async listCategories(spaceId: SpaceId): Promise<Category[]> {
    const keys = await this.keys(spaceId);
    const rows = await this.db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM categories WHERE space_id = ? ORDER BY kind ASC, sort_order ASC, name_norm ASC',
      [spaceId]
    );
    const out: Category[] = [];
    for (const row of rows) out.push(await this.categoryFrom(keys, row));
    return out;
  }

  async upsertCategory(spaceId: SpaceId, category: Category): Promise<void> {
    const keys = await this.keys(spaceId);
    const existing = await this.db.getFirstAsync<Record<string, unknown>>(
      'SELECT * FROM categories WHERE space_id = ? AND id = ?',
      [spaceId, category.id]
    );
    const row = await this.categoryRow(
      keys,
      spaceId,
      category,
      existing ? num(existing, 'created_at_ms') ?? this.now() : this.now()
    );
    await withTransaction(this.db, async (db) => {
      if (existing) {
        await db.runAsync(
          updateSql(
            'categories',
            CATEGORY_COLUMNS,
            ['id', 'space_id', 'created_at_ms'],
            ['id', 'space_id']
          ),
          updateValues(CATEGORY_COLUMNS, ['id', 'space_id', 'created_at_ms'], row, [
            category.id,
            spaceId,
          ])
        );
        return;
      }
      await db.runAsync(insertSql('categories', CATEGORY_COLUMNS), toValues(CATEGORY_COLUMNS, row));
    });
  }

  async removeCategory(spaceId: SpaceId, id: string): Promise<void> {
    await withTransaction(this.db, async (db) => {
      await db.runAsync('DELETE FROM categories WHERE space_id = ? AND id = ?', [spaceId, id]);
    });
  }

  /* ---------- الموازنات ---------- */

  private async budgetRow(
    keys: SpaceCryptoKeys,
    spaceId: string,
    budget: Budget,
    createdAtMs: number
  ): Promise<Row> {
    const id = assertRowId(budget.id, 'budget.id');
    const cap = assertNonNegativeMinor(budget.capMinor, 'budget.capMinor');
    if (!/^\d{4}-\d{2}$/.test(budget.month)) {
      throw new InvalidRowDataError('budget.month', 'expected-yyyy-mm');
    }
    const timestamp = this.now();
    const row: Row = {
      id,
      space_id: spaceId,
      category_id: assertRowId(budget.categoryId, 'budget.categoryId'),
      cap_enc: await encryptField(keys, cap, {
        table: 'budgets',
        column: 'cap_enc',
        rowId: id,
      }),
      cap_sort_minor: cap,
      month_ym: budget.month,
      created_at_ms: createdAtMs,
      updated_at_ms: timestamp,
    };
    row.row_mac = await computeRowMac(keys, 'budgets', row);
    return row;
  }

  private async budgetFrom(keys: SpaceCryptoKeys, row: Record<string, unknown>): Promise<Budget> {
    await assertRowMac(keys, 'budgets', row);
    const id = assertRowId(str(row, 'id'), 'budget.id');
    const cap = await decryptField<number>(keys, str(row, 'cap_enc') ?? '', {
      table: 'budgets',
      column: 'cap_enc',
      rowId: id,
    });
    assertNonNegativeMinor(cap, 'budget.capMinor');
    return {
      id,
      categoryId: assertRowId(str(row, 'category_id'), 'budget.categoryId'),
      capMinor: cap,
      month: str(row, 'month_ym') ?? '',
    };
  }

  async listBudgets(spaceId: SpaceId, month?: YearMonth): Promise<Budget[]> {
    const keys = await this.keys(spaceId);
    const where = new WhereSet();
    where.add('space_id = ?', spaceId);
    if (month) where.add('month_ym = ?', month);
    const rows = await this.db.getAllAsync<Record<string, unknown>>(
      `SELECT * FROM budgets ${where.sql} ORDER BY month_ym ASC, id ASC`,
      where.values
    );
    const out: Budget[] = [];
    for (const row of rows) out.push(await this.budgetFrom(keys, row));
    return out;
  }

  async upsertBudget(spaceId: SpaceId, budget: Budget): Promise<void> {
    const keys = await this.keys(spaceId);
    const existing = await this.db.getFirstAsync<Record<string, unknown>>(
      'SELECT * FROM budgets WHERE space_id = ? AND id = ?',
      [spaceId, budget.id]
    );
    const row = await this.budgetRow(
      keys,
      spaceId,
      budget,
      existing ? num(existing, 'created_at_ms') ?? this.now() : this.now()
    );
    await withTransaction(this.db, async (db) => {
      if (existing) {
        await db.runAsync(
          updateSql('budgets', BUDGET_COLUMNS, ['id', 'space_id', 'created_at_ms'], ['id', 'space_id']),
          updateValues(BUDGET_COLUMNS, ['id', 'space_id', 'created_at_ms'], row, [budget.id, spaceId])
        );
        return;
      }
      await db.runAsync(insertSql('budgets', BUDGET_COLUMNS), toValues(BUDGET_COLUMNS, row));
    });
  }

  async removeBudget(spaceId: SpaceId, id: string): Promise<void> {
    await withTransaction(this.db, async (db) => {
      await db.runAsync('DELETE FROM budgets WHERE space_id = ? AND id = ?', [spaceId, id]);
    });
  }

  /* ---------- الأهداف ---------- */

  private async goalRow(
    keys: SpaceCryptoKeys,
    spaceId: string,
    goal: Goal,
    createdAtMs: number
  ): Promise<Row> {
    const id = assertRowId(goal.id, 'goal.id');
    const target = assertMoneyMinor(goal.target, 'goal.target');
    const saved = assertNonNegativeMinor(goal.saved ?? 0, 'goal.saved');
    const timestamp = this.now();
    const row: Row = {
      id,
      space_id: spaceId,
      title_enc: await encryptField(keys, goal.name, {
        table: 'goals',
        column: 'title_enc',
        rowId: id,
      }),
      title_norm: normalizeSearch(goal.name),
      target_enc: await encryptField(keys, target, {
        table: 'goals',
        column: 'target_enc',
        rowId: id,
      }),
      target_sort_minor: target,
      saved_enc: await encryptField(keys, saved, {
        table: 'goals',
        column: 'saved_enc',
        rowId: id,
      }),
      saved_sort_minor: saved,
      currency: assertCurrency(goal.currency),
      note_enc: await encryptNullableField(keys, goal.note ?? null, {
        table: 'goals',
        column: 'note_enc',
        rowId: id,
      }),
      note_norm: normalizeSearch(goal.note),
      due_at_ms: null,
      archived: 0,
      created_at_ms: createdAtMs,
      updated_at_ms: timestamp,
    };
    row.row_mac = await computeRowMac(keys, 'goals', row);
    return row;
  }

  private async goalFrom(keys: SpaceCryptoKeys, row: Record<string, unknown>): Promise<Goal> {
    await assertRowMac(keys, 'goals', row);
    const id = assertRowId(str(row, 'id'), 'goal.id');
    const name = await decryptField<string>(keys, str(row, 'title_enc') ?? '', {
      table: 'goals',
      column: 'title_enc',
      rowId: id,
    });
    const target = await decryptField<number>(keys, str(row, 'target_enc') ?? '', {
      table: 'goals',
      column: 'target_enc',
      rowId: id,
    });
    const saved = await decryptField<number>(keys, str(row, 'saved_enc') ?? '', {
      table: 'goals',
      column: 'saved_enc',
      rowId: id,
    });
    assertMoneyMinor(target, 'goal.target');
    assertNonNegativeMinor(saved, 'goal.saved');
    const note = await decryptNullableField<string>(keys, str(row, 'note_enc'), {
      table: 'goals',
      column: 'note_enc',
      rowId: id,
    });
    const goal: Goal = {
      id,
      name,
      target,
      saved,
      currency: assertCurrency(str(row, 'currency')),
    };
    if (note) goal.note = note;
    return goal;
  }

  async listGoals(spaceId: SpaceId): Promise<Goal[]> {
    const keys = await this.keys(spaceId);
    const rows = await this.db.getAllAsync<Record<string, unknown>>(
      'SELECT * FROM goals WHERE space_id = ? AND archived = 0 ORDER BY created_at_ms ASC, id ASC',
      [spaceId]
    );
    const out: Goal[] = [];
    for (const row of rows) out.push(await this.goalFrom(keys, row));
    return out;
  }

  async getGoal(spaceId: SpaceId, id: string): Promise<Goal | null> {
    const keys = await this.keys(spaceId);
    const row = await this.db.getFirstAsync<Record<string, unknown>>(
      'SELECT * FROM goals WHERE space_id = ? AND id = ?',
      [spaceId, id]
    );
    if (!row) return null;
    return this.goalFrom(keys, row);
  }

  async insertGoal(spaceId: SpaceId, goal: Goal): Promise<void> {
    const keys = await this.keys(spaceId);
    const row = await this.goalRow(keys, spaceId, goal, this.now());
    await withTransaction(this.db, async (db) => {
      await db.runAsync(insertSql('goals', GOAL_COLUMNS), toValues(GOAL_COLUMNS, row));
    });
  }

  async updateGoal(spaceId: SpaceId, id: string, patch: Partial<Goal>): Promise<void> {
    const keys = await this.keys(spaceId);
    const existing = await this.db.getFirstAsync<Record<string, unknown>>(
      'SELECT * FROM goals WHERE space_id = ? AND id = ?',
      [spaceId, id]
    );
    if (!existing) throw new RepositoryNotFoundError('goals', id);
    const current = await this.goalFrom(keys, existing);
    const merged = mergePatch(current, { ...patch, id: current.id });
    const row = await this.goalRow(
      keys,
      spaceId,
      merged,
      num(existing, 'created_at_ms') ?? this.now()
    );
    await withTransaction(this.db, async (db) => {
      await db.runAsync(
        updateSql('goals', GOAL_COLUMNS, ['id', 'space_id', 'created_at_ms'], ['id', 'space_id']),
        updateValues(GOAL_COLUMNS, ['id', 'space_id', 'created_at_ms'], row, [id, spaceId])
      );
    });
  }

  async removeGoal(spaceId: SpaceId, id: string): Promise<void> {
    await withTransaction(this.db, async (db) => {
      await db.runAsync('DELETE FROM goals WHERE space_id = ? AND id = ?', [spaceId, id]);
    });
  }
}

/* ==================== Adapter: الإعدادات وأسعار الصرف ==================== */

class SQLiteExchangeRateAdapter implements ExchangeRateAdapter {
  private readonly db: SqliteHandle;
  private readonly resolveKeys: SpaceKeysResolver;
  private readonly now: () => number;
  private readonly keyCache = new Map<string, Promise<SpaceCryptoKeys>>();

  constructor(db: SqliteHandle, resolveKeys: SpaceKeysResolver, now: () => number) {
    this.db = db;
    this.resolveKeys = resolveKeys;
    this.now = now;
  }

  private keys(spaceId: string): Promise<SpaceCryptoKeys> {
    let pending = this.keyCache.get(spaceId);
    if (!pending) {
      pending = this.resolveKeys(spaceId);
      this.keyCache.set(spaceId, pending);
    }
    return pending;
  }

  private async readEnvelope(keys: SpaceCryptoKeys, spaceId: string): Promise<SettingsEnvelope> {
    const row = await this.db.getFirstAsync<Record<string, unknown>>(
      'SELECT * FROM app_settings WHERE space_id = ?',
      [spaceId]
    );
    if (!row) return { settings: defaultSqliteSettings(), recurring: [] };
    await assertRowMac(keys, 'app_settings', row);
    const decoded = await decryptField<unknown>(keys, str(row, 'settings_enc') ?? '', {
      table: 'app_settings',
      column: 'settings_enc',
      rowId: spaceId,
    });
    return readEnvelope(decoded);
  }

  private async writeEnvelope(
    keys: SpaceCryptoKeys,
    spaceId: string,
    envelope: SettingsEnvelope
  ): Promise<void> {
    const timestamp = this.now();
    const row: Row = {
      space_id: spaceId,
      settings_enc: await encryptField(keys, envelope, {
        table: 'app_settings',
        column: 'settings_enc',
        rowId: spaceId,
      }),
      base_currency: assertCurrency(envelope.settings.baseCurrency ?? 'SYP', 'settings.baseCurrency'),
      preferred_market: envelope.settings.preferredMarket === 'official' ? 'official' : 'parallel',
      hide_amounts: envelope.settings.hideAmounts === true ? 1 : 0,
      updated_at_ms: timestamp,
    };
    row.row_mac = await computeRowMac(keys, 'app_settings', row);

    const existing = await this.db.getFirstAsync<{ space_id: string }>(
      'SELECT space_id FROM app_settings WHERE space_id = ?',
      [spaceId]
    );
    await withTransaction(this.db, async (db) => {
      if (existing) {
        await db.runAsync(
          updateSql('app_settings', SETTINGS_COLUMNS, ['space_id'], ['space_id']),
          updateValues(SETTINGS_COLUMNS, ['space_id'], row, [spaceId])
        );
        return;
      }
      await db.runAsync(insertSql('app_settings', SETTINGS_COLUMNS), toValues(SETTINGS_COLUMNS, row));
    });
  }

  async getSettings(spaceId: SpaceId): Promise<Settings> {
    const keys = await this.keys(spaceId);
    const envelope = await this.readEnvelope(keys, spaceId);
    return envelope.settings;
  }

  async updateSettings(spaceId: SpaceId, patch: Partial<Settings>): Promise<void> {
    const keys = await this.keys(spaceId);
    const envelope = await this.readEnvelope(keys, spaceId);
    envelope.settings = { ...envelope.settings, ...patch };
    await this.writeEnvelope(keys, spaceId, envelope);
  }

  /**
   * استبدال الإعدادات كاملةً (M3 — الدفتر الصفّي): لا دمج ولا حقول افتراضية
   * متبقية من القراءة السابقة، فيبقى التطابق مع المصدر دقيقاً حتى عند حذف مفتاح.
   */
  async replaceSettings(spaceId: SpaceId, settings: Settings): Promise<void> {
    const keys = await this.keys(spaceId);
    const envelope = await this.readEnvelope(keys, spaceId);
    envelope.settings = settings;
    await this.writeEnvelope(keys, spaceId, envelope);
  }

  /** يقرأ قواعد الحركات المتكررة المحفوظة داخل مغلّف الإعدادات */
  async getRecurringRules(spaceId: SpaceId): Promise<RecurringRule[]> {
    const keys = await this.keys(spaceId);
    const envelope = await this.readEnvelope(keys, spaceId);
    return envelope.recurring;
  }

  /** يستبدل قواعد الحركات المتكررة (داخل نفس الحقل المشفّر) */
  async setRecurringRules(spaceId: SpaceId, rules: RecurringRule[]): Promise<void> {
    const keys = await this.keys(spaceId);
    const envelope = await this.readEnvelope(keys, spaceId);
    envelope.recurring = rules;
    await this.writeEnvelope(keys, spaceId, envelope);
  }

  private rateId(spaceId: string, point: RatePoint): string {
    return `rh-${spaceId}-${point.currency}-${point.market}-${point.day}`;
  }

  private async rateRow(
    keys: SpaceCryptoKeys,
    spaceId: string,
    point: RatePoint,
    createdAtMs: number
  ): Promise<Row> {
    const id = this.rateId(spaceId, point);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(point.day)) {
      throw new InvalidRowDataError('rate.day', 'expected-yyyy-mm-dd');
    }
    const buy = assertRateValue(point.buy, 'rate.buy');
    const sell = assertRateValue(point.sell, 'rate.sell');
    const timestamp = this.now();
    const row: Row = {
      id,
      space_id: spaceId,
      day_ymd: point.day,
      currency: assertCurrency(point.currency),
      market: point.market === 'official' ? 'official' : 'parallel',
      buy_enc: await encryptField(keys, buy, {
        table: 'rate_history',
        column: 'buy_enc',
        rowId: id,
      }),
      buy_sort_minor: buy,
      sell_enc: await encryptField(keys, sell, {
        table: 'rate_history',
        column: 'sell_enc',
        rowId: id,
      }),
      sell_sort_minor: sell,
      source_enc: await encryptNullableField(keys, point.source ?? null, {
        table: 'rate_history',
        column: 'source_enc',
        rowId: id,
      }),
      captured_at_ms: parseTxDate(point.at).occurredAtMs,
      created_at_ms: createdAtMs,
      updated_at_ms: timestamp,
    };
    row.row_mac = await computeRowMac(keys, 'rate_history', row);
    return row;
  }

  private async rateFrom(keys: SpaceCryptoKeys, row: Record<string, unknown>): Promise<RatePoint> {
    await assertRowMac(keys, 'rate_history', row);
    const id = assertRowId(str(row, 'id'), 'rate.id');
    const buy = await decryptField<number>(keys, str(row, 'buy_enc') ?? '', {
      table: 'rate_history',
      column: 'buy_enc',
      rowId: id,
    });
    const sell = await decryptField<number>(keys, str(row, 'sell_enc') ?? '', {
      table: 'rate_history',
      column: 'sell_enc',
      rowId: id,
    });
    const source = await decryptNullableField<string>(keys, str(row, 'source_enc'), {
      table: 'rate_history',
      column: 'source_enc',
      rowId: id,
    });
    const point: RatePoint = {
      day: str(row, 'day_ymd') ?? '',
      currency: assertCurrency(str(row, 'currency')),
      market: assertMarket(str(row, 'market')),
      buy,
      sell,
      at: isoFromMs(num(row, 'captured_at_ms') ?? 0),
    };
    if (source) point.source = source;
    return point;
  }

  async appendRatePoint(spaceId: SpaceId, point: RatePoint): Promise<void> {
    const keys = await this.keys(spaceId);
    const id = this.rateId(spaceId, point);
    const existing = await this.db.getFirstAsync<{ id: string }>(
      'SELECT id FROM rate_history WHERE space_id = ? AND id = ?',
      [spaceId, id]
    );
    if (existing) throw new RatePointConflictError(spaceId, point);
    const row = await this.rateRow(keys, spaceId, point, this.now());
    await withTransaction(this.db, async (db) => {
      await db.runAsync(insertSql('rate_history', RATE_COLUMNS), toValues(RATE_COLUMNS, row));
    });
  }

  async upsertDailyRatePoint(spaceId: SpaceId, point: RatePoint): Promise<void> {
    const keys = await this.keys(spaceId);
    const id = this.rateId(spaceId, point);
    const existing = await this.db.getFirstAsync<Record<string, unknown>>(
      'SELECT * FROM rate_history WHERE space_id = ? AND id = ?',
      [spaceId, id]
    );
    const row = await this.rateRow(
      keys,
      spaceId,
      point,
      existing ? num(existing, 'created_at_ms') ?? this.now() : this.now()
    );
    await withTransaction(this.db, async (db) => {
      if (existing) {
        await db.runAsync(
          updateSql('rate_history', RATE_COLUMNS, ['id', 'space_id', 'created_at_ms'], ['id', 'space_id']),
          updateValues(RATE_COLUMNS, ['id', 'space_id', 'created_at_ms'], row, [id, spaceId])
        );
        return;
      }
      await db.runAsync(insertSql('rate_history', RATE_COLUMNS), toValues(RATE_COLUMNS, row));
    });
  }

  async getRateHistory(
    spaceId: SpaceId,
    filter?: RateHistoryFilter
  ): Promise<RatePoint[]> {
    const keys = await this.keys(spaceId);
    const where = new WhereSet();
    where.add('space_id = ?', spaceId);
    if (filter?.currency) where.add('currency = ?', filter.currency);
    if (filter?.market) where.add('market = ?', filter.market);
    if (filter?.fromDay) where.add('day_ymd >= ?', filter.fromDay);
    if (filter?.toDay) where.add('day_ymd <= ?', filter.toDay);
    const rows = await this.db.getAllAsync<Record<string, unknown>>(
      `SELECT * FROM rate_history ${where.sql} ORDER BY day_ymd ASC, currency ASC, market ASC`,
      where.values
    );
    const out: RatePoint[] = [];
    for (const row of rows) out.push(await this.rateFrom(keys, row));
    return out;
  }
}

/* ==================== المصنع ==================== */

/**
 * مصنع الحزمة (docs §4.3): الشاشات تحصل على واجهات TS فقط، ولا تعرف SQL.
 * المفاتيح تُقرأ من دالة واحدة قابلة للحقن (اختبارات بلا SecureStore).
 */
export function createRepositories(
  handle: SqliteHandle,
  opts: RepositoryOptions = {}
): RepositoryBundle {
  const resolveKeys = opts.resolveKeys ?? loadSpaceCryptoKeys;
  const now = opts.now ?? Date.now;
  return {
    tx: new SQLiteTransactionRepository(handle, resolveKeys, now),
    accounts: new SQLiteAccountRepository(handle, resolveKeys, now),
    debts: new SQLiteDebtRepository(handle, resolveKeys, now),
    budgetGoals: new SQLiteBudgetGoalRepository(handle, resolveKeys, now),
    rates: new SQLiteExchangeRateAdapter(handle, resolveKeys, now),
  };
}

/**
 * كاتب الصفوف المفردة للدفتر الصفّي (M3): يستهلك نفس `buildRow` ونفس
 * التشفير/البصمات، لكنه يكتب/يحذف **صفاً واحداً بمعرّفه** دون أي إعادة اشتقاق
 * لمجموعة التحويل. يُستدعى داخل معاملة `live-ledger` الواحدة (withTransaction
 * لا يعشّش) فيبقى كل الفرق ذرّياً.
 */
export interface LiveTransactionWriter {
  upsertExact(spaceId: SpaceId, tx: Tx): Promise<void>;
  deleteExact(spaceId: SpaceId, id: string): Promise<void>;
}

export function createLiveTransactionWriter(
  handle: SqliteHandle,
  opts: RepositoryOptions = {}
): LiveTransactionWriter {
  const resolveKeys = opts.resolveKeys ?? loadSpaceCryptoKeys;
  const now = opts.now ?? Date.now;
  const repository = new SQLiteTransactionRepository(handle, resolveKeys, now);
  return {
    upsertExact: (spaceId, tx) => repository.upsertExact(spaceId, tx),
    deleteExact: (spaceId, id) => repository.deleteExact(spaceId, id),
  };
}

/** يقرأ قواعد الحركات المتكررة لمساحة (مغلّف الإعدادات المشفّر) */
export async function loadRecurringRules(
  handle: SqliteHandle,
  keys: SpaceCryptoKeys,
  spaceId: string
): Promise<RecurringRule[]> {
  const adapter = new SQLiteExchangeRateAdapter(handle, async () => keys, Date.now);
  return adapter.getRecurringRules(spaceId);
}

/** يكتب قواعد الحركات المتكررة لمساحة */
export async function saveRecurringRules(
  handle: SqliteHandle,
  keys: SpaceCryptoKeys,
  spaceId: string,
  rules: RecurringRule[]
): Promise<void> {
  const adapter = new SQLiteExchangeRateAdapter(handle, async () => keys, Date.now);
  await adapter.setRecurringRules(spaceId, rules);
}

/** استبدال إعدادات المساحة كاملةً (بلا دمج) — للدفتر الصفّي والهجرة الدقيقة */
export async function replaceSpaceSettings(
  handle: SqliteHandle,
  keys: SpaceCryptoKeys,
  spaceId: string,
  settings: Settings
): Promise<void> {
  const adapter = new SQLiteExchangeRateAdapter(handle, async () => keys, Date.now);
  await adapter.replaceSettings(spaceId, settings);
}

/** إعادة تصدير الأنواع المفيدة للمستدعين */
export type { MacTable, SpaceCryptoKeys, SpaceKeysResolver };
export { DataTamperError, InvalidMoneyError, InvalidRowDataError };
export { decodeTxCursor };
