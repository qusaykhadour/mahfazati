/**
 * هجرة 0040: إنشاء جدول `_swarm_migrations` — WS-0
 *
 * جدول مستقل عن مخطط التطبيق الرئيسي لتتبع هجرات السرب (swarm migrations).
 */

import { Migration, MigrationContext } from '../../core/contracts';
import { SqliteHandle } from '../schema';

export const migration_0040_swarm_meta: Migration = {
  id: 'swarm-0040-meta',
  description: 'Create _swarm_migrations table for tracking swarm migrations',
  runOrder: 40,
  async up(ctx: MigrationContext) {
    const db = ctx as unknown as { db: SqliteHandle };
    // الجدول يُنشأ في runSwarmMigrations، لكننا نضمن وجوده هنا أيضاً
    await (db.db as SqliteHandle).execAsync(`
      CREATE TABLE IF NOT EXISTS _swarm_migrations (
        id TEXT PRIMARY KEY NOT NULL,
        description TEXT NOT NULL,
        run_order INTEGER NOT NULL,
        applied_at_ms INTEGER NOT NULL,
        checksum TEXT NOT NULL
      );
    `);
  },
  async down(ctx: MigrationContext) {
    const db = ctx as unknown as { db: SqliteHandle };
    await (db.db as SqliteHandle).execAsync('DROP TABLE IF EXISTS _swarm_migrations;');
  },
};