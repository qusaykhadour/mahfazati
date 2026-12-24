/**
 * محول الواجهة القديمة (Legacy Adapter) — WS-0
 *
 * يربط الكود الحالي (crypt.ts, sqlite-crypto.ts, repositories.ts)
 * بالعقود الجديدة (KeySource, AtomicSnapshotWriter, etc.) دون كسر الموجود.
 */

import * as SecureStore from 'expo-secure-store';
import {
  sha256Hex,
  hmacSha256Hex,
  pbkdf2Hex,
  toHex,
  fromHex,
  utf8ToBytes,
} from '../../lib/crypt';
import {
  spaceCryptoKeyNames,
  loadSpaceCryptoKeys,
  SpaceCryptoKeys,
  SpaceKeysResolver,
} from '../../db/sqlite-crypto';
import { SqliteHandle } from '../../db/schema';
import {
  KeySource,
  AtomicSnapshotWriter,
  CacheReader,
  LegacyRateProvider,
  RateQuote,
  ExportReason,
  SnapshotResult,
  NormalizedQuery,
  CachedRecord,
} from '../contracts';
import type { UnixMs } from '../contracts';

/** الربط الفعلي للوظائف القديمة */
export interface LegacyBindings {
  /** تجزئة SHA-256 (من crypt.ts) */
  sha256Hex: typeof sha256Hex;
  /** HMAC-SHA256 (من crypt.ts) */
  hmacSha256Hex: typeof hmacSha256Hex;
  /** PBKDF2-HMAC-SHA256 (من crypt.ts) */
  pbkdf2Hex: typeof pbkdf2Hex;
  /** تحويل إلى hex (من crypt.ts) */
  toHex: typeof toHex;
  /** تحويل من hex (من crypt.ts) */
  fromHex: typeof fromHex;
  /** UTF-8 إلى بايتات (من crypt.ts) */
  utf8ToBytes: typeof utf8ToBytes;
  /** أسماء مفاتيح SecureStore لمساحة (من sqlite-crypto.ts) */
  spaceCryptoKeyNames: typeof spaceCryptoKeyNames;
  /** قراءة مفاتيح مساحة (من sqlite-crypto.ts) */
  loadSpaceCryptoKeys: typeof loadSpaceCryptoKeys;
  /** سرد معرفات المساحات النشطة */
  listSpaceIds: (db: SqliteHandle) => Promise<string[]>;
}

/** المثيل الوحيد للربط — يُملأ عند استدعاء `bindLegacy()` */
let bound: LegacyBindings | null = null;

/** يربط الواجهة القديمة بالعقود الجديدة */
export function bindLegacy(db: SqliteHandle): LegacyBindings {
  if (bound) return bound;

  bound = {
    sha256Hex,
    hmacSha256Hex,
    pbkdf2Hex,
    toHex,
    fromHex,
    utf8ToBytes,
    spaceCryptoKeyNames,
    loadSpaceCryptoKeys,
    listSpaceIds: async (db: SqliteHandle) => {
      const rows = await db.getAllAsync<{ id: string }>(
        'SELECT id FROM spaces WHERE active = 1'
      );
      return rows.map((r: { id: string }) => r.id);
    },
  };

  return bound;
}

/** يحصل على الربط الحالي — يرمي إذا لم يُربط بعد */
export function requireBinding(): LegacyBindings {
  if (!bound) {
    throw new Error('legacy-not-bound: call bindLegacy(db) first');
  }
  return bound;
}

/** يؤكد أن النواة مربوطة — يستخدم في اختبارات التكامل */
export function assertCoreWired(): void {
  requireBinding();
}

/** التنفيذ الافتراضي لـ KeySource — يقرأ من SecureStore عبر spaceCryptoKeyNames */
export function createDefaultKeySource(): KeySource {
  const { spaceCryptoKeyNames, loadSpaceCryptoKeys } = requireBinding();

  return {
    async getActiveKeyMaterial(spaceId: string) {
      const keys = await loadSpaceCryptoKeys(spaceId);
      const names = spaceCryptoKeyNames(spaceId);
      // keyId يُقرأ من SecureStore في loadSpaceCryptoKeys
      return {
        keyId: keys.keyId,
        enc: keys.enc,
        mac: keys.mac,
        epoch: 0, // الإيبوك يُدار منفصلاً عبر UnlockEpoch
      };
    },
    getKeyEpoch() {
      return 0; // يُستبدل بـ UnlockEpoch.current() عند التوصيل الكامل
    },
  };
}

/** التنفيذ الافتراضي لـ AtomicSnapshotWriter — غلاف للمصدّر الحالي */
export function createDefaultAtomicSnapshotWriter(): AtomicSnapshotWriter {
  return {
    async createVerifiedSnapshot(
      reason: ExportReason,
      spaceIds?: string[]
    ): Promise<SnapshotResult> {
      // ملاحظة معمارية (WS-B): هذا الافتراضي عقد توافق فقط ولا ينفّذ تصديراً.
      // مسار النسخ الفعلي عبر SAF موجود في storage.ts؛ نُعيد فشلاً صريحاً
      // بدل ادّعاء نسخة موثّقة غير موجودة.
        return {
          ok: false,
          spaceId: spaceIds?.[0] ?? '',
          reason,
          createdAt: Date.now() as unknown as UnixMs,
          sizeBytes: 0,
          error: 'not-implemented',
        };
    },
    async hasVerifiedBackupForAllSpaces(
      spaceIds: string[]
    ): Promise<boolean> {
      // ملاحظة معمارية (WS-B): لا يستطيع هذا الافتراضي فحص النسخ، فيعيد false
      // دائماً. الفحص الفعلي موجود في مسار النسخ الاحتياطي/الاستيراد القائم.
      return false;
    },
  };
}

/** التنفيذ الافتراضي لـ CacheReader — يمرر الطلب دون كاش */
export function createDefaultCacheReader(): CacheReader {
  return {
    async get(query: NormalizedQuery): Promise<CachedRecord | null> {
      return null; // لا كاش افتراضياً
    },
    async set(query: NormalizedQuery, record: CachedRecord): Promise<void> {
      // لا عملية افتراضياً
    },
    async invalidate(spaceId: string, table?: string): Promise<void> {
      // لا عملية افتراضياً
    },
  };
}

/** التنفيذ الافتراضي لمزوّد الأسعار القديم — priority 0 */
export function createLegacyRateProvider(): LegacyRateProvider {
  return {
    id: 'legacy',
    priority: 0,
    async getQuotes(currencies: string[]): Promise<RateQuote[]> {
      // ملاحظة معمارية (WS-C): مزوّد توافقي فارغ (priority 0) لا يجلب شيئاً.
      // جلب الأسعار الفعلي في lib/rates.ts؛ لا نكرّر مساراً ثانياً هنا.
      return [];
    },
  };
}
