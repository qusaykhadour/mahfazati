/**
 * هجرة 0042: كاش الجلسات (Session Cache) — WS-D
 *
 * جدول metadata خفيف `session_cache_meta` يوثّق حالة كاش الذاكرة لكل مساحة:
 *  - `space_id` مفتاح أساسي.
 *  - `cached_at_ms` طابع آخر تعبئة/تحديث.
 *  - `entry_count` عدد المدخلات الحية وقت التوثيق.
 *  - `epoch` حقبة القفل التي بُني الكاش عندها.
 *
 * الذاكرة هي التخزين الفعلي للسجلات (انظر `src/cache/sessionRecordCache`)
 * — فلا تُخزَّن أي سجلات مشفرة/مفكوكة هنا، والهجرة توثّق الحالة فقط.
 * نمط 0041 نفسه (Migration + ctx.db)؛ التراجع يحذف الجدول كاملاً.
 */

import { Migration, MigrationContext } from '../../core/contracts';
import { SqliteHandle } from '../schema';

export const migration_0042_session_cache: Migration = {
  id: 'swarm-0042-session-cache',
  description: 'Session cache v1 schema (CachedRecord, TTL, invalidation)',
  runOrder: 42,
  async up(_ctx: MigrationContext) {
    const db = _ctx as unknown as { db: SqliteHandle };
    await (db.db as SqliteHandle).execAsync(`
      CREATE TABLE IF NOT EXISTS session_cache_meta (
        space_id TEXT PRIMARY KEY NOT NULL,
        cached_at_ms INTEGER NOT NULL DEFAULT 0,
        entry_count INTEGER NOT NULL DEFAULT 0,
        epoch INTEGER NOT NULL DEFAULT 0
      );
    `);
  },
  async down(_ctx: MigrationContext) {
    const db = _ctx as unknown as { db: SqliteHandle };
    await (db.db as SqliteHandle).execAsync('DROP TABLE IF EXISTS session_cache_meta;');
  },
};
