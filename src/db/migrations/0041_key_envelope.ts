/**
 * هجرة 0041: جدول حالة ترقية مغلفات المفاتيح (Key Envelope) — WS-A
 *
 * ينشئ `key_envelope_state` — مخزن آلة الحالة S0..S3 لكل مساحة:
 *  - الحالة (`state`) ومقيد بالقيم الأربع الصريحة عبر CHECK.
 *  - المغلّف `EnvelopeV1` محفوظ كـ JSON (`env_json`) — الحقول كما في العقود:
 *    v/alg/kid/iv/ct/mac/createdAt/purpose.
 *  - canary التحقق (`canary_json`) + ملح K_pin (`salt_pin`) + الدورات (`rounds`).
 *  - علم دعوة ترقية PIN (`pin_upgrade_offered`) وطابع زمني (`updated_at_ms`).
 *
 * نمط 0040 نفسه (Migration + ctx.db). التراجع يحذف الجدول كاملاً — بيانات
 * المغلّف لا شيء خارج هذا الجدول (المفاتيح القديمة في SecureStore لا يمسها).
 */

import { Migration, MigrationContext } from '../../core/contracts';
import { SqliteHandle } from '../schema';

export const migration_0041_key_envelope: Migration = {
  id: 'swarm-0041-key-envelope',
  description: 'Key envelope v1 schema (EnvelopeV1, key rotation, epoch binding)',
  runOrder: 41,
  async up(_ctx: MigrationContext) {
    const db = _ctx as unknown as { db: SqliteHandle };
    await (db.db as SqliteHandle).execAsync(`
      CREATE TABLE IF NOT EXISTS key_envelope_state (
        space_id TEXT PRIMARY KEY NOT NULL,
        state TEXT NOT NULL CHECK (
          state IN ('S0_LEGACY', 'S1_STAGED', 'S2_VERIFIED', 'S3_COMMITTED')
        ),
        env_json TEXT,
        canary_json TEXT,
        salt_pin TEXT NOT NULL DEFAULT '',
        rounds INTEGER NOT NULL DEFAULT 0,
        pin_upgrade_offered INTEGER NOT NULL DEFAULT 0 CHECK (
          pin_upgrade_offered IN (0, 1)
        ),
        updated_at_ms INTEGER NOT NULL DEFAULT 0
      );
    `);
  },
  async down(_ctx: MigrationContext) {
    const db = _ctx as unknown as { db: SqliteHandle };
    await (db.db as SqliteHandle).execAsync('DROP TABLE IF EXISTS key_envelope_state;');
  },
};