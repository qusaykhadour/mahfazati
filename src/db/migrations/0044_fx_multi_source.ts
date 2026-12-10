/**
 * هجرة 0044: مصادر متعددة لأسعار الصرف (FX Multi-Source) — WS-E
 *
 * ثلاثة جداول مستقلة عن المخطط الرئيسي (نمط 0041/0043):
 *  ١) `fx_rate_sources` — سجل مزوّدات الأسعار: الدور (primary/fallback)،
 *     الأولوية، التفعيل، وحالة قاطع الدائرة وآخر نجاح/فشل.
 *  ٢) `fx_rate_snapshots` — لقطات الأسعار المعتمدة: **كل المبالغ/الأسعار
 *     النصية TEXT** (`buy_scaled`/`sell_scaled` BigInt مُسلسلة + `scale`)
 *     لتجنّب أي فقدان دقة REAL، مع `source_id` + `fetched_at_ms` للشفافية
 *     و`epoch_id` لحقبة التسعير — الحركات التاريخية لا تُمسّ عند إعادة التقييم.
 *  ٣) `fx_reform_state` — حالة حارس حذف الأصفار/إعادة التقييم لكل
 *     (مساحة، عملة، سوق): الحالة المقيدة CHECK، مضاعف الرصد، المرشّح
 *     المعلّق (previous/candidate كنص BigInt)، المصادر المتفقة، وأطواق
 *     الرصد/الحسم.
 *
 * التراجع يحذف الجداول الثلاثة كاملاً — لا بيانات أخرى خارجها.
 */

import { Migration, MigrationContext } from '../../core/contracts';
import { SqliteHandle } from '../schema';

/** اسم جدول سجل المزوّدات */
export const FX_RATE_SOURCES_TABLE = 'fx_rate_sources';
/** اسم جدول لقطات الأسعار المعتمدة */
export const FX_RATE_SNAPSHOTS_TABLE = 'fx_rate_snapshots';
/** اسم جدول حالة إصلاح العملة */
export const FX_REFORM_STATE_TABLE = 'fx_reform_state';
/** اسم فهرس البحث في اللقطات */
export const FX_RATE_SNAPSHOTS_KEY_INDEX = 'idx_fx_rate_snapshots_key';

/**
 * نصوص DDL الإنشاء — المصدر الوحيد للحقيقة (`CREATE TABLE IF NOT EXISTS`
 * تجعل الاستخدام مكررآمنًا). جميع أسعار/مبالغ اللقطات TEXT عمداً.
 */
export const FX_MULTI_SOURCE_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS ${FX_RATE_SOURCES_TABLE} (
    source_id TEXT PRIMARY KEY NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL CHECK (role IN ('primary', 'fallback')),
    url TEXT NOT NULL DEFAULT '',
    priority INTEGER NOT NULL DEFAULT 100,
    enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    circuit_state TEXT NOT NULL DEFAULT 'closed' CHECK (
      circuit_state IN ('closed', 'open', 'half-open')
    ),
    last_success_at_ms INTEGER,
    last_failure_at_ms INTEGER,
    created_at_ms INTEGER NOT NULL DEFAULT 0,
    updated_at_ms INTEGER NOT NULL DEFAULT 0
  );`,
  `CREATE TABLE IF NOT EXISTS ${FX_RATE_SNAPSHOTS_TABLE} (
    snapshot_id INTEGER PRIMARY KEY AUTOINCREMENT,
    space_id TEXT NOT NULL,
    currency TEXT NOT NULL,
    market TEXT NOT NULL CHECK (market IN ('parallel', 'official')),
    buy_scaled TEXT NOT NULL,
    sell_scaled TEXT NOT NULL,
    scale INTEGER NOT NULL DEFAULT 1000000,
    source_id TEXT NOT NULL,
    contributing_sources TEXT NOT NULL DEFAULT '[]',
    fetched_at_ms INTEGER NOT NULL,
    approved_at_ms INTEGER NOT NULL,
    epoch_id INTEGER NOT NULL DEFAULT 0
  );`,
  `CREATE INDEX IF NOT EXISTS ${FX_RATE_SNAPSHOTS_KEY_INDEX} ON ${FX_RATE_SNAPSHOTS_TABLE} (
    space_id, currency, market, epoch_id, approved_at_ms
  );`,
  `CREATE TABLE IF NOT EXISTS ${FX_REFORM_STATE_TABLE} (
    space_id TEXT NOT NULL,
    currency TEXT NOT NULL,
    market TEXT NOT NULL CHECK (market IN ('parallel', 'official')),
    state TEXT NOT NULL DEFAULT 'idle' CHECK (
      state IN ('idle', 'detected', 'confirmed', 'rejected')
    ),
    epoch_id INTEGER NOT NULL DEFAULT 0,
    detected_multiple TEXT,
    pending_previous_buy TEXT,
    pending_candidate_buy TEXT,
    pending_previous_sell TEXT,
    pending_candidate_sell TEXT,
    agreeing_sources TEXT NOT NULL DEFAULT '[]',
    detected_at_ms INTEGER,
    resolved_at_ms INTEGER,
    PRIMARY KEY (space_id, currency, market)
  );`,
];

export const migration_0044_fx_multi_source: Migration = {
  id: 'swarm-0044-fx-multi-source',
  description: 'FX multi-source v1 schema (RateProvider registry, quotes, sources)',
  runOrder: 44,
  async up(_ctx: MigrationContext) {
    // نمط 0041/0043: المقبض يُقرأ من السياق عبر إسناد غير مضمون في عقد MigrationContext
    const db = _ctx as unknown as { db: SqliteHandle };
    for (const ddl of FX_MULTI_SOURCE_DDL) {
      await (db.db as SqliteHandle).execAsync(ddl);
    }
  },
  async down(_ctx: MigrationContext) {
    const db = _ctx as unknown as { db: SqliteHandle };
    await (db.db as SqliteHandle).execAsync(
      `DROP TABLE IF EXISTS ${FX_REFORM_STATE_TABLE};`
    );
    await (db.db as SqliteHandle).execAsync(
      `DROP TABLE IF EXISTS ${FX_RATE_SNAPSHOTS_TABLE};`
    );
    await (db.db as SqliteHandle).execAsync(
      `DROP TABLE IF EXISTS ${FX_RATE_SOURCES_TABLE};`
    );
  },
};
