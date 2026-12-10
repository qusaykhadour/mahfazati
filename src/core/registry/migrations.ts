/**
 * سجل الهجرات (Migrations Registry) — WS-0
 *
 * يدير هجرات قاعدة البيانات، بما في ذلك هجرات السرب (swarm migrations)
 * لجدول `_swarm_migrations` المستقل عن المخطط الرئيسي.
 */

import { Migration, MigrationContext } from '../contracts';
import { SqliteHandle } from '../../db/schema';

const migrations = new Map<string, Migration>();

/** يسجل هجرة */
export function registerMigration(migration: Migration): void {
  if (migrations.has(migration.id)) {
    throw new Error(`migration-duplicate: ${migration.id}`);
  }
  migrations.set(migration.id, migration);
}

/** يحصل على هجرة بالمعرف */
export function getMigration(id: string): Migration | undefined {
  return migrations.get(id);
}

/** يحصل على جميع الهجرات مرتبة حسب `runOrder` */
export function getAllMigrations(): Migration[] {
  return Array.from(migrations.values()).sort((a, b) => a.runOrder - b.runOrder);
}

/** يشغّل هجرات السرب (Swarm Migrations) لجدول `_swarm_migrations` */
export async function runSwarmMigrations(
  db: SqliteHandle,
  ctx: MigrationContext
): Promise<void> {
  // إنشاء جدول _swarm_migrations إذا لم يكن موجوداً
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS _swarm_migrations (
      id TEXT PRIMARY KEY NOT NULL,
      description TEXT NOT NULL,
      run_order INTEGER NOT NULL,
      applied_at_ms INTEGER NOT NULL,
      checksum TEXT NOT NULL
    );
  `);

  const swarmMigrations = getAllMigrations().filter((m) => m.id.startsWith('swarm-'));
  const applied = await db.getAllAsync<{ id: string; checksum: string }>(
    'SELECT id, checksum FROM _swarm_migrations'
  );
  const appliedMap = new Map(applied.map((r) => [r.id, r.checksum]));

  for (const migration of swarmMigrations) {
    const existing = appliedMap.get(migration.id);
    const checksum = await computeMigrationChecksum(migration);

    if (existing) {
      if (existing !== checksum) {
        throw new Error(`swarm-migration-checksum-mismatch: ${migration.id}`);
      }
      continue; // مطبق بالفعل
    }

    // تطبيق الهجرة
    await migration.up(ctx);

    // تسجيل التطبيق
    await db.runAsync(
      'INSERT INTO _swarm_migrations (id, description, run_order, applied_at_ms, checksum) VALUES (?, ?, ?, ?, ?)',
      [migration.id, migration.description, migration.runOrder, ctx.now(), checksum]
    );
  }
}

/** يحسب بصمة للهجرة (للكشف عن التغييرات) */
async function computeMigrationChecksum(migration: Migration): Promise<string> {
  // بصمة بسيطة تعتمد على الوصف ورقم الترتيب
  const data = `${migration.id}|${migration.description}|${migration.runOrder}`;
  const encoder = new TextEncoder();
  const buffer = await crypto.subtle.digest('SHA-256', encoder.encode(data));
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** للاختبارات فقط: إعادة الضبط */
export function __resetMigrationsForTests(): void {
  migrations.clear();
}