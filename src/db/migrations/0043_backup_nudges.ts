/**
 * هجرة 0043: حالة تنبيهات النسخ الاحتياطي (Backup Nudges) — WS-C
 *
 * جدولان مستقلان عن المخطط الرئيسي (نمط `_swarm_migrations` في 0040):
 *  ١) `_backup_nudge_state` — حالة التذكير لكل مساحة (NudgeState في العقود):
 *     آخر إظهار `last_shown_at_ms`، وعدد مرات التجاهل `dismiss_count`،
 *     وتأجيل `snoozed_until_ms` (فارغ = لا تأجيل).
 *  ٢) `_backup_verified_exports` — آخر تصدير **متحقَّق منه** لكل مساحة:
 *     الطابع الزمني `last_verified_export_at_ms` ومسار الملف `last_verified_path`.
 *
 * ملاحظة: الجداول حالة تشغيلية (نظيفة) — لا تحمل بيانات مالية ولا مفاتيح،
 * لذلك تُسجَّل قيمها صريحة بلا تشفير على مستوى الحقل.
 */

import { Migration, MigrationContext } from '../../core/contracts';
import { SqliteHandle } from '../schema';

/** اسم جدول حالة التذكير */
export const BACKUP_NUDGE_STATE_TABLE = '_backup_nudge_state';
/** اسم جدول آخر تصدير متحقَّق منه */
export const BACKUP_VERIFIED_EXPORTS_TABLE = '_backup_verified_exports';

/**
 * نصوص DDL الإنشاء — المصدر الوحيد للحقيقة؛ تستخدمها الهجرة وطبقة الحالة
 * معاً (`CREATE TABLE IF NOT EXISTS` تجعل الاستخدام مكررآمنًا).
 */
export const BACKUP_NUDGES_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS ${BACKUP_NUDGE_STATE_TABLE} (
    space_id TEXT PRIMARY KEY NOT NULL,
    last_shown_at_ms INTEGER,
    dismiss_count INTEGER NOT NULL DEFAULT 0,
    snoozed_until_ms INTEGER
  );`,
  `CREATE TABLE IF NOT EXISTS ${BACKUP_VERIFIED_EXPORTS_TABLE} (
    space_id TEXT PRIMARY KEY NOT NULL,
    last_verified_export_at_ms INTEGER NOT NULL,
    last_verified_path TEXT
  );`,
];

export const migration_0043_backup_nudges: Migration = {
  id: 'swarm-0043-backup-nudges',
  description: 'Backup nudge v1 schema (NudgeState, scheduling, dismissals)',
  runOrder: 43,
  async up(_ctx: MigrationContext) {
    // نمط 0040: المقبض يُقرأ من السياق عبر إسناد غير مضمون في عقد MigrationContext
    const db = _ctx as unknown as { db: SqliteHandle };
    for (const ddl of BACKUP_NUDGES_DDL) {
      await (db.db as SqliteHandle).execAsync(ddl);
    }
  },
  async down(_ctx: MigrationContext) {
    const db = _ctx as unknown as { db: SqliteHandle };
    await (db.db as SqliteHandle).execAsync(
      `DROP TABLE IF EXISTS ${BACKUP_NUDGE_STATE_TABLE};`
    );
    await (db.db as SqliteHandle).execAsync(
      `DROP TABLE IF EXISTS ${BACKUP_VERIFIED_EXPORTS_TABLE};`
    );
  },
};
