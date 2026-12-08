/**
 * فتح اتصال SQLite (WAL) + معاملات ذرية + محوّل الواجهة.
 *
 * ممنوع هنا وفوق كل `src/db`: استيراد `expo-sqlite` استيراداً ثابتاً أعلى الملف.
 * السبب: الاختبارات تعمل في node بلا الوحدة الأصلية، وأي استيراد ثابت يُفشل
 * تحميل الوحدة كلها. لذلك يُستورد المشغّل **ديناميكياً داخل** `openMahfazatiDb`.
 *
 * @module db/connection
 */

import {
  DB_NAME,
  ensureSchema,
  PRAGMA_STATEMENTS,
  type SqliteHandle,
} from './schema';

/* ==================== الواجهة الأصلية (جزئية) ==================== */

interface ExpoRunResult {
  lastInsertRowId: number;
  changes: number;
}

/** مجموعة جزئية من `expo-sqlite` كما نستعملها — بلا استيراد أنواع أصلية */
interface ExpoDatabaseLike {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: unknown[]): Promise<ExpoRunResult>;
  getAllAsync<T>(sql: string, params?: unknown[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params?: unknown[]): Promise<T | null>;
  withExclusiveTransactionAsync?(task: (txn: ExpoDatabaseLike) => Promise<void>): Promise<void>;
  closeAsync?(): Promise<void>;
}

interface ExpoSqliteLike {
  openDatabaseAsync(name: string): Promise<ExpoDatabaseLike>;
}

/** يلفّ قاعدة expo الحقيقية في واجهتنا الضيّقة (تمرير المعاملات كمصفوفة) */
export function adaptSqliteDatabase(db: ExpoDatabaseLike): SqliteHandle {
  const handle: SqliteHandle = {
    execAsync: (sql) => db.execAsync(sql),
    runAsync: (sql, params) => db.runAsync(sql, params ?? []),
    getAllAsync: <T>(sql: string, params?: (string | number | null)[]) =>
      db.getAllAsync<T>(sql, params ?? []),
    getFirstAsync: <T>(sql: string, params?: (string | number | null)[]) =>
      db.getFirstAsync<T>(sql, params ?? []),
  };
  if (typeof db.withExclusiveTransactionAsync === 'function') {
    handle.withExclusiveTransactionAsync = async (task) => {
      await db.withExclusiveTransactionAsync!(async (txn) => {
        await task(adaptSqliteDatabase(txn));
      });
    };
  }
  return handle;
}

/* ==================== الحالة العامة للاتصال ==================== */

interface ConnectionState {
  handle: SqliteHandle;
  raw: ExpoDatabaseLike;
}

let openPromise: Promise<SqliteHandle> | null = null;
let current: ConnectionState | null = null;

export interface OpenOptions {
  /** اسم ملف بديل (الاختبارات تفتح اسمًا منفصلاً) */
  name?: string;
  /** false = لا تطبّق المخطط (لاختبار PRAGMA فقط) */
  ensureSchema?: boolean;
  /** ساعة قابلة للحقن لسجل الهجرة */
  now?: () => number;
}

/**
 * يفتح قاعدة التطبيق مرة واحدة لكل عملية (idempotent) ويطبّق PRAGMA ثم المخطط.
 * أول نداء يُنشئ الاتصال؛ النداءات التالية تُعيد نفس المقبض.
 */
export async function openMahfazatiDb(opts?: OpenOptions): Promise<SqliteHandle> {
  if (openPromise) return openPromise;

  openPromise = (async () => {
    const mod = (await import('expo-sqlite')) as unknown as ExpoSqliteLike;
    const raw = await mod.openDatabaseAsync(opts?.name ?? DB_NAME);
    const handle = adaptSqliteDatabase(raw);

    // PRAGMA بعد كل فتح — قبل أي معاملة
    for (const statement of PRAGMA_STATEMENTS) {
      await handle.execAsync(`${statement};`);
    }
    if (opts?.ensureSchema !== false) {
      await ensureSchema(handle, opts?.now ? { now: opts.now } : undefined);
    }
    current = { handle, raw };
    return handle;
  })();

  try {
    return await openPromise;
  } catch (error) {
    // فشل الفتح لا يجب أن يُبقي وعداً مرفوضاً في الذاكرة
    openPromise = null;
    current = null;
    throw error;
  }
}

/** المقبض المفتوح حالياً (null قبل أول فتح) */
export function getOpenHandle(): SqliteHandle | null {
  return current?.handle ?? null;
}

/** يغلق الاتصال — أفضل جهد، لا يرمي */
export async function closeMahfazatiDb(): Promise<void> {
  const state = current;
  current = null;
  openPromise = null;
  if (!state) return;
  try {
    await state.raw.closeAsync?.();
  } catch {
    // إغلاق فاشل لا يُسقط التطبيق — الملف يبقى سليماً على أي حال
  }
}

/** للاختبارات فقط: تصفير حالة الاتصال بلا لمس أي قاعدة حقيقية */
export function __resetConnectionForTests(): void {
  openPromise = null;
  current = null;
  inTransaction = new WeakSet<object>();
}

/* ==================== المعاملات ==================== */

/**
 * مقابض داخل معاملة جارية. `WeakSet` لأن المقبض كائن؛ يُستخدم لمنع التعشيش:
 * repository داخل هجرة جارية لا يفتح `BEGIN` ثانياً (SQLite يرفض ذلك).
 */
let inTransaction = new WeakSet<object>();

/** هل هذا المقبض داخل معاملة مفتوحة الآن؟ */
export function isInTransaction(handle: SqliteHandle): boolean {
  return inTransaction.has(handle);
}

function enter(handle: SqliteHandle): void {
  inTransaction.add(handle as unknown as object);
}

function leave(handle: SqliteHandle): void {
  inTransaction.delete(handle as unknown as object);
}

/**
 * ينفّذ `task` داخل معاملة ذرية واحدة.
 *
 *  - يفضّل `withExclusiveTransactionAsync` إن توفّرت (آمنة ضد تداخل نداءات JS).
 *  - وإلا فمسار صريح `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`.
 *  - لا يُعشّش أبداً: نداء متداخل على نفس المقبض ينفّذ داخل المعاملة القائمة.
 */
export async function withTransaction<T>(
  handle: SqliteHandle,
  task: (txn: SqliteHandle) => Promise<T>
): Promise<T> {
  if (isInTransaction(handle)) return task(handle);

  const exclusive = handle.withExclusiveTransactionAsync;
  if (typeof exclusive === 'function') {
    let result: T | undefined;
    let completed = false;
    await exclusive.call(handle, async (txn: SqliteHandle) => {
      const inner = txn ?? handle;
      enter(inner);
      enter(handle);
      try {
        // expo-sqlite تفتح **اتصالاً جديداً** للمعاملة الحصرية (useNewConnection)،
        // وPRAGMA الافتتاح لا تُورَّث إليه. `busy_timeout` وحده يُضبط داخل معاملة
        // (foreign_keys/journal_mode لا يُغيّران وسط معاملة)، وهو أهم ما يمنع
        // فشل SQLITE_BUSY فورياً على الاتصال الثاني.
        try {
          await inner.execAsync('PRAGMA busy_timeout = 5000;');
        } catch {
          // أفضل جهد: فشل الـpragma لا يوقف المعاملة
        }
        result = await task(inner);
        completed = true;
      } finally {
        leave(inner);
        leave(handle);
      }
    });
    if (!completed) throw new Error('transaction-not-committed');
    return result as T;
  }

  await handle.execAsync('BEGIN IMMEDIATE');
  enter(handle);
  try {
    const value = await task(handle);
    await handle.execAsync('COMMIT');
    return value;
  } catch (error) {
    try {
      await handle.execAsync('ROLLBACK');
    } catch {
      // rollback فاشل لا يُخفي الخطأ الأصلي
    }
    throw error;
  } finally {
    leave(handle);
  }
}
