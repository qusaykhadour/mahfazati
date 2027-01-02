# Mahfazati v3.5.0 Architecture & Encrypted SQLite Migration Blueprint

> **حالة التنفيذ الحالية — 2027-01-02 (`v4.6.10` / `versionCode 43`، بعد M3–M4 وإصلاح انتقالات التنقّل):** هذه وثيقة تصميم تاريخية وليست إثبات اكتمال الربط. الدفتر الحي الافتراضي ما زال `store.tsx` → `storage.ts` → حمولة مشفّرة في `AsyncStorage`. أُضيفت في M3 طبقة `src/db/live-ledger.ts` للحفظ الصفّي في SQLite **خلف علم ميزة لكل مساحة** (`mahfazati.ledger.source.v1`، الافتراضي `async`) لا تُفعَّل إلا بعد ترحيل متحقَّق منه ومطابقة مالية كاملة (معرّفات/أرصدة BigInt/تقسيمات/روابط)، مع إبقاء المصدر سليماً والرجوع بعد قراءة أحدث لقطة والتحقق من كتابة الحمولة وقراءتها قبل قلب العلم. فشل تحديد المصدر أو فقد اللقطة يمنع التبديل، وتُستأنف الدفعات المختلطة من سجل دائم قبل عرض الدفتر. أكملت M4 توحيد سطح البطاقة الحبرية وتنظيف التصيير وفصل الرقم عن رمز العملة العربية؛ توصيات الأداء والهجرة أدناه تبقى مرجع التصميم، وقياس الجهاز الحقيقي (p95 ومصفوفة 50k/100k) ما زال بانتظار موافقة المالك.

## الملخص التنفيذي

الهدف من v3.5.0 هو نقل «محفظتي · Mahfazati» من قاعدة JSON مشفرة داخل `AsyncStorage` إلى `expo-sqlite` مع الحفاظ على نفس نماذج التطبيق الحالية: المستخدمون، المساحات المستقلة، الحسابات، الحركات، الموازنات، الأهداف، الديون، أسعار الصرف، والوحدات المالية الصحيحة.

المستودع الحالي يعمل على Expo SDK 58 وReact Native 0.88.1 وTypeScript، ويستخدم حالياً `AsyncStorage` مع طبقة تشفير `AES-256-CTR + HMAC-SHA256` عبر `aes-js` و`expo-crypto`، ومفاتيح من `expo-secure-store` مع وضع fallback لأجهزة Xiaomi/HyperOS [2][11]. كما أن بنية المستخدمين والمساحات موجودة فعلياً عبر `User -> Profile/Space`، حيث تحفظ كل مساحة بياناتها ومفاتيحها بمعزل عن غيرها [13].

التوصية الأساسية: **استخدم SQLite القياسي دون SQLCipher في v3.5.0، مع تشفير الحقول الحساسة على مستوى التطبيق**. هذا يحقق العزل والبحث السريع والفهارس المركبة، ويتجنب إدخال مكتبات أصلية ثقيلة أو إعدادات SQLCipher قد تزيد مخاطر مشاكل ABI و16 KB page size. وثائق `expo-sqlite` تؤكد دعم `PRAGMA journal_mode = WAL` والـprepared statements، كما تعرض `useSQLCipher` كخيار اختياري وليس افتراضياً [25].

---

## 1. الوضع الحالي في المستودع

### 1.1 ما هو مؤكد من الكود

| البند | الوضع الحالي |
|---|---|
| Expo | `~58.0.25` [2] |
| React Native | `0.88.1` [2] |
| TypeScript | مستخدم في `src/lib`, `src/app`, `src/components` [3][7][24] |
| التخزين الحالي | قاعدة JSON واحدة لكل مساحة داخل `AsyncStorage` [12] |
| التشفير الحالي | `AES-256-CTR + HMAC-SHA256` عبر `aes-js` و`expo-crypto` [11] |
| المفاتيح | `expo-secure-store` مع fallback محلي مشتق PBKDF2 للأجهزة غير المستقرة [11] |
| المستخدمون والمساحات | طبقة مستخدمين وفهرس مساحات، وكل مساحة لها مفاتيح مستقلة [13] |
| العملات | `SYP`, `TRY`, `USD`, `EUR`, `CNY` [8] |
| الحركات | `expense`, `income`, `transfer` مع split transactions في v3.3.0 [8][22] |
| قاعدة البيانات الحالية | لا SQLite حتى v3.3.0، وفق ملاحظات changelog [22] |
| Android scheme | `mahfazati` موجود في `app.json` [1] |
| النسخ السحابي | `allowBackup: false` في Android [1] |

### 1.2 قرار التصميم في v3.5.0

v3.5.0 لا يجب أن يكسر الشاشات الحالية. لذلك نضيف طبقة Repository فوق التخزين، ثم ننقل التنفيذ من JSON إلى SQLite تدريجياً.

القاعدة:

- الشاشات تتعامل مع واجهات TypeScript فقط.
- `StoreProvider` الحالي يتحول تدريجياً إلى adapter فوق Repositories.
- لا يتغير شكل `Tx`, `Account`, `Budget`, `Debt`, `Goal` إلا عبر محولات mapping.
- كل عمليات المال تستخدم integer minor units.
- أي قيمة مالية أو نص حساس يُخزن مشفراً.
- حقول الفرز والفلترة فقط تبقى واضحة ومفهرسة.

---

## 2. الحزم والإعدادات المطلوبة

### 2.1 الإضافة المطلوبة

المستودع الحالي لا يظهر فيه `expo-sqlite` ضمن `package.json` [2]. أضفه بإصدار SDK 58 المتوافق:

```bash
npx expo install expo-sqlite
```

إصدار Expo الموصى به للـSDK الحالي هو `~58.0.18` حسب وثائق `expo-sqlite` [25].

### 2.2 إعداد app.json

أضف plugin دون SQLCipher:

```json
{
  "expo": {
    "plugins": [
      "expo-router",
      [
        "expo-sqlite",
        {
          "enableFTS": false,
          "useSQLCipher": false,
          "android": {
            "enableFTS": false,
            "useSQLCipher": false
          }
        }
      ]
    ]
  }
}
```

السبب:

- لا نحتاج FTS الآن، لأن البحث العربي الحالي يمكن أن يعتمد على أعمدة normalized index.
- لا نستخدم SQLCipher لأننا سنشفر الحقول الحساسة على مستوى التطبيق.
- تجنب SQLCipher يقلل مخاطر البناء وABI و16 KB page size.
- `expo-sqlite` يدعم `PRAGMA journal_mode = WAL` وprepared statements [25].

---

## 3. بنية الملفات المقترحة

```text
src/
  data/
    db/
      sqlite.ts
      schema.ts
      migrations.ts
      row-crypto.ts
      row-mac.ts
      ids.ts
      bigint.ts
      health.ts

    repositories/
      types.ts
      TransactionRepository.ts
      AccountRepository.ts
      DebtRepository.ts
      BudgetGoalRepository.ts
      ExchangeRateAdapter.ts
      sqlite/
        SQLiteTransactionRepository.ts
        SQLiteAccountRepository.ts
        SQLiteDebtRepository.ts
        SQLiteBudgetGoalRepository.ts
        SQLiteExchangeRateAdapter.ts

    migration/
      sqliteMigrationV35.ts
      migrationCheckpoint.ts
      migrationVerify.ts
      legacyJsonReader.ts
      emergencyBackup.ts

  lib/
    store.tsx
    types.ts
    money.ts
    crypt.ts
    profiles.ts
```

`src/lib/types.ts` يبقى مصدر نماذج الواجهة في المرحلة الأولى، و`src/data/repositories/types.ts` يعرّف واجهات التخزين. بعد استقرار v3.5.0 يمكن نقل الأنواع تدريجياً.

---

## 4. Repository Pattern

### 4.1 المبادئ

- لا شاشة تستدعي `SQLite` مباشرة.
- لا شاشة تعرف هل التخزين JSON أم SQLite.
- كل repository يأخذ `spaceId`.
- كل عملية كتابة تستخدم معاملة SQLite.
- كل عملية مالية تقبل وتعيد minor units بصيغة آمنة.
- كل repository يحقق MAC قبل إعادة السجلات الحساسة.
- أي فشل MAC يعني `DataTamperError` وليس crash صامت.

### 4.2 ملف الواجهات

المسار:

`src/data/repositories/types.ts`

```typescript
import type {
  Account,
  Budget,
  Category,
  Currency,
  Debt,
  Goal,
  RateMarket,
  RatePoint,
  Settings,
  Tx,
  TxKind,
} from "../../lib/types";

export type SpaceId = string;
export type UserId = string;
export type Millis = number;
export type ISODate = string;
export type YearMonth = `${number}-${string}`;

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
  totalKnown?: number;
}

export interface TxCursor {
  occurredAtMs: number;
  id: string;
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
  insert(spaceId: SpaceId, tx: Tx): Promise<void>;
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

export interface DebtRepository {
  list(spaceId: SpaceId, opts?: { archived?: boolean; direction?: Debt["direction"] }): Promise<Debt[]>;
  getById(spaceId: SpaceId, id: string): Promise<Debt | null>;
  insert(spaceId: SpaceId, debt: Debt): Promise<void>;
  update(spaceId: SpaceId, id: string, patch: Partial<Debt>): Promise<void>;
  archive(spaceId: SpaceId, id: string, archived: boolean): Promise<void>;
  remove(spaceId: SpaceId, id: string): Promise<void>;
  addPayment(spaceId: SpaceId, debtId: string, payment: DebtPaymentInput): Promise<void>;
  listPayments(spaceId: SpaceId, debtId: string): Promise<DebtPayment[]>;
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

export interface ExchangeRateAdapter {
  getSettings(spaceId: SpaceId): Promise<Settings>;
  updateSettings(spaceId: SpaceId, patch: Partial<Settings>): Promise<void>;

  getRateHistory(
    spaceId: SpaceId,
    input: { currency?: Currency; market?: RateMarket; fromDay?: string; toDay?: string }
  ): Promise<RatePoint[]>;

  appendRatePoint(spaceId: SpaceId, point: RatePoint): Promise<void>;
  upsertDailyRatePoint(spaceId: SpaceId, point: RatePoint): Promise<void>;
}
```

### 4.3 Adapter للـStore الحالي

`StoreProvider` الحالي يحتوي وظائف مثل `addTx`, `updateTx`, `removeTx`, `addAccount` [21]. في v3.5.0 لا نلغيه فوراً. ننقل داخله التنفيذ إلى repositories:

```typescript
export interface RepositoryBundle {
  tx: TransactionRepository;
  accounts: AccountRepository;
  debts: DebtRepository;
  budgetGoals: BudgetGoalRepository;
  rates: ExchangeRateAdapter;
}

export async function createRepositories(): Promise<RepositoryBundle> {
  const db = await openMahfazatiDb();
  return {
    tx: new SQLiteTransactionRepository(db),
    accounts: new SQLiteAccountRepository(db),
    debts: new SQLiteDebtRepository(db),
    budgetGoals: new SQLiteBudgetGoalRepository(db),
    rates: new SQLiteExchangeRateAdapter(db),
  };
}
```

---

## 5. SQLite Connection وWAL

المسار:

`src/data/db/sqlite.ts`

```typescript
import * as SQLite from "expo-sqlite";

export const DB_NAME = "mahfazati.v35.sqlite";

let openPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export async function openMahfazatiDb(): Promise<SQLite.SQLiteDatabase> {
  if (openPromise) return openPromise;

  openPromise = (async () => {
    const db = await SQLite.openDatabaseAsync(DB_NAME);

    await db.execAsync(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA temp_store = MEMORY;
      PRAGMA busy_timeout = 5000;
    `);

    await runMigrations(db);
    return db;
  })();

  return openPromise;
}

async function runMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(SCHEMA_SQL);
}
```

ملاحظات:

- `WAL` يحسن القراءة أثناء الكتابة ويجعل المعاملات أكثر ملاءمة للتطبيقات المحلية.
- `BEGIN IMMEDIATE` يستخدم في الهجرة والكتابات الحرجة حتى نمنع كتابتين متداخلتين.
- `foreign_keys = ON` يجب ضبطها بعد كل فتح اتصال.
- لا تستخدم `execAsync` مع قيم المستخدم. وثائق Expo تنبه أن `execAsync` لا يهرب parameters، لذلك استخدم `runAsync`, `getAllAsync`, prepared statements للمدخلات [25].

---

## 6. مخطط قاعدة البيانات DDL

### 6.1 قواعد التخزين

- كل جدول عملي يحتوي `space_id`.
- `users` و`spaces` غير حساسة نسبياً، لكنها لا تحمل بيانات مالية.
- الحقول الحساسة تشفر كـ`BLOB` أو `TEXT` حسب payload.
- المبالغ الحساسة تخزن في `amount_enc`.
- الأعمدة المفهرسة تبقى واضحة: `space_id`, `account_id`, `category_id`, `kind`, `occurred_at_ms`, `currency`.
- كل صف حساس يحمل `row_mac`.
- كل جدول يحمل `created_at_ms`, `updated_at_ms`.
- مبالغ SQLite `INTEGER` هي 64-bit. في TypeScript استخدم `BigInt` داخلياً عند الجمع والتحقق، ثم تحقق من حدود `Number.MAX_SAFE_INTEGER` قبل binding لأن واجهة JS قد تعيد أرقاماً.

### 6.2 DDL كامل

المسار:

`src/data/db/schema.ts`

```sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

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
```

### 6.3 لماذا نحتاج `*_sort_minor` مع `*_enc`؟

المستخدم طلب تشفير `amount_enc` مع إبقاء الفرز والفلترة ممكناً. لا يمكن ترتيب AES ciphertext ترتيبا مالياً. لذلك نستخدم:

- `amount_enc`: القيمة الحقيقية المشفرة.
- `amount_sort_minor`: قيمة integer واضحة للفرز والتقارير السريعة.
- `row_mac`: يحمي `amount_sort_minor` من التلاعب.

هذا لا يخفي نمط المبالغ بالكامل. التنازل الأمني واضح: **نحمي السرية الكاملة للقيمة الأصلية داخل `amount_enc`، لكن نكشف قيمة قابلة للفرز إن أردنا تقارير سريعة دون فك كل الصفوف**. إذا كان الإخفاء الكامل للمبلغ أهم من الأداء، احذف `amount_sort_minor` واقبل فك 100,000 حركة عند التقارير.

التوصية العملية لتطبيق مالي محلي: أبقِ `amount_sort_minor` لأنه محمي بـHMAC ومفيد جداً للأداء.

---

## 7. تشفير الحقول وRow MAC

### 7.1 نموذج المفاتيح

لكل مساحة:

- `spaceEncKey`: AES-256 key لتشفير الحقول.
- `spaceMacKey`: HMAC-SHA256 key لحماية الصفوف.
- `spaceKeyId`: معرف نسخة المفتاح.

المفاتيح تحفظ عبر `expo-secure-store` عند الإمكان، مع fallback الحالي في `crypt.ts` لأجهزة Xiaomi/HyperOS [11]. لا نعيد اختراع نظام المفاتيح بالكامل، بل نضيف scope جديد:

```text
mahfazati.profile.<spaceId>.sqlite.enc.v1
mahfazati.profile.<spaceId>.sqlite.mac.v1
mahfazati.profile.<spaceId>.sqlite.keyid.v1
```

### 7.2 خوارزمية التشفير

بما أن المشروع يستخدم `aes-js` حالياً [2][11]، يمكن الاستمرار بنفس primitive لتقليل مخاطر الترحيل:

- AES-256-CTR للحقول.
- IV عشوائي 16 بايت لكل حقل.
- HMAC-SHA256 على `version | keyId | table | column | rowId | iv | ciphertext`.
- الصيغة داخل BLOB/JSON:

```json
{
  "v": 1,
  "alg": "AES-256-CTR-HMAC-SHA256",
  "kid": "space-key-v1",
  "iv": "hex",
  "ct": "hex",
  "mac": "hex"
}
```

### 7.3 كود تشفير الحقول

المسار:

`src/data/db/row-crypto.ts`

```typescript
import * as Crypto from "expo-crypto";
import aesjs from "aes-js";
import {
  fromHex,
  hmacSha256Hex,
  timingSafeEqualHex,
  toHex,
  utf8ToBytes,
  bytesToUtf8,
} from "../../lib/crypt";

export interface FieldCipherPayload {
  v: 1;
  alg: "AES-256-CTR-HMAC-SHA256";
  kid: string;
  iv: string;
  ct: string;
  mac: string;
}

export interface SpaceCryptoKeys {
  keyId: string;
  enc: Uint8Array;
  mac: Uint8Array;
}

export async function encryptField(
  keys: SpaceCryptoKeys,
  input: unknown,
  aad: { table: string; column: string; rowId: string }
): Promise<string> {
  const ivBytes = await Crypto.getRandomBytesAsync(16);
  const plain = utf8ToBytes(JSON.stringify(input));

  const counter = new aesjs.Counter(Array.from(ivBytes));
  const aesCtr = new aesjs.ModeOfOperation.ctr(keys.enc, counter);
  const encrypted = aesCtr.encrypt(plain);

  const iv = toHex(ivBytes);
  const ct = toHex(encrypted);
  const messageHex = toHex(
    utf8ToBytes(`v1|${keys.keyId}|${aad.table}|${aad.column}|${aad.rowId}|${iv}|${ct}`)
  );

  const mac = await hmacSha256Hex(keys.mac, messageHex);

  const payload: FieldCipherPayload = {
    v: 1,
    alg: "AES-256-CTR-HMAC-SHA256",
    kid: keys.keyId,
    iv,
    ct,
    mac,
  };

  return JSON.stringify(payload);
}

export async function decryptField<T>(
  keys: SpaceCryptoKeys,
  raw: string,
  aad: { table: string; column: string; rowId: string }
): Promise<T> {
  const payload = JSON.parse(raw) as FieldCipherPayload;
  if (payload.v !== 1 || payload.alg !== "AES-256-CTR-HMAC-SHA256") {
    throw new Error("unsupported-field-cipher");
  }

  const messageHex = toHex(
    utf8ToBytes(
      `v1|${payload.kid}|${aad.table}|${aad.column}|${aad.rowId}|${payload.iv}|${payload.ct}`
    )
  );
  const expected = await hmacSha256Hex(keys.mac, messageHex);

  if (!timingSafeEqualHex(expected, payload.mac)) {
    throw new Error(`field-mac-failed:${aad.table}.${aad.column}:${aad.rowId}`);
  }

  const counter = new aesjs.Counter(Array.from(fromHex(payload.iv)));
  const aesCtr = new aesjs.ModeOfOperation.ctr(keys.enc, counter);
  const decrypted = aesCtr.decrypt(fromHex(payload.ct));

  return JSON.parse(bytesToUtf8(decrypted)) as T;
}
```

### 7.4 Row MAC

`row_mac` يحمي الحقول الواضحة والمشفرة معاً، خصوصاً حقول الفهرسة.

مثال canonical للـtransactions:

```typescript
import { hmacSha256Hex, toHex, utf8ToBytes } from "../../lib/crypt";
import type { SpaceCryptoKeys } from "./row-crypto";

export async function txRowMac(
  keys: SpaceCryptoKeys,
  row: {
    id: string;
    space_id: string;
    kind: string;
    amount_enc: string;
    amount_sort_minor: number;
    currency: string;
    account_id: string;
    to_account_id: string | null;
    to_amount_enc: string | null;
    to_amount_sort_minor: number | null;
    category_id: string | null;
    note_enc: string | null;
    note_norm: string | null;
    occurred_at_ms: number;
    date_ymd: string;
    month_ym: string;
  }
): Promise<string> {
  const canonical = [
    "transactions",
    row.id,
    row.space_id,
    row.kind,
    row.amount_enc,
    String(row.amount_sort_minor),
    row.currency,
    row.account_id,
    row.to_account_id ?? "",
    row.to_amount_enc ?? "",
    String(row.to_amount_sort_minor ?? ""),
    row.category_id ?? "",
    row.note_enc ?? "",
    row.note_norm ?? "",
    String(row.occurred_at_ms),
    row.date_ymd,
    row.month_ym,
  ].join("\u001F");

  return hmacSha256Hex(keys.mac, toHex(utf8ToBytes(canonical)));
}
```

### 7.5 حقول يجب تشفيرها

| الجدول | الحقول المشفرة |
|---|---|
| `users` | `name_enc` |
| `spaces` | `name_enc` |
| `accounts` | `name_enc`, `opening_enc` |
| `categories` | `name_enc`, `emoji_enc` |
| `transactions` | `amount_enc`, `to_amount_enc`, `note_enc`, `applied_rate_*_enc`, `receipt_file_enc`, `splits_enc` |
| `transaction_splits` | `amount_enc`, `note_enc` |
| `budgets` | `cap_enc` |
| `debts` | `party_enc`, `amount_enc`, `paid_enc`, `note_enc`, `reminder_id_enc` |
| `debt_payments` | `amount_enc`, `note_enc` |
| `goals` | `title_enc`, `target_enc`, `saved_enc`, `note_enc` |
| `rate_history` | `buy_enc`, `sell_enc`, `source_enc` |
| `app_settings` | `settings_enc` |

---

## 8. فهارس 100,000+ حركة

### 8.1 Pagination

استخدم cursor وليس offset:

```sql
SELECT *
FROM transactions
WHERE space_id = $spaceId
  AND (
    occurred_at_ms < $cursorMs
    OR (occurred_at_ms = $cursorMs AND id < $cursorId)
  )
ORDER BY occurred_at_ms DESC, id DESC
LIMIT $limit;
```

الفهرس المستخدم:

```sql
CREATE INDEX idx_txs_space_occurred
ON transactions(space_id, occurred_at_ms DESC, id DESC);
```

### 8.2 تقارير الشهر

```sql
SELECT kind, currency, SUM(amount_sort_minor) AS total
FROM transactions
WHERE space_id = $spaceId
  AND month_ym = $month
GROUP BY kind, currency;
```

الفهرس:

```sql
CREATE INDEX idx_txs_space_month_kind
ON transactions(space_id, month_ym, kind);
```

### 8.3 موازنات التصنيفات

الحركات المقسمة يجب أن تُحسب من `transaction_splits`، والحركات غير المقسمة من `transactions.category_id`.

```sql
SELECT category_id, SUM(amount_sort_minor) AS total
FROM transaction_splits
WHERE space_id = $spaceId
GROUP BY category_id;
```

للحركات غير المقسمة:

```sql
SELECT category_id, SUM(amount_sort_minor) AS total
FROM transactions
WHERE space_id = $spaceId
  AND kind = 'expense'
  AND month_ym = $month
  AND category_id IS NOT NULL
  AND splits_enc IS NULL
GROUP BY category_id;
```

---

## 9. Migration v3.4.0/v3.3.0 إلى SQLite v3.5.0

### 9.1 فرضية المصدر

المستخدم ذكر v3.4.0، بينما المستودع المنشور الذي قرأته يظهر `3.3.0` في `package.json` و`app.json` وchangelog [1][2][22]. لذلك صُممت الخطة لتدعم:

- `v3.3.0` المنشور.
- `v3.4.0` إن كان محلياً بنفس صيغة `DB`.
- أي مساحة محفوظة بمفتاح `mahfazati.profile.<id>.db.v2` وفق طبقة profiles الحالية [12][13].

### 9.2 حالة الهجرة

`migration_state.phase`:

| phase | المعنى |
|---|---|
| `idle` | لم تبدأ |
| `backup-created` | نسخة طوارئ محفوظة |
| `sqlite-created` | قاعدة SQLite أنشئت |
| `copying` | جاري النسخ |
| `copied` | انتهى النسخ |
| `verified` | تحقق BigInt وcounts |
| `activated` | التطبيق يستخدم SQLite |
| `failed` | فشل مع بقاء المصدر |
| `rolled-back` | تراجع مكتمل |

### 9.3 قاعدة ذهبية

لا تمسح JSON القديم في v3.5.0. اجعله read-only backup حتى v3.6.0 على الأقل.

### 9.4 الخطوات الذرية

المسار:

`src/data/migration/sqliteMigrationV35.ts`

```typescript
export async function migrateActiveSpaceToSQLiteV35(): Promise<MigrationOutcome> {
  const profileId = await getActiveProfileId();
  setProfileScope(profileId);

  const legacy = await loadDB();
  if (!legacy.ok) {
    return { status: "blocked", reason: "legacy-db-not-readable" };
  }

  const sourceDb = legacy.db;
  const spaceId = profileId ?? "legacy-space";

  const sourceHash = await hashCanonicalDb(sourceDb);
  const emergencyKey = await writeEmergencyBackup(profileId, sourceDb);

  const sqlite = await openMahfazatiDb();

  await sqlite.withTransactionAsync(async () => {
    await sqlite.runAsync("BEGIN IMMEDIATE");

    await upsertMigrationState(sqlite, {
      id: `sqlite-v35:${spaceId}`,
      from_version: String(sourceDb.version ?? "unknown"),
      to_version: "3.5.0",
      phase: "backup-created",
      profile_id: profileId,
      space_id: spaceId,
      legacy_backup_key: emergencyKey,
      source_hash: sourceHash,
    });

    await ensureUserAndSpaceRows(sqlite, sourceDb, profileId, spaceId);

    await copyCategories(sqlite, spaceId, sourceDb.categories);
    await copyAccounts(sqlite, spaceId, sourceDb.accounts);
    await copyTransactions(sqlite, spaceId, sourceDb.txs);
    await copyBudgets(sqlite, spaceId, sourceDb.budgets);
    await copyDebts(sqlite, spaceId, sourceDb.debts);
    await copyGoals(sqlite, spaceId, sourceDb.goals);
    await copyRateHistory(sqlite, spaceId, sourceDb.rateHistory);
    await copySettings(sqlite, spaceId, sourceDb.settings);

    await setMigrationPhase(sqlite, spaceId, "copied");

    const report = await verifyMigration(sqlite, spaceId, sourceDb);
    if (!report.ok) {
      throw new Error(`migration-verify-failed:${report.reason}`);
    }

    await setMigrationPhase(sqlite, spaceId, "verified");

    await markSpaceStorageEngine(profileId, "sqlite-v35");
    await setMigrationPhase(sqlite, spaceId, "activated");
  });

  return { status: "migrated", spaceId };
}
```

ملاحظة: `withTransactionAsync` يكفي عادة، لكن لا تخلط `BEGIN` داخله إن كانت Expo تمنع nesting في نسختك. إن ظهر خطأ nested transaction، استخدم فقط:

```typescript
await sqlite.execAsync("BEGIN IMMEDIATE");
try {
  // copy
  await sqlite.execAsync("COMMIT");
} catch (error) {
  await sqlite.execAsync("ROLLBACK");
  throw error;
}
```

### 9.5 التحقق بـBigInt

التحقق يجب ألا يستخدم `number` للجمع.

```typescript
export interface MigrationVerifyReport {
  ok: boolean;
  reason?: string;
  counts: Record<string, { source: number; target: number }>;
}

export async function verifyMigration(
  sqlite: SQLite.SQLiteDatabase,
  spaceId: string,
  source: DB
): Promise<MigrationVerifyReport> {
  const counts = {
    accounts: { source: source.accounts.length, target: await count(sqlite, "accounts", spaceId) },
    txs: { source: source.txs.length, target: await count(sqlite, "transactions", spaceId) },
    budgets: { source: source.budgets.length, target: await count(sqlite, "budgets", spaceId) },
    debts: { source: source.debts.length, target: await count(sqlite, "debts", spaceId) },
    goals: { source: source.goals.length, target: await count(sqlite, "goals", spaceId) },
  };

  for (const [name, pair] of Object.entries(counts)) {
    if (pair.source !== pair.target) {
      return { ok: false, reason: `count-mismatch:${name}`, counts };
    }
  }

  const sourceBalances = recomputeBalancesFromJsonBigInt(source);
  const targetBalances = await recomputeBalancesFromSQLiteBigInt(sqlite, spaceId);

  for (const [accountId, sourceBalance] of sourceBalances) {
    const targetBalance = targetBalances.get(accountId);
    if (targetBalance !== sourceBalance) {
      return {
        ok: false,
        reason: `balance-mismatch:${accountId}:${sourceBalance}:${targetBalance}`,
        counts,
      };
    }
  }

  return { ok: true, counts };
}
```

### 9.6 التعامل مع الانقطاع

سيناريوهات الانقطاع:

| متى حدث الانقطاع | عند الفتح التالي |
|---|---|
| قبل backup | ابدأ من جديد |
| بعد backup وقبل copy | احذف SQLite الجزئي وابدأ من backup |
| أثناء copy داخل transaction | SQLite يعمل rollback تلقائياً أو تبقى transaction غير ملتزمة |
| بعد copied وقبل verified | أعد التحقق، وإن فشل احذف target |
| بعد verified وقبل activated | فعّل SQLite إذا sourceHash مطابق |
| بعد activated | استخدم SQLite، واترك JSON القديم كنسخة fallback |

### 9.7 Rollback

```typescript
export async function rollbackSQLiteV35(spaceId: string): Promise<void> {
  const sqlite = await openMahfazatiDb();

  await sqlite.execAsync("BEGIN IMMEDIATE");
  try {
    await sqlite.runAsync("DELETE FROM app_settings WHERE space_id = ?", spaceId);
    await sqlite.runAsync("DELETE FROM rate_history WHERE space_id = ?", spaceId);
    await sqlite.runAsync("DELETE FROM goals WHERE space_id = ?", spaceId);
    await sqlite.runAsync("DELETE FROM debt_payments WHERE space_id = ?", spaceId);
    await sqlite.runAsync("DELETE FROM debts WHERE space_id = ?", spaceId);
    await sqlite.runAsync("DELETE FROM budgets WHERE space_id = ?", spaceId);
    await sqlite.runAsync("DELETE FROM transaction_splits WHERE space_id = ?", spaceId);
    await sqlite.runAsync("DELETE FROM transactions WHERE space_id = ?", spaceId);
    await sqlite.runAsync("DELETE FROM categories WHERE space_id = ?", spaceId);
    await sqlite.runAsync("DELETE FROM accounts WHERE space_id = ?", spaceId);
    await sqlite.runAsync("DELETE FROM spaces WHERE id = ?", spaceId);

    await markSpaceStorageEngine(spaceId, "legacy-json");
    await setMigrationPhase(sqlite, spaceId, "rolled-back");

    await sqlite.execAsync("COMMIT");
  } catch (error) {
    await sqlite.execAsync("ROLLBACK");
    throw error;
  }
}
```

Rollback لا يحتاج إعادة كتابة JSON القديم، لأنه لم يُحذف.

---

## 10. حماية 16 KB Memory Pages وarm64-v8a

### 10.1 القرار الأمني المعماري

لا تدخل هذه المكتبات في v3.5.0:

- SQLCipher.
- مكتبات native crypto خارج Expo.
- SQLite extensions غير ضرورية.
- أي dependency تضيف `.so` غير موثوق.

استخدم:

- `expo-sqlite` القياسي.
- `expo-crypto`.
- `aes-js`.
- `expo-secure-store`.

هذا متوافق مع الموجود حالياً في package.json [2] ومع استراتيجية التشفير الحالية [11].

### 10.2 CI Guard

أضف فحصاً بعد EAS/Gradle build:

```bash
#!/usr/bin/env bash
set -euo pipefail

APK_OR_AAB="$1"

echo "Checking native libraries for 16 KB page size readiness..."
tmp="$(mktemp -d)"
unzip -q "$APK_OR_AAB" -d "$tmp"

if find "$tmp" -name "*.so" | grep -q .; then
  find "$tmp" -name "*.so" -print | while read -r so; do
    echo "Native library: $so"
    llvm-readelf -l "$so" | grep -E "LOAD|Align" || true
  done
fi

echo "Checking arm64-v8a presence..."
if ! find "$tmp" -path "*arm64-v8a*.so" | grep -q .; then
  echo "ERROR: arm64-v8a libraries missing"
  exit 1
fi
```

إذا لم يتوفر `llvm-readelf` في runner، استخدم Android NDK toolchain.

---

## 11. Repository Implementation Example

### 11.1 Transaction Insert

```typescript
export class SQLiteTransactionRepository implements TransactionRepository {
  constructor(private readonly db: SQLite.SQLiteDatabase) {}

  async insert(spaceId: string, tx: Tx): Promise<void> {
    const keys = await loadSpaceCryptoKeys(spaceId);
    const occurredAtMs = Date.parse(tx.date);
    const month = tx.date.slice(0, 7);
    const day = tx.date.slice(0, 10);

    const amountEnc = await encryptField(keys, tx.amount, {
      table: "transactions",
      column: "amount_enc",
      rowId: tx.id,
    });

    const noteEnc = tx.note
      ? await encryptField(keys, tx.note, {
          table: "transactions",
          column: "note_enc",
          rowId: tx.id,
        })
      : null;

    const row = {
      id: tx.id,
      space_id: spaceId,
      kind: tx.kind,
      amount_enc: amountEnc,
      amount_sort_minor: tx.amount,
      currency: tx.currency,
      account_id: tx.accountId,
      to_account_id: tx.toAccountId ?? null,
      to_amount_enc: null,
      to_amount_sort_minor: tx.toAmount ?? null,
      category_id: tx.categoryId ?? null,
      note_enc: noteEnc,
      note_norm: tx.note ? normalizeSearch(tx.note) : null,
      occurred_at_ms: occurredAtMs,
      date_ymd: day,
      month_ym: month,
    };

    const mac = await txRowMac(keys, row);

    await this.db.runAsync(
      `INSERT INTO transactions (
        id, space_id, kind, amount_enc, amount_sort_minor, currency,
        account_id, to_account_id, to_amount_enc, to_amount_sort_minor,
        category_id, note_enc, note_norm, occurred_at_ms, date_ymd, month_ym,
        created_at_ms, updated_at_ms, row_mac
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        row.space_id,
        row.kind,
        row.amount_enc,
        row.amount_sort_minor,
        row.currency,
        row.account_id,
        row.to_account_id,
        row.to_amount_enc,
        row.to_amount_sort_minor,
        row.category_id,
        row.note_enc,
        row.note_norm,
        row.occurred_at_ms,
        row.date_ymd,
        row.month_ym,
        Date.now(),
        Date.now(),
        mac,
      ]
    );
  }
}
```

---

## 12. أيقونات اختصارات Android

المطلوب SVG 24×24 monochrome. Android Vector Drawable لا يستخدم SVG مباشرة عادةً، لذلك أضع الاثنين: SVG المصدر، وVector Drawable المكافئ.

### 12.1 `ic_shortcut_expense.svg`

```xml
<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
  <path d="M4.5 7.5H16.5C18.157 7.5 19.5 8.843 19.5 10.5V18.5H7.5C5.843 18.5 4.5 17.157 4.5 15.5V7.5Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M16.5 11.25H20.5V15.75H16.5C15.257 15.75 14.25 14.743 14.25 13.5C14.25 12.257 15.257 11.25 16.5 11.25Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M9 8.75V4.75" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M6.75 7L9 4.75L11.25 7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
```

Vector Drawable:

```xml
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:pathData="M4.5,7.5H16.5C18.157,7.5 19.5,8.843 19.5,10.5V18.5H7.5C5.843,18.5 4.5,17.157 4.5,15.5V7.5Z"
        android:fillColor="@android:color/transparent"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="1.8"
        android:strokeLineJoin="round"/>
    <path
        android:pathData="M16.5,11.25H20.5V15.75H16.5C15.257,15.75 14.25,14.743 14.25,13.5C14.25,12.257 15.257,11.25 16.5,11.25Z"
        android:fillColor="@android:color/transparent"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="1.8"
        android:strokeLineJoin="round"/>
    <path
        android:pathData="M9,8.75V4.75"
        android:fillColor="@android:color/transparent"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="1.8"
        android:strokeLineCap="round"/>
    <path
        android:pathData="M6.75,7L9,4.75L11.25,7"
        android:fillColor="@android:color/transparent"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="1.8"
        android:strokeLineCap="round"
        android:strokeLineJoin="round"/>
</vector>
```

### 12.2 `ic_shortcut_income.svg`

```xml
<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
  <path d="M4.5 18.5H19.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M7 15.5L16.75 5.75" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M11.5 5.75H16.75V11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M6.5 10.5H10.25C11.493 10.5 12.5 11.507 12.5 12.75V18.5H6.5V10.5Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
</svg>
```

Vector Drawable:

```xml
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:pathData="M4.5,18.5H19.5"
        android:fillColor="@android:color/transparent"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="1.8"
        android:strokeLineCap="round"/>
    <path
        android:pathData="M7,15.5L16.75,5.75"
        android:fillColor="@android:color/transparent"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="1.8"
        android:strokeLineCap="round"/>
    <path
        android:pathData="M11.5,5.75H16.75V11"
        android:fillColor="@android:color/transparent"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="1.8"
        android:strokeLineCap="round"
        android:strokeLineJoin="round"/>
    <path
        android:pathData="M6.5,10.5H10.25C11.493,10.5 12.5,11.507 12.5,12.75V18.5H6.5V10.5Z"
        android:fillColor="@android:color/transparent"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="1.8"
        android:strokeLineJoin="round"/>
</vector>
```

### 12.3 `ic_shortcut_transfer.svg`

```xml
<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
  <path d="M6 8.25H18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M15.75 6L18 8.25L15.75 10.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M18 15.75H6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M8.25 13.5L6 15.75L8.25 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M4.5 5.5H19.5V18.5H4.5V5.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" opacity="0.9"/>
</svg>
```

Vector Drawable:

```xml
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:pathData="M6,8.25H18"
        android:fillColor="@android:color/transparent"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="1.8"
        android:strokeLineCap="round"/>
    <path
        android:pathData="M15.75,6L18,8.25L15.75,10.5"
        android:fillColor="@android:color/transparent"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="1.8"
        android:strokeLineCap="round"
        android:strokeLineJoin="round"/>
    <path
        android:pathData="M18,15.75H6"
        android:fillColor="@android:color/transparent"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="1.8"
        android:strokeLineCap="round"/>
    <path
        android:pathData="M8.25,13.5L6,15.75L8.25,18"
        android:fillColor="@android:color/transparent"
        android:strokeColor="#FFFFFFFF"
        android:strokeWidth="1.8"
        android:strokeLineCap="round"
        android:strokeLineJoin="round"/>
    <path
        android:pathData="M4.5,5.5H19.5V18.5H4.5V5.5Z"
        android:fillColor="@android:color/transparent"
        android:strokeColor="#E6FFFFFF"
        android:strokeWidth="1.4"
        android:strokeLineJoin="round"/>
</vector>
```

---

## 13. Android App Shortcuts

بما أن `scheme` هو `mahfazati` في `app.json` [1]، استخدم deep links:

```xml
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
    <shortcut
        android:shortcutId="add_expense"
        android:enabled="true"
        android:icon="@drawable/ic_shortcut_expense"
        android:shortcutShortLabel="@string/shortcut_expense_short"
        android:shortcutLongLabel="@string/shortcut_expense_long">
        <intent
            android:action="android.intent.action.VIEW"
            android:data="mahfazati://tx-new?kind=expense&amp;source=shortcut" />
    </shortcut>

    <shortcut
        android:shortcutId="add_income"
        android:enabled="true"
        android:icon="@drawable/ic_shortcut_income"
        android:shortcutShortLabel="@string/shortcut_income_short"
        android:shortcutLongLabel="@string/shortcut_income_long">
        <intent
            android:action="android.intent.action.VIEW"
            android:data="mahfazati://tx-new?kind=income&amp;source=shortcut" />
    </shortcut>

    <shortcut
        android:shortcutId="add_transfer"
        android:enabled="true"
        android:icon="@drawable/ic_shortcut_transfer"
        android:shortcutShortLabel="@string/shortcut_transfer_short"
        android:shortcutLongLabel="@string/shortcut_transfer_long">
        <intent
            android:action="android.intent.action.VIEW"
            android:data="mahfazati://tx-new?kind=transfer&amp;source=shortcut" />
    </shortcut>
</shortcuts>
```

السلوك المطلوب:

1. ضغط مطول على أيقونة التطبيق.
2. اختيار مصروف أو دخل.
3. فتح `tx-new` والنوع محدد مسبقاً.
4. إدخال المبلغ ثم حفظ.

إذا كان التطبيق مقفلاً، يجب أن تحفظ `pendingShortcutIntent` ثم تكمل بعد PIN/biometric بدلاً من فتح الرئيسية.

---

## 14. خطة التنفيذ

| المرحلة | المدة | النتيجة |
|---|---:|---|
| إضافة `expo-sqlite` وفتح DB وWAL | يوم | قاعدة تعمل دون تغيير الواجهة |
| إضافة schema وmigrations | يومان | جداول وفهارس جاهزة |
| إضافة row crypto وMAC | يومان | تشفير حقول وحماية تلاعب |
| بناء repositories | 4 أيام | تخزين معزول عن الشاشات |
| adapter للـStore الحالي | يومان | الشاشات تعمل دون معرفة SQLite |
| محرك الهجرة والتحقق | 4 أيام | نقل آمن من JSON |
| اختبارات 100k | يومان | أداء وتقارير وحساب أرصدة |
| App shortcuts | يوم | اختصارات Android |
| اختبار أجهزة حقيقية | يومان | Xiaomi + arm64-v8a + تابلت |

الإجمالي الواقعي: **18 إلى 22 يوم عمل**.

---

## 15. اختبارات القبول

- [ ] فتح DB يضبط `foreign_keys = ON`.
- [ ] فتح DB يضبط `journal_mode = WAL`.
- [ ] كل إدخال حساس يملك `row_mac`.
- [ ] تعديل يدوي في `amount_sort_minor` يسبب فشل MAC.
- [ ] تعديل يدوي في `account_id` يسبب فشل MAC.
- [ ] 100,000 حركة تُعرض بالـcursor دون `OFFSET`.
- [ ] تقارير الشهر لا تستخدم floats.
- [ ] splits مجموعها يساوي الحركة بـBigInt.
- [ ] حذف مساحة يمسح كل صفوفها عبر cascade.
- [ ] حذف user يمسح spaces التابعة فقط.
- [ ] حذف account مرتبط بحركات يفشل أو يستخدم مسار cascade صريح.
- [ ] الهجرة تنجو من إغلاق قسري أثناء النسخ.
- [ ] JSON القديم يبقى صالحاً بعد فشل الهجرة.
- [ ] rollback يرجع إلى `legacy-json`.
- [ ] فتح التطبيق بعد `activated` يستخدم SQLite.
- [ ] الاختصارات تفتح `tx-new` بعد القفل.
- [ ] لا توجد مكتبات native crypto جديدة.
- [ ] `arm64-v8a` موجود في build.
- [ ] Android backup يبقى disabled كما هو في `app.json` [1].

---

## 16. قرارات لا تؤجل

1. **لا SQLCipher في v3.5.0.** تشفير الحقول كافٍ ويقلل مخاطر البناء.
2. **لا حذف لـJSON القديم في نفس الإصدار.** احتفظ به كخطة تراجع.
3. **لا تغيّر نماذج الواجهة الآن.** استخدم mappers.
4. **لا تستخدم floats نهائياً.** الجمع والتحقق بـBigInt.
5. **لا تعتمد على `OFFSET` للحركات.** Cursor فقط.
6. **لا تحفظ field ciphertext دون MAC.** كل حقل حساس له MAC داخلي وكل صف له row_mac.
7. **لا تشفر حقول الفهرسة.** بل احمها بـrow_mac.
8. **لا تفتح SQLite من كل شاشة.** افتحها مرة عبر repository bundle.

---

## 17. المصادر

[1] إعدادات Expo وAndroid وscheme وallowBackup في `app.json`:  
https://raw.githubusercontent.com/qusaykhadour/mahfazati/main/app.json

[2] اعتماديات المشروع في `package.json`:  
https://raw.githubusercontent.com/qusaykhadour/mahfazati/main/package.json

[3] بنية `src` في المستودع:  
https://github.com/qusaykhadour/mahfazati/tree/main/src

[7] بنية `src/lib`:  
https://github.com/qusaykhadour/mahfazati/tree/main/src/lib

[8] نماذج البيانات الحالية `src/lib/types.ts`:  
https://raw.githubusercontent.com/qusaykhadour/mahfazati/main/src/lib/types.ts

[11] طبقة التشفير الحالية `src/lib/crypt.ts`:  
https://raw.githubusercontent.com/qusaykhadour/mahfazati/main/src/lib/crypt.ts

[12] طبقة التخزين الحالية `src/lib/storage.ts`:  
https://raw.githubusercontent.com/qusaykhadour/mahfazati/main/src/lib/storage.ts

[13] طبقة المستخدمين والمساحات `src/lib/profiles.ts`:  
https://raw.githubusercontent.com/qusaykhadour/mahfazati/main/src/lib/profiles.ts

[21] StoreProvider وعمليات الواجهة الحالية `src/lib/store.tsx`:  
https://raw.githubusercontent.com/qusaykhadour/mahfazati/main/src/lib/store.tsx

[22] Changelog v3.3.0 وملاحظة أن SQLite غير مستخدم حالياً:  
https://raw.githubusercontent.com/qusaykhadour/mahfazati/main/CHANGELOG.md

[24] شاشات التطبيق الحالية في `src/app`:  
https://github.com/qusaykhadour/mahfazati/tree/main/src/app

[25] وثائق `expo-sqlite`، WAL، prepared statements، وخيار SQLCipher:  
https://docs.expo.dev/versions/latest/sdk/sqlite/

# Next steps

1. ثبّت `expo-sqlite` بإصدار SDK 58.
2. أضف `src/data/db/schema.ts` و`sqlite.ts`.
3. أضف `row-crypto.ts` و`row-mac.ts`.
4. نفّذ repositories بالواجهات أعلاه.
5. اربط `StoreProvider` بـRepositoryBundle دون تغيير الشاشات.
6. نفّذ `migrateActiveSpaceToSQLiteV35`.
7. شغّل اختبار 100,000 حركة قبل أي release.
8. أضف App Shortcuts والأيقونات الثلاث.
9. اطرح v3.5.0 كتحديث staged rollout مع fallback إلى JSON القديم.
