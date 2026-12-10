/**
 * هجرة 0045: الرؤى والتحليلات (Insights L1) — WS-F
 *
 * ينشئ جدولَي التخزين المحلي لنتائج التحليل الإحصائي:
 *  - `insights_cache`: كل رؤية بمعرّف حتمي (مولّد من محتوى التحليل — FNV-1a)
 *    `id TEXT PRIMARY KEY`، ونوعها وشدّتها مقيّدان بـ CHECK على قيم العقد،
 *    والدليل `evidence_json` (يشمل `txIds` وقيم BigInt النصية كاملة التتبع).
 *  - `insight_runs`: سجل تشغيلات التحليل (عدد الحركات `tx_count` كسلسلة BigInt
 *    TEXT، والحالة، والنتائج مجمّعة JSON).
 *
 * كل الأرقام المالية TEXT (سلاسل BigInt) لتجنّب أي فقدان دقة من REAL.
 * نمط 0041 نفسه (Migration + ctx.db). التراجع يحذف الجدولين كاملاً — النتائج
 * مشتقة من البيانات الأصلية وقابلة لإعادة الحساب في أي وقت.
 */

import { Migration, MigrationContext } from '../../core/contracts';
import { SqliteHandle } from '../schema';

export const migration_0045_insights: Migration = {
  id: 'swarm-0045-insights',
  description: 'Insights L1 schema (Insight, InsightEvidence, computation results)',
  runOrder: 45,
  async up(_ctx: MigrationContext) {
    const db = _ctx as unknown as { db: SqliteHandle };
    await (db.db as SqliteHandle).execAsync(`
      CREATE TABLE IF NOT EXISTS insights_cache (
        id TEXT PRIMARY KEY NOT NULL,
        kind TEXT NOT NULL CHECK (
          kind IN ('spending', 'income', 'savings', 'debt', 'fx', 'budget', 'pattern')
        ),
        severity TEXT NOT NULL CHECK (
          severity IN ('info', 'warning', 'critical')
        ),
        title TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        evidence_json TEXT NOT NULL DEFAULT '[]',
        actionable INTEGER NOT NULL DEFAULT 0 CHECK (
          actionable IN (0, 1)
        ),
        computed_at_ms INTEGER NOT NULL DEFAULT 0,
        space_id TEXT NOT NULL
      );
    `);
    await (db.db as SqliteHandle).execAsync(`
      CREATE TABLE IF NOT EXISTS insight_runs (
        id TEXT PRIMARY KEY NOT NULL,
        space_id TEXT NOT NULL,
        started_at_ms INTEGER NOT NULL DEFAULT 0,
        finished_at_ms INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL CHECK (
          status IN ('ok', 'insufficient-data', 'error')
        ),
        tx_count TEXT NOT NULL DEFAULT '0',
        insights_json TEXT NOT NULL DEFAULT '[]',
        error TEXT
      );
    `);
  },
  async down(_ctx: MigrationContext) {
    const db = _ctx as unknown as { db: SqliteHandle };
    await (db.db as SqliteHandle).execAsync(
      'DROP TABLE IF EXISTS insights_cache; DROP TABLE IF EXISTS insight_runs;'
    );
  },
};