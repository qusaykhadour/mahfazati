/**
 * الكاتب الذرّي للنسخ عبر SAF (Atomic SAF Snapshot Writer) — WS-C
 *
 * ينفّذ عقد `AtomicSnapshotWriter` بسبع خطوات مقدسة لا نصف كتابة فيها أبداً:
 *
 *  ١) تسلسل الحمولة بصيغة `.mfz` مع `formatVersion: 2` — نفس ترويسة الملفات
 *     القائمة في `pin-crypto.ts` (format/version/kdf/rounds/salt/iv/mac/data)،
 *     وكل دوال التشفير والتوقيع مستوردة من `src/lib/crypt.ts` **كما هي** (مجمّد).
 *     مفتاح النسخة يُقرأ من `sessionKeyVault` المرتبط بـ `UnlockEpoch` ولا يُكتب
 *     على القرص أبداً؛ يُمسح فوراً عند القفل/الخلفية فيتوقف التصدير بأمان.
 *  ٢) اسم ملف مؤقت ASCII: `mahfazati-<spaceId>-YYYYMMDD-HHmm-seq.mfz.tmp`
 *     (عدّاد `seq` يمنع التعارض داخل نفس الدقيقة).
 *  ٣) كتابة البايتات إلى الـ tmp.
 *  ٤) **verify-after-write**: إعادة قراءة الملف المؤقت والتحقق من الترويسة
 *     ومن HMAC-SHA256 قبل أي حذف أو استبدال.
 *  ٥) إعادة تسمية ذرّية من `.tmp` إلى `.mfz` النهائي عبر `transport.rename`.
 *  ٦) تحديث `lastVerifiedExportAt` لكل مساحة مشمولة (هجرة 0043).
 *  ٧) تقليم النسخ القديمة — آخر ٥ نسخ + نسخة شهرية لآخر ٦ أشهر — **حصرياً بعد
 *     نجاح الخطوتين ٤ و٥**.
 *
 * عند أي فشل: يُحذف الـ `.tmp` فقط وتبقى كل النسخ السابقة سليمة.
 *
 * **Mutex**: التصديرات المتزامنة لنفس المساحة تُسلسل عبر أقفال لكل مساحة
 * (استحواذ مرتب يمنع الجمود/deadlock)، فلا يكتب اثنان نفس الهدف أبداً.
 *
 * **قابلية الحقن (SafTransport)**: كل عمليات النقل تمر بواجهة `SafTransport`
 * (exists/canWrite/write/read/rename/list/remove). التنفيذ الافتراضي ينفّذ
 * SAF عبر `require()` كسول **داخل** الدوال — لا استيراد أعلى الملف لوحدتَي
 * `expo-file-system`/`expo-document-picker` إطلاقاً، فتبقى الوحدة قابلة للتحميل
 * في jest حيث لا mock لهاتين الوحدتين، واستخدم الاختبارات فيكاً في الذاكرة.
 *
 * @module backup/saf/safAtomicWriter
 */

import * as Crypto from 'expo-crypto';
import aesjs from 'aes-js';

import {
  AtomicSnapshotWriter,
  ExportReason,
  KeyMaterial,
  NudgeState,
  SnapshotResult,
  UnixMs,
} from '../../core/contracts';
import { current, staleGuard } from '../../core/epoch';
import { sessionKeyVault } from '../../core/seams/sessionKeyVault';
import {
  fromHex,
  hmacSha256Hex,
  pbkdf2Hex,
  sha256Hex,
  timingSafeEqualHex,
  toHex,
  utf8ToBytes,
} from '../../lib/crypt';
import { MFZ_KDF_ITERATIONS, MAX_KDF_ITERATIONS } from '../../lib/pin-crypto';
import { decodeSafName, getFolderPermission } from '../../lib/mahfazati-folder';
import { boundedBackupText, validBackupSize, MAX_BACKUP_BYTES } from '../../lib/backup-bounds';
import type { SqliteHandle } from '../../db/schema';
import {
  BACKUP_NUDGES_DDL,
  BACKUP_NUDGE_STATE_TABLE,
  BACKUP_VERIFIED_EXPORTS_TABLE,
} from '../../db/migrations/0043_backup_nudges';
import {
  MS_PER_DAY,
  NudgeDecision,
  NudgeInput,
  decideNudge,
  emptyNudgeState,
  nextNudgeStateAfterDismissed,
  nextNudgeStateAfterShown,
  nextNudgeStateAfterSnoozed,
} from '../nudge/nudgePolicy';

/* ==================== ثوابت السياسة ==================== */

/** عدد النسخ الأخيرة التي تبقى دائماً بعد التقليم */
export const MAX_RECENT_SNAPSHOTS = 5;
/** عدد الأشهر التي تُحفظ لها أحدث نسخة شهرية */
export const MONTHLY_SNAPSHOT_MONTHS = 6;
/** امتداد الملف المؤقت — يُحذف دائماً عند الفشل */
export const TMP_SUFFIX = '.mfz.tmp';

/* ==================== واجهات الحقن ==================== */

/**
 * طبقة النقل — العقد الوحيد الذي يتواصل معه الكاتب مع القرص/SAF.
 * كل الدوال قد ترمي؛ الكاتب يلتقط الرميات ويحوّلها إلى `ok:false` نظيفة.
 */
export interface SafTransport {
  /** هل الملف/المجلد موجود؟ */
  exists(uri: string): Promise<boolean>;
  /** هل المجلد قابل للكتابة الآن (تصريح ساري)؟ */
  canWrite(dirUri: string): Promise<boolean>;
  /** كتابة نص إلى uri (ينشئ/يستبدل) */
  write(uri: string, content: string): Promise<void>;
  /** إعادة قراءة نص — أساس verify-after-write */
  read(uri: string): Promise<string | null>;
  /** إعادة تسمية/نقل ذرّية من from إلى to */
  rename(fromUri: string, toUri: string): Promise<void | string>;
  /** قائمة uris أبناء المجلد */
  list(dirUri: string): Promise<string[]>;
  /** حذف idempotent */
  remove(uri: string): Promise<void>;
}

/** سجل آخر تصدير متحقَّق منه لمساحة */
export interface VerifiedExportRecord {
  atMs: number;
  path: string;
}

/** طبقة الحالة: النسخ المتحقَّق منها + حالة التذكير (جداول هجرة 0043) */
export interface BackupStateStore {
  getLastVerifiedExport(spaceId: string): Promise<VerifiedExportRecord | null>;
  setLastVerifiedExport(spaceId: string, record: VerifiedExportRecord): Promise<void>;
  getNudgeState(spaceId: string): Promise<NudgeState | null>;
  setNudgeState(spaceId: string, state: NudgeState): Promise<void>;
}

/** مصدر حمولة اللقطة (JSON قاعدة المساحة) — يُحقن من طبقة التطبيق */
export type SnapshotPayloadProvider = (spaceIds: string[]) => Promise<string>;

/* ==================== مخزن الحالة في الذاكرة ==================== */

/** مخزن حالة جلسة-نطاق (الافتراضي) — لا يكتب على القرص أبداً */
export function createInMemoryBackupStateStore(): BackupStateStore {
  const exportsMap = new Map<string, VerifiedExportRecord>();
  const nudgeMap = new Map<string, NudgeState>();
  return {
    async getLastVerifiedExport(spaceId) {
      const record = exportsMap.get(spaceId);
      return record ? { ...record } : null;
    },
    async setLastVerifiedExport(spaceId, record) {
      exportsMap.set(spaceId, { ...record });
    },
    async getNudgeState(spaceId) {
      const state = nudgeMap.get(spaceId);
      return state ? { ...state } : null;
    },
    async setNudgeState(spaceId, state) {
      nudgeMap.set(spaceId, { ...state });
    },
  };
}

/* ==================== مخزن الحالة فوق SQLite ==================== */

/**
 * مخزن حالة فوق `SqliteHandle` — جداول هجرة 0043.
 * `CREATE TABLE IF NOT EXISTS` عند أول استعمال يجعله متسامحاً مع تأخر الهجرة.
 */
export function createSqliteBackupStateStore(handle: SqliteHandle): BackupStateStore {
  let ensured = false;
  async function ensure(): Promise<void> {
    if (ensured) return;
    for (const ddl of BACKUP_NUDGES_DDL) {
      await handle.execAsync(ddl);
    }
    ensured = true;
  }

  return {
    async getLastVerifiedExport(spaceId) {
      await ensure();
      const row = await handle.getFirstAsync<{
        last_verified_export_at_ms: number | null;
        last_verified_path: string | null;
      }>(
        `SELECT last_verified_export_at_ms, last_verified_path FROM ${BACKUP_VERIFIED_EXPORTS_TABLE} WHERE space_id = ?`,
        [spaceId]
      );
      if (!row || row.last_verified_export_at_ms === null) return null;
      return {
        atMs: Number(row.last_verified_export_at_ms),
        path: String(row.last_verified_path ?? ''),
      };
    },
    async setLastVerifiedExport(spaceId, record) {
      await ensure();
      await handle.runAsync(
        `INSERT OR REPLACE INTO ${BACKUP_VERIFIED_EXPORTS_TABLE} (space_id, last_verified_export_at_ms, last_verified_path) VALUES (?, ?, ?)`,
        [spaceId, record.atMs, record.path]
      );
    },
    async getNudgeState(spaceId) {
      await ensure();
      const row = await handle.getFirstAsync<{
        last_shown_at_ms: number | null;
        dismiss_count: number | null;
        snoozed_until_ms: number | null;
      }>(
        `SELECT last_shown_at_ms, dismiss_count, snoozed_until_ms FROM ${BACKUP_NUDGE_STATE_TABLE} WHERE space_id = ?`,
        [spaceId]
      );
      if (!row) return null;
      return {
        lastShownAt:
          row.last_shown_at_ms === null ? null : (Number(row.last_shown_at_ms) as UnixMs),
        dismissCount: Number(row.dismiss_count ?? 0) || 0,
        snoozedUntil:
          row.snoozed_until_ms === null ? null : (Number(row.snoozed_until_ms) as UnixMs),
      };
    },
    async setNudgeState(spaceId, state) {
      await ensure();
      await handle.runAsync(
        `INSERT OR REPLACE INTO ${BACKUP_NUDGE_STATE_TABLE} (space_id, last_shown_at_ms, dismiss_count, snoozed_until_ms) VALUES (?, ?, ?, ?)`,
        [
          spaceId,
          state.lastShownAt === null ? null : Number(state.lastShownAt),
          state.dismissCount,
          state.snoozedUntil === null ? null : Number(state.snoozedUntil),
        ]
      );
    },
  };
}

/* ==================== التشفير/التحقق بصيغة .mfz ==================== */

/** نتيجة التسلسل: النص النهائي + مفتاح MAC لإعادة التحقق من القراءة */
interface SerializedSnapshot {
  text: string;
  macKey: Uint8Array;
}

function isHex(value: unknown, len: number): value is string {
  return typeof value === 'string' && value.length === len && /^[0-9a-fA-F]+$/.test(value);
}

/**
 * الخطوة ١: تسلسل الحمولة إلى ملف `.mfz` نصي — **نفس بنية الترويسة القائمة**:
 * `format: 'mfz1'` و`version: 1` و`formatVersion: 2` و`kdfIterations`.
 * المفتاح مشتق PBKDF2 من مادة الجلسة (مخزن sessionKeyVault) بنفس فصل
 * `:enc`/`:mac` المستعمل في `pin-crypto.ts`، والتوقيع HMAC-SHA256 يغطي
 * `salt:iv:data` حرفياً كما في الملفات الحالية — لا ترويسة مخترعة.
 */
async function serializeSnapshot(
  payloadJson: string,
  material: KeyMaterial,
  spaceId: string,
  at: Date,
  iterations: number
): Promise<SerializedSnapshot> {
  if (typeof payloadJson !== 'string' || payloadJson.length === 0) {
    throw new Error('empty-payload');
  }
  const salt = toHex(await Crypto.getRandomBytesAsync(16));
  const iv = toHex(await Crypto.getRandomBytesAsync(16));

  const keyHex = toHex(material.enc);
  const derived = await pbkdf2Hex(keyHex, salt, iterations, 32);
  const encKey = fromHex(await sha256Hex(derived + ':enc'));
  const macKey = fromHex(await sha256Hex(derived + ':mac'));

  const ctr = new aesjs.ModeOfOperation.ctr(encKey, new aesjs.Counter(fromHex(iv)));
  const cipherHex = toHex(ctr.encrypt(utf8ToBytes(payloadJson)));
  const mac = await hmacSha256Hex(macKey, `${salt}:${iv}:${cipherHex}`);

  const file = {
    format: 'mfz1',
    version: 1,
    kdf: 'PBKDF2-HMAC-SHA256',
    rounds: iterations,
    formatVersion: 2,
    kdfIterations: iterations,
    salt,
    iv,
    mac,
    profileId: spaceId,
    profileName: 'Mahfazati',
    exportedAt: at.toISOString(),
    data: cipherHex,
  };
  return { text: JSON.stringify(file), macKey };
}

/**
 * الخطوة ٤: تحقق بعد الكتابة — إعادة تحليل الترويسة والتحقق من HMAC-SHA256
 * **قبل أي حذف أو استبدال**. يرمي `mfz-verify-failed:<سبب>` عند أي خلل
 * (ترويسة ناقصة/متعارضة أو توقيع لا يطابق — ملف tmp تالف أو معبوث).
 */
async function verifyMfzText(text: string, macKey: Uint8Array): Promise<void> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('mfz-verify-failed:invalid-json');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('mfz-verify-failed:not-object');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.format !== 'mfz1') throw new Error('mfz-verify-failed:bad-format');
  if (obj.kdf !== 'PBKDF2-HMAC-SHA256') throw new Error('mfz-verify-failed:bad-kdf');
  if (Number(obj.version) !== 1) throw new Error('mfz-verify-failed:bad-version');
  if (Number(obj.formatVersion) !== 2) throw new Error('mfz-verify-failed:bad-format-version');

  const rounds = Number(obj.rounds);
  const kdfIterations = Number(obj.kdfIterations);
  if (
    !Number.isInteger(kdfIterations) ||
    kdfIterations < 1 ||
    kdfIterations > MAX_KDF_ITERATIONS
  ) {
    throw new Error('mfz-verify-failed:bad-kdf-iterations');
  }
  if (rounds !== kdfIterations) throw new Error('mfz-verify-failed:rounds-mismatch');

  const { salt, iv, mac, data } = obj;
  if (!isHex(salt, 32)) throw new Error('mfz-verify-failed:bad-salt');
  if (!isHex(iv, 32)) throw new Error('mfz-verify-failed:bad-iv');
  if (!isHex(mac, 64)) throw new Error('mfz-verify-failed:bad-mac');
  if (typeof data !== 'string' || data.length === 0 || data.length % 2 !== 0) {
    throw new Error('mfz-verify-failed:bad-data');
  }
  if (!/^[0-9a-fA-F]+$/.test(data)) throw new Error('mfz-verify-failed:bad-data');

  // إعادة حساب التوقيع ومقارنته بزمن ثابت — أي عبث يُكشف قبل فك أي حرف
  const expected = await hmacSha256Hex(macKey, `${salt}:${iv}:${data}`);
  if (!timingSafeEqualHex(expected, mac)) {
    throw new Error('mfz-verify-failed:hmac-mismatch');
  }
}

/* ==================== أسماء الملفات (ASCII حصراً) ==================== */

/** slug آمن من spaceId — نفس سياسة `buildMfzFileName` القائمة */
function slugFor(spaceId: string): string {
  return (
    String(spaceId ?? '')
      .trim()
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'space'
  );
}

/** ختم زمني UTC `YYYYMMDD-HHmm` — حتمي ومستقل عن منطقة جهاز المستخدم */
function stampUtc(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(
    d.getUTCHours()
  )}${p(d.getUTCMinutes())}`;
}

/** عدّاد seq: يمنع تعارض الأسماء داخل نفس الدقيقة */
let seqState: { stamp: string; seq: number } = { stamp: '', seq: -1 };

function nextSeq(ms: number): string {
  const stamp = stampUtc(ms);
  seqState =
    stamp === seqState.stamp
      ? { stamp, seq: Math.min(seqState.seq + 1, 999) }
      : { stamp, seq: 0 };
  return String(seqState.seq).padStart(3, '0');
}

/** مطابقة أسماء لقطات هذه الوحدة فقط (تُستخدم في التقليم وحده) */
const SNAPSHOT_NAME_RE = /^mahfazati-([A-Za-z0-9-]+)-(\d{8})-(\d{4})-(\d{3})\.mfz$/;

/** مفاتيح الأشهر الستة الأخيرة (UTC) بما فيها الشهر الجاري — أساس النسخة الشهرية */
function lastSixMonthKeys(ms: number): string[] {
  const d = new Date(ms);
  const keys: string[] = [];
  for (let i = 0; i < MONTHLY_SNAPSHOT_MONTHS; i++) {
    const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    keys.push(`${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return keys;
}

/* ==================== Mutex لكل مساحة ==================== */

const spaceLocks = new Map<string, Promise<void>>();

/**
 * تنفيذ حصري: يستحوذ على قفل كل المساحات بترتيب أبجدي (الترتيب الموحّد
 * يمنع الجمود/deadlock بين مستدعين متعاكسين)، ثم يشغّل المهمة. الاستدعاءان لنفس
 * المساحة يتسلسلان دائماً؛ ومجموعتان مختلفتان قد تتوازيان بأمان (أسماء
 * ملفات فريدة + قفل مشترك عند التداخل).
 */
async function withSpaceLocks<T>(
  keys: string[],
  idx: number,
  task: () => Promise<T>
): Promise<T> {
  if (idx >= keys.length) return task();
  const key = keys[idx];
  const previous = spaceLocks.get(key) ?? Promise.resolve();
  let release: () => void = () => undefined;
  const mine = new Promise<void>((resolve) => {
    release = resolve;
  });
  spaceLocks.set(key, mine);
  await previous;
  try {
    return await withSpaceLocks(keys, idx + 1, task);
  } finally {
    release();
    if (spaceLocks.get(key) === mine) spaceLocks.delete(key);
  }
}

/* ==================== TRANSPORT الافتراضي (SAF كسول) ==================== */

/** نوع وحدة expo-file-system القديمة — Namespace الـ SAF يعيش فيها فقط */
type LegacyModule = typeof import('expo-file-system/legacy');

/** require كسول داخل الدوال: غياب الوحدة الأصلية (jest/node) ⇒ رمي نظيف */
function requireLegacy(): LegacyModule {
  const legacy = require('expo-file-system/legacy') as LegacyModule | undefined;
  if (!legacy || !legacy.StorageAccessFramework) {
    throw new Error('transport-unavailable');
  }
  return legacy;
}

function normalizeDir(uri: string): string {
  return uri.endsWith('/') ? uri : `${uri}/`;
}


/**
 * النقل الافتراضي عبر StorageAccessFramework — كل دالة تستدعي
 * `require('expo-file-system/legacy')` **داخلها**، فلا تُحمَّل أي وحدة expo
 * عند استيراد هذا الملف (شرط jest الحاسم).
 */
export function createDefaultSafTransport(): SafTransport {
  const tempFiles = new Map<string, string>();
  async function readChecked(uri: string) {
    const legacy = requireLegacy();
    const info = await legacy.getInfoAsync(uri);
    if (!info.exists || info.isDirectory || !validBackupSize(info.size)) throw Error('snapshot-size');
    const text = await legacy.readAsStringAsync(uri, { encoding: 'utf8' });
    if (!boundedBackupText(text)) throw Error('snapshot-size');
    return text;
  }
  async function create(uri: string) {
    const saf = requireLegacy().StorageAccessFramework;
    const cut = uri.lastIndexOf('/');
    const dir = uri.slice(0, cut + 1);
    const name = uri.slice(cut + 1);
    const existing = await saf.readDirectoryAsync(dir);
    if (existing.some(entry => decodeSafName(entry) === name)) throw Error('snapshot-conflict');
    const target = await saf.createFileAsync(dir, name, 'application/octet-stream');
    if (!target || existing.includes(target)) throw Error('snapshot-conflict');
    return target;
  }
  return {
    async exists(uri) {
      const legacy = requireLegacy();
      const info = await legacy.getInfoAsync(uri);
      return !!info && info.exists && !info.isDirectory;
    },
    async canWrite(dirUri) {
      const legacy = requireLegacy();
      // سحب التصريح أو حذف المجلد ⇒ readDirectoryAsync ترمي ⇒ false
      try {
        await legacy.StorageAccessFramework.readDirectoryAsync(dirUri);
        return true;
      } catch {
        return false;
      }
    },
    async write(uri, content) {
      const legacy = requireLegacy();
      const target = await create(uri);
      tempFiles.set(uri, target);
      await legacy.writeAsStringAsync(target, content, { encoding: 'utf8' });
    },
    async read(uri) {
      return readChecked(tempFiles.get(uri) ?? uri);
    },
    async rename(fromUri, toUri) {
      const legacy = requireLegacy();
      const source = tempFiles.get(fromUri);
      if (!source) throw Error('snapshot-missing');
      const content = await readChecked(source);
      const target = await create(toUri);
      try {
        await legacy.writeAsStringAsync(target, content, { encoding: 'utf8' });
        if (await readChecked(target) !== content) throw Error('snapshot-readback');
        await legacy.StorageAccessFramework.deleteAsync(source, { idempotent: true });
        tempFiles.delete(fromUri);
        return target;
      } catch {
        await legacy.StorageAccessFramework.deleteAsync(target, { idempotent: true }).catch(() => undefined);
        throw Error('snapshot-copy');
      }
    },
    async list(dirUri) {
      const legacy = requireLegacy();
      const entries = await legacy.StorageAccessFramework.readDirectoryAsync(dirUri);
      return Array.isArray(entries) ? entries : [];
    },
    async remove(uri) {
      const legacy = requireLegacy();
      const target = tempFiles.get(uri);
      if (!target && uri.endsWith(TMP_SUFFIX)) return;
      await legacy.StorageAccessFramework.deleteAsync(target ?? uri, { idempotent: true });
      tempFiles.delete(uri);
    },
  };
}

/* ==================== الكاتب نفسه ==================== */

export interface SafAtomicWriterOptions {
  transport: SafTransport;
  /** الافتراضي: مخزن حالة الذاكرة (جلسة) */
  stateStore?: BackupStateStore;
  /** uri المجلد أو دالة تعيده (SAF tree uri المحفوظ) — null = لا مجلد */
  dirUri?: string | null | (() => string | null | Promise<string | null>);
  /** مصدر حمولة JSON — غيابه يعني `payload-unavailable` (بلا انهيار) */
  payloadProvider?: SnapshotPayloadProvider | null;
  /** ساعة حقنية للاختبارات — الافتراضي Date.now */
  now?: () => number;
}

/** الكاتب الكامل: عقد AtomicSnapshotWriter + لصيق التذكير (حالة/قرار) */
export interface SafAtomicWriter extends AtomicSnapshotWriter {
  /** قرار التذكير لمساحة — يقرأ الحالة + فحص صحة SAF ثم يستدعي الدالة النقية */
  evaluateNudge(args: {
    spaceId: string;
    newMovesSinceLastNudge: number;
    hasRecords: boolean;
    shownThisSession?: boolean;
    now?: number;
  }): Promise<NudgeDecision>;
  getNudgeState(spaceId: string): Promise<NudgeState | null>;
  markNudgeShown(spaceId: string, now?: number): Promise<void>;
  markNudgeDismissed(spaceId: string, now?: number): Promise<void>;
  markNudgeSnoozed(spaceId: string, snoozedUntil: UnixMs, now?: number): Promise<void>;
}

function errorMessage(e: unknown): string {
  const message = e instanceof Error ? e.message : '';
  if (message.startsWith('epoch-stale:')) return 'epoch-stale';
  if (/^mfz-verify-failed:(invalid-json|not-object|rounds-mismatch|hmac-mismatch)$/.test(message)) return message;
  return 'operation-failed';
}

async function bestEffortRemove(transport: SafTransport, uri: string): Promise<void> {
  try {
    await transport.remove(uri);
  } catch {
    // تنظيف مؤقت فاشل لا يُخفي سبب الفشل الأصلي
  }
}

/**
 * الخطوة ٧: تقليم النسخ القديمة — آخر ٥ نسخ + أحدث نسخة شهرية لكل شهر
 * من الأشهر الستة الأخيرة. يلمس **فقط** ملفات هذه الوحدة لهذه المساحة
 * (نمط الاسم يحوي slug)، ولا يستدعى إلا بعد نجاح التحقق وإعادة التسمية.
 * أي فشل حذف يرمي ⇒ يُحوَّل إلى `prune-failed` في نتيجة ok:false.
 */
async function pruneOldSnapshots(
  transport: SafTransport,
  dir: string,
  slug: string,
  nowMs: number
): Promise<void> {
  const entries = await transport.list(dir);
  interface Candidate {
    uri: string;
    sortKey: string;
    ym: string;
  }
  const candidates: Candidate[] = [];
  for (const uri of entries) {
    const name = uri.slice(uri.lastIndexOf('/') + 1);
    const m = SNAPSHOT_NAME_RE.exec(name);
    if (!m) continue;
    if (m[1] !== slug) continue; // لقطات مساحات أخرى لا تلمس
    const ymd = m[2];
    candidates.push({
      uri,
      sortKey: `${ymd}${m[3]}${m[4]}`,
      ym: `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}`,
    });
  }
  // الأحدث أولاً حسب الختم الزمني المرمَّز في الاسم
  candidates.sort((a, b) => b.sortKey.localeCompare(a.sortKey));

  const keep = new Set<string>();
  for (const item of candidates.slice(0, MAX_RECENT_SNAPSHOTS)) keep.add(item.uri);
  for (const month of lastSixMonthKeys(nowMs)) {
    const latestOfMonth = candidates.find((item) => item.ym === month);
    if (latestOfMonth) keep.add(latestOfMonth.uri);
  }

  for (const item of candidates) {
    if (keep.has(item.uri)) continue;
    await transport.remove(item.uri); // أي رمي ⇒ prune-failed (النسخة الجديدة سليمة)
  }
}

/** إنشاء كاتب مُحقن الكلي — نقطة الاختبار والتركيب معاً */
export function createSafAtomicWriter(options: SafAtomicWriterOptions): SafAtomicWriter {
  const transport = options.transport;
  const stateStore = options.stateStore ?? createInMemoryBackupStateStore();
  const clock = options.now ?? (() => Date.now());

  async function resolveDir(): Promise<string | null> {
    const raw =
      typeof options.dirUri === 'function' ? await options.dirUri() : options.dirUri ?? null;
    if (!raw || typeof raw !== 'string') return null;
    return normalizeDir(raw);
  }

  async function runSnapshot(
    reason: ExportReason,
    spaceIds: string[]
  ): Promise<SnapshotResult> {
    const spaceId = spaceIds.length === 1 ? spaceIds[0] : spaceIds.join(',');
    const createdAt = clock() as UnixMs;
    const fail = (error: string): SnapshotResult => ({
      ok: false,
      spaceId,
      reason,
      createdAt,
      sizeBytes: 0,
      error,
    });

    // حارس ٠: مساحة واحدة على الأقل
    if (spaceIds.length === 0) return fail('no-space-id');

    const keys = [...new Set(spaceIds)].sort();
    return withSpaceLocks(keys, 0, async () => {
      // مفتاح النسخة من sessionKeyVault المرتبط بـ UnlockEpoch — لا قرص أبداً
      const epochAtStart = current();
      const material = sessionKeyVault.get(spaceIds[0], 'encrypt');
      if (!material) return fail('backup-key-unavailable');

      // المجلد + فحص صحة SAF قبل أي كتابة (سحب الصلاحية ⇒ فشل نظيف)
      const dir = await resolveDir();
      if (!dir) return fail('saf-dir-unavailable');
      let writable = false;
      try {
        writable = await transport.canWrite(dir);
      } catch (e) {
        return fail(`transport-unavailable:${errorMessage(e)}`);
      }
      if (!writable) return fail('saf-not-writable');

      // الخطوة ١: التسلسل بصيغة .mfz (formatVersion: 2)
      if (!options.payloadProvider) return fail('payload-unavailable');
      let serialized: SerializedSnapshot;
      try {
        const payloadJson = await options.payloadProvider(spaceIds);
        if (!boundedBackupText(payloadJson, MAX_BACKUP_BYTES)) throw Error('snapshot-size');
        serialized = await serializeSnapshot(
          payloadJson,
          material,
          spaceIds[0],
          new Date(Number(createdAt)),
          snapshotKdfIterations ?? MFZ_KDF_ITERATIONS
        );
      } catch (e) {
        return fail(`serialize-failed:${errorMessage(e)}`);
      }

      // الخطوتان ٢+٣: اسم مؤقت ASCII فريد + كتابة البايتات
      const base = `mahfazati-${slugFor(spaceIds[0])}-${stampUtc(Number(createdAt))}-${nextSeq(
        Number(createdAt)
      )}`;
      const tmpUri = `${dir}${base}${TMP_SUFFIX}`;
      let finalUri = `${dir}${base}.mfz`;
      try {
        await transport.write(tmpUri, serialized.text);
      } catch (e) {
        await bestEffortRemove(transport, tmpUri);
        return fail(`write-failed:${errorMessage(e)}`);
      }

      // الخطوة ٤: إعادة القراءة + الترويسة + HMAC — قبل أي حذف/استبدال
      try {
        const reread = await transport.read(tmpUri);
        if (reread === null) throw new Error('tmp-missing-after-write');
        await verifyMfzText(reread, serialized.macKey);
        staleGuard(epochAtStart)(); // قُفل التطبيق أثناء الكتابة ⇒ لا استبدال
      } catch (e) {
        await bestEffortRemove(transport, tmpUri);
        const msg = errorMessage(e);
        return fail(msg.includes('epoch-stale') ? 'locked-during-export' : `verify-failed:${msg}`);
      }

      // الخطوة ٥: إعادة التسمية الذرّية إلى .mfz النهائي
      try {
        const actualUri = await transport.rename(tmpUri, finalUri);
        if (actualUri) finalUri = actualUri;
        const finalText = await transport.read(finalUri);
        if (finalText !== serialized.text) throw Error('snapshot-readback');
      } catch (e) {
        await bestEffortRemove(transport, tmpUri);
        return fail(`rename-failed:${errorMessage(e)}`);
      }

      // الخطوة ٦: lastVerifiedExportAt لكل مساحة مشمولة
      // (فشلها لا يمسح النسخة المتحقَّق منها — تبقى غير مسجَّلة فلا إيجابية كاذبة،
      //  والتقليم لا يجري؛ النسخ السابقة سليمة دائماً)
      try {
        for (const id of spaceIds) {
          await stateStore.setLastVerifiedExport(id, {
            atMs: Number(createdAt),
            path: finalUri,
          });
        }
      } catch (e) {
        return fail(`state-failed:${errorMessage(e)}`);
      }

      // الخطوة ٧: التقليم — حصرياً بعد نجاح ٤ و٥ (و٦)
      try {
        await pruneOldSnapshots(transport, dir, slugFor(spaceIds[0]), Number(createdAt));
      } catch (e) {
        return fail(`prune-failed:${errorMessage(e)}`);
      }

      return {
        ok: true,
        path: finalUri,
        spaceId,
        reason,
        createdAt,
        sizeBytes: utf8ToBytes(serialized.text).length,
      };
    });
  }

  return {
    async createVerifiedSnapshot(reason, spaceIds) {
      try {
        const ids = (Array.isArray(spaceIds) ? spaceIds : [])
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim());
        return await runSnapshot(reason, ids);
      } catch (e) {
        // بلا انهيار إطلاقاً: أي سلوك غير متوقع ⇒ ok:false نظيفة
        return {
          ok: false,
          spaceId: spaceIds?.[0] ?? '',
          reason,
          createdAt: clock() as UnixMs,
          sizeBytes: 0,
          error: `unexpected:${errorMessage(e)}`,
        };
      }
    },

    /**
     * true فقط إذا كانت **لكل** مساحة نسخة `.mfz` متحقَّق منها:
     * `lastVerifiedExportAt` مسجَّل + الملف ما زال موجوداً عبر طبقة النقل.
     * غياب النقل/الحالة ⇒ false (تفاؤلي-للأسفل، بلا انهيار).
     */
    async hasVerifiedBackupForAllSpaces(spaceIds) {
      const ids = Array.isArray(spaceIds) ? spaceIds.filter(Boolean) : [];
      if (ids.length === 0) return true; // لا مساحات ⇒ تحقق فارغاً صحيح
      try {
        for (const id of ids) {
          const record = await stateStore.getLastVerifiedExport(id);
          if (!record || !record.path) return false;
          if (!(await transport.exists(record.path))) return false;
        }
        return true;
      } catch {
        return false;
      }
    },

    async evaluateNudge(args) {
      const nowMs = args.now ?? clock();
      const state = (await stateStore.getNudgeState(args.spaceId)) ?? emptyNudgeState();
      const record = await stateStore.getLastVerifiedExport(args.spaceId);

      // فحص صحة SAF قبل إظهار تذكير قابل للتنفيذ (exists ضمنياً عبر canWrite)
      let safHealthy = false;
      try {
        const dir = await resolveDir();
        safHealthy = !!dir && (await transport.canWrite(dir));
      } catch {
        safHealthy = false;
      }

      const daysSinceLastVerifiedExport =
        record && Number.isFinite(record.atMs)
          ? Math.floor((nowMs - record.atMs) / MS_PER_DAY)
          : null;

      const input: NudgeInput = {
        ...state,
        newMovesSinceLastNudge: args.newMovesSinceLastNudge,
        daysSinceLastVerifiedExport,
        hasAnyVerifiedExport: record !== null,
        hasRecords: args.hasRecords,
        safHealthy,
        shownThisSession: args.shownThisSession ?? false,
      };
      return decideNudge(input, nowMs as UnixMs);
    },

    async getNudgeState(spaceId) {
      return (await stateStore.getNudgeState(spaceId)) ?? emptyNudgeState();
    },

    async markNudgeShown(spaceId, now) {
      const state = (await stateStore.getNudgeState(spaceId)) ?? emptyNudgeState();
      await stateStore.setNudgeState(
        spaceId,
        nextNudgeStateAfterShown(state, (now ?? clock()) as UnixMs)
      );
    },

    async markNudgeDismissed(spaceId, now) {
      const state = (await stateStore.getNudgeState(spaceId)) ?? emptyNudgeState();
      await stateStore.setNudgeState(
        spaceId,
        nextNudgeStateAfterDismissed(state, (now ?? clock()) as UnixMs)
      );
    },

    async markNudgeSnoozed(spaceId, snoozedUntil, now) {
      const state = (await stateStore.getNudgeState(spaceId)) ?? emptyNudgeState();
      await stateStore.setNudgeState(
        spaceId,
        nextNudgeStateAfterSnoozed(state, (now ?? clock()) as UnixMs, snoozedUntil)
      );
    },
  };
}

/* ==================== تجاوز دورات KDF (للاختبارات فقط) ==================== */

let snapshotKdfIterations: number | null = null;

/**
 * تقليل دورات PBKDF2 في تسلسل اللقطة — **للاختبارات فقط** بنفس نمط
 * `__setPinKdfRoundsForTests`. الإنتاج: MFZ_KDF_ITERATIONS (150000) دائماً.
 */
export function __setSnapshotKdfIterationsForTests(rounds: number): void {
  snapshotKdfIterations =
    Number.isFinite(rounds) && rounds >= 1 ? Math.floor(rounds) : null;
}

/* ==================== Singleton + التركيب ==================== */

let configuredOptions: Partial<SafAtomicWriterOptions> | null = null;
let activeWriter: SafAtomicWriter | null = null;

/** يركّب خيارات الكاتب الافتراضي (يُستدعى من طبقة التطبيق عند التهيئة) */
export function configureSafAtomicWriter(
  overrides: Partial<SafAtomicWriterOptions>
): void {
  configuredOptions = { ...(configuredOptions ?? {}), ...overrides };
  activeWriter = null;
}

/**
 * الكاتب الافتراضي النشط: النقل الافتراضي SAF (كسول)، مخزن حالة الذاكرة،
 * مجلد التصريح المحفوظ، وبلا مصدر حمولة حتى يركّبه التطبيق
 * ⇒ `payload-unavailable` بدل أي انهيار.
 */
export function getSafAtomicWriter(): SafAtomicWriter {
  if (!activeWriter) {
    const base: Partial<SafAtomicWriterOptions> = configuredOptions ?? {};
    activeWriter = createSafAtomicWriter({
      transport: base.transport ?? createDefaultSafTransport(),
      stateStore: base.stateStore ?? createInMemoryBackupStateStore(),
      dirUri:
        base.dirUri ??
        (async () => {
          try {
            const permission = await getFolderPermission();
            return permission?.uri ?? null;
          } catch {
            return null;
          }
        }),
      payloadProvider: base.payloadProvider ?? null,
      now: base.now,
    });
  }
  return activeWriter;
}

/** إعادة الضبط للاختبارات — تمسح Singleton والأقفال وعدّاد seq */
export function __resetSafAtomicWriterForTests(): void {
  configuredOptions = null;
  activeWriter = null;
  spaceLocks.clear();
  seqState = { stamp: '', seq: -1 };
  snapshotKdfIterations = null;
}
