/**
 * مخطط قاعدة v3.5.0 (SQLite قياسي + تشفير حقول على مستوى التطبيق).
 *
 * قواعد صارمة في هذا الملف:
 *  - لا `import * as SQLite from 'expo-sqlite'` هنا ولا في أي وحدة تُحمَّل في الاختبارات؛
 *    يُستورد المشغّل **ديناميكياً** داخل `connection.ts` فقط.
 *  - الواجهة `SqliteHandle` هي مجموعة جزئية بنيوية من `expo-sqlite`، فيمكن تمرير
 *    قاعدة حقيقية أو قاعدة وهمية في الاختبارات دون أي تبعية أصلية.
 *  - كل PRAGMA تُطبَّق بعد **كل** فتح اتصال (WAL + foreign_keys + busy_timeout).
 *
 * @module db/schema
 */

import { sha256Hex } from '../lib/crypt';

/* ==================== واجهة المقبض (Handle) ==================== */

/** القيم التي يُسمح بتثبيتها في استعلام مُحضَّر (? placeholders) */
export type SqliteBindValue = string | number | null;

/**
 * مجموعة جزئية بنيوية من `expo-sqlite` — كل وحدات `src/db` تتعامل مع هذه الواجهة فقط.
 * في الإنتاج تُغلَّف قاعدة expo الحقيقية بـ`adaptSqliteDatabase` (connection.ts)،
 * وفي الاختبارات تُنفَّذ قاعدة وهمية في الذاكرة تحمل نفس التوقيعات.
 */
export interface SqliteHandle {
  execAsync(sql: string): Promise<void>;
  runAsync(
    sql: string,
    params?: SqliteBindValue[]
  ): Promise<{ lastInsertRowId: number; changes: number }>;
  getAllAsync<T>(sql: string, params?: SqliteBindValue[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params?: SqliteBindValue[]): Promise<T | null>;
  withExclusiveTransactionAsync?(task: (txn: SqliteHandle) => Promise<void>): Promise<void>;
}

/* ==================== إعدادات الاتصال ==================== */

/** اسم ملف قاعدة التطبيق داخل مجلد المستندات الخاص (بلا SQLCipher) */
export const DB_NAME = 'mahfazati.v35.sqlite';

/**
 * PRAGMA تُطبَّق بعد كل فتح — ترتيبها مهم:
 *  - `foreign_keys = ON` قبل أي معاملة حتى تُحترم قيود cascade/restrict.
 *  - `journal_mode = WAL` لقراءة أثناء الكتابة على نفس الجهاز.
 *  - `synchronous = NORMAL` توازن آمن مع WAL (لا FULL البطيء).
 *  - `temp_store = MEMORY` يجنّب ملفات مؤقتة على الفلاش الضعيف.
 *  - `busy_timeout = 5000` يمنع فشل `SQLITE_BUSY` الفوري عند كتابة متوازية.
 */
export const PRAGMA_STATEMENTS: readonly string[] = [
  'PRAGMA foreign_keys = ON',
  'PRAGMA journal_mode = WAL',
  'PRAGMA synchronous = NORMAL',
  'PRAGMA temp_store = MEMORY',
  'PRAGMA busy_timeout = 5000',
];

/** نفس الـPRAGMA كسطر واحد قابل لـ`execAsync` (تُنفَّذ كلها في نداء واحد) */
export const PRAGMA_SQL = PRAGMA_STATEMENTS.map((statement) => `${statement};`).join('\n');

/* ==================== إصدار المخطط ==================== */

/** إصدار مخطط SQLite الحالي — يزيد فقط عند تغيير بنيوي حقيقي */
export const SCHEMA_VERSION = 2;

/** اسم الهجرة الأولية المسجّل في `schema_migrations` */
export const SCHEMA_NAME = 'linked-transfer-entries';

/* ==================== DDL الكامل ==================== */

/**
 * المخطط الكامل كما في docs/08 §6.2: نفس الجداول، نفس قيود CHECK، نفس المفاتيح
 * الأجنبية، وكل الفهارس المركبة (المركبة ضرورية لهدف 100 ألف حركة).
 * كل جدول عملي يحمل `space_id` و`row_mac`، وكل جدول يحمل الطوابع الزمنية.
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  applied_at_ms INTEGER NOT NULL,
  checksum TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  name_enc BLOB,
  name_norm TEXT,
  is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  row_mac TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS spaces (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  name_enc BLOB,
  name_norm TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at_ms INTEGER NOT NULL,
  last_used_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  row_mac TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_spaces_user_last_used
ON spaces(user_id, last_used_at_ms DESC);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY NOT NULL,
  space_id TEXT NOT NULL,
  name_enc BLOB NOT NULL,
  name_norm TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('cash', 'bank', 'wallet')),
  currency TEXT NOT NULL CHECK (currency IN ('SYP', 'TRY', 'USD', 'EUR', 'CNY')),
  opening_enc BLOB NOT NULL,
  opening_sort_minor INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  row_mac TEXT NOT NULL,
  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_accounts_space_archived_currency
ON accounts(space_id, archived, currency, kind);

CREATE INDEX IF NOT EXISTS idx_accounts_space_name_norm
ON accounts(space_id, name_norm);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY NOT NULL,
  space_id TEXT NOT NULL,
  name_enc BLOB NOT NULL,
  name_norm TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
  color TEXT NOT NULL,
  emoji_enc BLOB,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  row_mac TEXT NOT NULL,
  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_space_kind_name
ON categories(space_id, kind, name_norm);

CREATE INDEX IF NOT EXISTS idx_categories_space_kind_order
ON categories(space_id, kind, sort_order, name_norm);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY NOT NULL,
  space_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income', 'transfer')),
  amount_enc BLOB NOT NULL,
  amount_sort_minor INTEGER NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('SYP', 'TRY', 'USD', 'EUR', 'CNY')),
  account_id TEXT NOT NULL,
  to_account_id TEXT,
  to_amount_enc BLOB,
  to_amount_sort_minor INTEGER,
  category_id TEXT,
  note_enc BLOB,
  note_norm TEXT,
  occurred_at_ms INTEGER NOT NULL,
  date_ymd TEXT NOT NULL,
  month_ym TEXT NOT NULL,
  applied_rate_buy_enc BLOB,
  applied_rate_sell_enc BLOB,
  applied_rate_market TEXT CHECK (applied_rate_market IN ('parallel', 'official') OR applied_rate_market IS NULL),
  applied_rate_at_ms INTEGER,
  receipt_file_enc BLOB,
  receipt_mime TEXT,
  receipt_bytes INTEGER,
  splits_enc BLOB,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  row_mac TEXT NOT NULL,

  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE RESTRICT,
  FOREIGN KEY (to_account_id) REFERENCES accounts(id) ON DELETE RESTRICT,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_txs_space_occurred
ON transactions(space_id, occurred_at_ms DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_txs_space_kind_occurred
ON transactions(space_id, kind, occurred_at_ms DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_txs_space_account_occurred
ON transactions(space_id, account_id, occurred_at_ms DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_txs_space_to_account_occurred
ON transactions(space_id, to_account_id, occurred_at_ms DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_txs_space_category_month
ON transactions(space_id, category_id, month_ym, occurred_at_ms DESC);

CREATE INDEX IF NOT EXISTS idx_txs_space_currency_month
ON transactions(space_id, currency, month_ym, occurred_at_ms DESC);

CREATE INDEX IF NOT EXISTS idx_txs_space_month_kind
ON transactions(space_id, month_ym, kind);

CREATE INDEX IF NOT EXISTS idx_txs_space_note_norm
ON transactions(space_id, note_norm);

CREATE TABLE IF NOT EXISTS transaction_splits (
  id TEXT PRIMARY KEY NOT NULL,
  tx_id TEXT NOT NULL,
  space_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  amount_enc BLOB NOT NULL,
  amount_sort_minor INTEGER NOT NULL,
  note_enc BLOB,
  note_norm TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  row_mac TEXT NOT NULL,

  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
  FOREIGN KEY (tx_id) REFERENCES transactions(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_splits_space_category_tx
ON transaction_splits(space_id, category_id, tx_id);

CREATE TABLE IF NOT EXISTS budgets (
  id TEXT PRIMARY KEY NOT NULL,
  space_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  cap_enc BLOB NOT NULL,
  cap_sort_minor INTEGER NOT NULL,
  month_ym TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  row_mac TEXT NOT NULL,

  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_budgets_space_category_month
ON budgets(space_id, category_id, month_ym);

CREATE INDEX IF NOT EXISTS idx_budgets_space_month
ON budgets(space_id, month_ym);

CREATE TABLE IF NOT EXISTS debts (
  id TEXT PRIMARY KEY NOT NULL,
  space_id TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('owed', 'owing')),
  party_enc BLOB NOT NULL,
  party_norm TEXT,
  amount_enc BLOB NOT NULL,
  amount_sort_minor INTEGER NOT NULL,
  paid_enc BLOB NOT NULL,
  paid_sort_minor INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL CHECK (currency IN ('SYP', 'TRY', 'USD', 'EUR', 'CNY')),
  note_enc BLOB,
  note_norm TEXT,
  opened_at_ms INTEGER NOT NULL,
  due_at_ms INTEGER,
  reminder_id_enc BLOB,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  row_mac TEXT NOT NULL,

  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_debts_space_archived_due
ON debts(space_id, archived, due_at_ms);

CREATE INDEX IF NOT EXISTS idx_debts_space_direction_archived
ON debts(space_id, direction, archived);

CREATE INDEX IF NOT EXISTS idx_debts_space_party
ON debts(space_id, party_norm);

CREATE TABLE IF NOT EXISTS debt_payments (
  id TEXT PRIMARY KEY NOT NULL,
  debt_id TEXT NOT NULL,
  space_id TEXT NOT NULL,
  amount_enc BLOB NOT NULL,
  amount_sort_minor INTEGER NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('SYP', 'TRY', 'USD', 'EUR', 'CNY')),
  paid_at_ms INTEGER NOT NULL,
  note_enc BLOB,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  row_mac TEXT NOT NULL,

  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
  FOREIGN KEY (debt_id) REFERENCES debts(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_debt_payments_debt_paid
ON debt_payments(space_id, debt_id, paid_at_ms DESC);

CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY NOT NULL,
  space_id TEXT NOT NULL,
  title_enc BLOB NOT NULL,
  title_norm TEXT,
  target_enc BLOB NOT NULL,
  target_sort_minor INTEGER NOT NULL,
  saved_enc BLOB NOT NULL,
  saved_sort_minor INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL CHECK (currency IN ('SYP', 'TRY', 'USD', 'EUR', 'CNY')),
  note_enc BLOB,
  note_norm TEXT,
  due_at_ms INTEGER,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  row_mac TEXT NOT NULL,

  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_goals_space_archived_due
ON goals(space_id, archived, due_at_ms);

CREATE INDEX IF NOT EXISTS idx_goals_space_currency
ON goals(space_id, currency);

CREATE TABLE IF NOT EXISTS rate_history (
  id TEXT PRIMARY KEY NOT NULL,
  space_id TEXT NOT NULL,
  day_ymd TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('SYP', 'TRY', 'USD', 'EUR', 'CNY')),
  market TEXT NOT NULL CHECK (market IN ('parallel', 'official')),
  buy_enc BLOB NOT NULL,
  buy_sort_minor INTEGER NOT NULL,
  sell_enc BLOB NOT NULL,
  sell_sort_minor INTEGER NOT NULL,
  source_enc BLOB,
  captured_at_ms INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  row_mac TEXT NOT NULL,

  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rates_space_day_currency_market
ON rate_history(space_id, day_ymd, currency, market);

CREATE INDEX IF NOT EXISTS idx_rates_space_currency_market_day
ON rate_history(space_id, currency, market, day_ymd DESC);

CREATE TABLE IF NOT EXISTS app_settings (
  space_id TEXT PRIMARY KEY NOT NULL,
  settings_enc BLOB NOT NULL,
  base_currency TEXT NOT NULL CHECK (base_currency IN ('SYP', 'TRY', 'USD', 'EUR', 'CNY')),
  preferred_market TEXT NOT NULL CHECK (preferred_market IN ('parallel', 'official')),
  hide_amounts INTEGER NOT NULL DEFAULT 0 CHECK (hide_amounts IN (0, 1)),
  updated_at_ms INTEGER NOT NULL,
  row_mac TEXT NOT NULL,

  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS migration_state (
  id TEXT PRIMARY KEY NOT NULL,
  from_version TEXT NOT NULL,
  to_version TEXT NOT NULL,
  phase TEXT NOT NULL,
  profile_id TEXT,
  space_id TEXT,
  started_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  error TEXT,
  legacy_backup_key TEXT,
  sqlite_backup_path TEXT,
  source_hash TEXT,
  target_hash TEXT
);
`;

/* ==================== أخطاء المخطط ==================== */

/** تغيّر نص DDL دون رفع `SCHEMA_VERSION` — خطأ برمجي لا يُتجاهل */
export class SchemaChecksumMismatchError extends Error {
  readonly version: number;
  readonly expected: string;
  readonly actual: string;

  constructor(version: number, expected: string, actual: string) {
    super(`schema-checksum-mismatch:${version}:${expected}!=${actual}`);
    this.name = 'SchemaChecksumMismatchError';
    this.version = version;
    this.expected = expected;
    this.actual = actual;
  }
}

/* ==================== التطبيق والتحقق ==================== */

export interface SchemaBootstrapResult {
  /** الإصدار المسجّل في schema_migrations */
  version: number;
  /** true = أُدخل سجل الهجرة الآن؛ false = كان مسجّلاً (تشغيل idempotent) */
  applied: boolean;
  /** بصمة DDL الحالية */
  checksum: string;
}

interface MigrationRow {
  version: number;
  name: string;
  applied_at_ms: number;
  checksum: string;
}

/** بصمة SHA-256 لنص DDL — تُسجَّل مع كل هجرة في `schema_migrations` */
export const TRANSFER_SCHEMA_SQL = `
ALTER TABLE transactions ADD COLUMN transfer_group_id TEXT;
ALTER TABLE transactions ADD COLUMN linked_transfer_role TEXT CHECK(linked_transfer_role IN ('fx-difference','fx-gain','commission'));
ALTER TABLE transactions ADD COLUMN affects_balance INTEGER CHECK(affects_balance IN (0,1));
ALTER TABLE transactions ADD COLUMN transfer_fx_enc BLOB;
CREATE UNIQUE INDEX IF NOT EXISTS idx_transfer_role ON transactions(space_id, transfer_group_id, linked_transfer_role);
`;
export function schemaChecksum(): Promise<string> {
  return sha256Hex(SCHEMA_SQL+TRANSFER_SCHEMA_SQL);
}

/** يطبّق كل PRAGMA على المقبض — يجب استدعاؤها بعد كل فتح اتصال */
export async function applyPragmas(handle: SqliteHandle): Promise<void> {
  for (const statement of PRAGMA_STATEMENTS) {
    await handle.execAsync(`${statement};`);
  }
}

/**
 * ينشئ المخطط إن لم يكن موجوداً ويسجّل الإصدار الحالي بـchecksum.
 * idempotent: إعادة التشغيل لا تكتب سجلاً ثانياً، لكن اختلاف الـchecksum
 * (DDL تغيّر بلا رفع الإصدار) يرمي `SchemaChecksumMismatchError`.
 */
export async function ensureSchema(
  handle: SqliteHandle,
  opts?: { now?: () => number }
): Promise<SchemaBootstrapResult> {
  const now = opts?.now ?? Date.now;
  await applyPragmas(handle);
  await handle.execAsync(SCHEMA_SQL);

  const checksum=await schemaChecksum();
  const baseChecksum=await sha256Hex(SCHEMA_SQL);
  const versions=[
    {version:1,name:'initial-encrypted-schema',checksum:baseChecksum},
    {version:SCHEMA_VERSION,name:SCHEMA_NAME,checksum},
  ];
  let applied=false;
  await handle.execAsync('BEGIN IMMEDIATE');
  try {
    for(const step of versions){
      const existing=await handle.getFirstAsync<MigrationRow>(
        'SELECT version, name, applied_at_ms, checksum FROM schema_migrations WHERE version = ?', [step.version]);
      if(existing){
        if(existing.checksum!==step.checksum) throw new SchemaChecksumMismatchError(step.version,step.checksum,String(existing.checksum));
        continue;
      }
      if(step.version===2) await handle.execAsync(TRANSFER_SCHEMA_SQL);
      await handle.runAsync('INSERT INTO schema_migrations (version, name, applied_at_ms, checksum) VALUES (?, ?, ?, ?)',
        [step.version,step.name,now(),step.checksum]);
      applied=true;
    }
    await handle.execAsync('COMMIT');
  } catch(error) {
    await handle.execAsync('ROLLBACK');
    throw error;
  }
  return {version:SCHEMA_VERSION,applied,checksum};
}

/** يقرأ إصدار المخطط المسجّل — null إذا لم تُطبَّق أي هجرة بعد */
export async function readSchemaVersion(handle: SqliteHandle): Promise<number | null> {
  const row = await handle.getFirstAsync<{ version: number }>(
    'SELECT MAX(version) AS version FROM schema_migrations'
  );
  if (!row || row.version === null || row.version === undefined) return null;
  return Number(row.version);
}
