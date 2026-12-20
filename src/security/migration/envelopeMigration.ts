/**
 * آلة حالة الترقية المقاومة للأعطال (S0..S3) — WS-A
 *
 * الحالات: `S0_LEGACY → S1_STAGED → S2_VERIFIED → S3_COMMITTED`
 *  - S0_LEGACY : المسار القديم — المفاتيح في SecureStore كما هي، بلا مغلّف.
 *  - S1_STAGED : كُتب المغلّف **مع بقاء المفاتيح القديمة سليمة تماماً**
 *                (`mahfazati.profile.<spaceId>.sqlite.enc/mac/keyid.v1`).
 *  - S2_VERIFIED : فُكّ المغلّف وطابقت بايتات DBK مع القديمة **بزمن ثابت**،
 *                وفُكّ canary ونجح — لكن المفاتيح القديمة **لم تُحذف بعد**.
 *  - S3_COMMITTED : يُعتمد المغلّف بعد نجاح بوابة النسخ الاحتياطي وقراءة الصف
 *                المثبت. يتبع ذلك تنظيف المفاتيح القديمة وقد يبقى التنظيف معلّقًا.
 *
 * التعافي الذاتي (Self-Healing): عند الإقلاع، أي حالة S1/S2 ومغلّفها تالف
 * بنيوياً (أو مفاتيحها القديمة مفقودة) تتراجع تلقائياً إلى S0_LEGACY بلا
 * أي فقدان بيانات — المفاتيح القديمة لم تُحذف قبل S3 أصلاً.
 *
 * تغيير PIN: `changePinMigration` يفتح بالمغلّف القديم (إثبات حيازة)،
 * يعيد التغليف بذرة جديد ودورات جديدة، يتحقق بالفك بالرمز الجديد، ثم يستبدل
 * الصف ذرياً (كتابة واحدة).
 * إزالة PIN: `removePinMigration` يشترط فتحاً ناجحاً بالرمز الحالي، يعيد
 * كتابة المفاتيح القديمة في SecureStore إن كانت محذوفة (S3)، ثم S3→S0.
 */

import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { readSpaceKeyRecords } from '../../lib/key-read-guard';

import { EnvelopeV1 } from '../../core/contracts';
import { getAtomicSnapshotWriter } from '../../core/seams/atomicSnapshotWriter';
import { SqliteHandle } from '../../db/schema';
import {
  loadSpaceCryptoKeys,
  spaceCryptoKeyNames,
  SpaceKeysUnavailableError,
} from '../../db/sqlite-crypto';
import {
  EnvelopeError,
  K_PIN_ROUNDS_DEFAULT,
  SealedCanary,
  deriveEnvelopeKeyMaterial,
  loadOrCreateDeviceKey,
  openCanary,
  openEnvelopeKeys,
  parseEnvelope,
  sealCanary,
  sealSpaceKeys,
  timingSafeEqualHex,
  cacheUnlockedKeys,
  clearUnlockedKeyCache,
} from '../envelope/keyEnvelope';
import { normalizePin, validateNewPin } from '../pin/normalizePin';

/* ==================== الأنواع ==================== */

export type EnvelopeMigrationState =
  | 'S0_LEGACY'
  | 'S1_STAGED'
  | 'S2_VERIFIED'
  | 'S3_COMMITTED';

export const ENVELOPE_MIGRATION_STATES: readonly EnvelopeMigrationState[] = [
  'S0_LEGACY',
  'S1_STAGED',
  'S2_VERIFIED',
  'S3_COMMITTED',
];

export interface EnvelopeStateRow {
  spaceId: string;
  state: EnvelopeMigrationState;
  /** المغلّف (EnvelopeV1) — null في S0 أو بعد التراجع */
  envelope: EnvelopeV1 | null;
  /** سجل التحقق المشفر — null في S0 أو بعد التراجع */
  canary: SealedCanary | null;
  /** ملح K_pin (hex 32 محرفاً = 16 بايت) */
  saltPin: string;
  /** دورات PBKDF2 لاشتقاق K_pin */
  rounds: number;
  /** هل عرضت دعوة ترقية PIN هذه المساحة بعد؟ (لا تكرار إزعاج) */
  pinUpgradeOffered: boolean;
  updatedAtMs: number;
  // Both slots live in one SQLite row. No PIN, verifier hash or plaintext keys.
  rotation?: {
    phase: 'S1_STAGED' | 'S2_VERIFIED';
    from: string;
    to: string;
    candidate: EnvelopeStateRow;
  };
}

/** مخزن حالة الترقية — قابل للحقن (ذاكر في الاختبارات، SQLite في الإنتاج) */
export interface EnvelopeStateStore {
  get(spaceId: string): Promise<EnvelopeStateRow | null>;
  put(row: EnvelopeStateRow): Promise<void>;
  delete(spaceId: string): Promise<void>;
  list(): Promise<EnvelopeStateRow[]>;
}

/* ==================== مخزن الذاكرة (افتراضي/اختبارات) ==================== */

export function createMemoryEnvelopeStateStore(): EnvelopeStateStore {
  const rows = new Map<string, EnvelopeStateRow>();
  return {
    async get(spaceId) {
      const row = rows.get(spaceId);
      return row ? { ...row } : null;
    },
    async put(row) {
      rows.set(row.spaceId, { ...row });
    },
    async delete(spaceId) {
      rows.delete(spaceId);
    },
    async list() {
      return Array.from(rows.values()).map((row) => ({ ...row }));
    },
  };
}

let defaultStore: EnvelopeStateStore | null = null;

/** المخزن الافتراضي (ذاكر) — يربطه المنسّق بـ SQLite عند التجميع النهائي */
export function getDefaultEnvelopeStateStore(): EnvelopeStateStore {
  if (!defaultStore) defaultStore = createMemoryEnvelopeStateStore();
  return defaultStore;
}

/** للاختبارات فقط */
export function bindEnvelopeStateStore(handle: SqliteHandle): void {
  defaultStore = createSqliteEnvelopeStateStore(handle);
}

export async function committedEnvelope(spaceId:string) {
  const row = await getDefaultEnvelopeStateStore().get(spaceId);
  if (!row || row.state !== 'S3_COMMITTED') return null;
  if (row.spaceId !== spaceId || !isRowStructurallyValid(row)) throw Error('envelope-invalid');
  return row;
}

export function setEnvelopeStateStoreForTests(store: EnvelopeStateStore | null): void {
  defaultStore = store;
}

/* ==================== مخزن SQLite (جدول key_envelope_state) ==================== */

interface EnvelopeRowRaw {
  space_id: string;
  state: string;
  env_json: string | null;
  canary_json: string | null;
  salt_pin: string;
  rounds: number;
  pin_upgrade_offered: number;
  updated_at_ms: number;
}

function rowToRaw(row: EnvelopeStateRow): EnvelopeRowRaw {
  return {
    space_id: row.spaceId,
    state: row.state,
    canary_json: row.rotation ? JSON.stringify({ active: row.canary, rotation: row.rotation })
      : row.canary ? JSON.stringify(row.canary) : null,
    env_json: row.envelope ? JSON.stringify(row.envelope) : null,
    salt_pin: row.saltPin,
    rounds: row.rounds,
    pin_upgrade_offered: row.pinUpgradeOffered ? 1 : 0,
    updated_at_ms: row.updatedAtMs,
  };
}

function rawToRow(raw: EnvelopeRowRaw): EnvelopeStateRow | null {
  if (!ENVELOPE_MIGRATION_STATES.includes(raw.state as EnvelopeMigrationState)) return null;
  let envelope: EnvelopeV1 | null = null;
  try {
    envelope = raw.env_json ? parseEnvelope(JSON.parse(raw.env_json)) : null;
  } catch {
    envelope = null; // تالف بنيوياً — يُعامل كغياب (التعافي الذاتي يتكفل به)
  }
  let canary: SealedCanary | null = null;
  let rotation: EnvelopeStateRow['rotation'];
  try {
    const value = raw.canary_json ? JSON.parse(raw.canary_json) : null;
    if (value && 'rotation' in value) {
      rotation = value.rotation;
      canary = value.active;
    } else canary = value;
  } catch {
    canary = null;
  }
  return {
    spaceId: String(raw.space_id),
    state: raw.state as EnvelopeMigrationState,
    envelope,
    canary,
    ...(rotation ? { rotation } : {}),
    saltPin: String(raw.salt_pin ?? ''),
    rounds: Number(raw.rounds ?? 0),
    pinUpgradeOffered: Number(raw.pin_upgrade_offered ?? 0) === 1,
    updatedAtMs: Number(raw.updated_at_ms ?? 0),
  };
}

/** مخزن فوق `SqliteHandle` (نفس لهجة الاستعلامات المدعومة في fake-sqlite) */
export function createSqliteEnvelopeStateStore(handle: SqliteHandle): EnvelopeStateStore {
  const columns =
    'space_id, state, env_json, canary_json, salt_pin, rounds, pin_upgrade_offered, updated_at_ms';
  return {
    async get(spaceId) {
      const raw = await handle.getFirstAsync<EnvelopeRowRaw>(
        `SELECT ${columns} FROM key_envelope_state WHERE space_id = ?`,
        [spaceId]
      );
      if (!raw) return null;
      const row = rawToRow(raw);
      if (!row) throw Error('unknown-envelope-state');
      return row;
    },
    async put(row) {
      const raw = rowToRaw(row);
      await handle.runAsync(
        `INSERT OR REPLACE INTO key_envelope_state (${columns}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          raw.space_id,
          raw.state,
          raw.env_json,
          raw.canary_json,
          raw.salt_pin,
          raw.rounds,
          raw.pin_upgrade_offered,
          raw.updated_at_ms,
        ]
      );
    },
    async delete(spaceId) {
      await handle.runAsync('DELETE FROM key_envelope_state WHERE space_id = ?', [spaceId]);
    },
    async list() {
      const raws = await handle.getAllAsync<EnvelopeRowRaw>(
        `SELECT ${columns} FROM key_envelope_state`
      );
      return raws.map(raw => {
        const row = rawToRow(raw);
        if (!row) throw Error('unknown-envelope-state');
        return row;
      });
    },
  };
}

/* ==================== أدوات داخلية ==================== */

function hex32(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-fA-F]{32}$/.test(value);
}

function toHexLocal(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

/** فحص بنيوي للمغلّف وcanary — بلا رمز (يُستدعى عند الإقلاع) */
export function isRowStructurallyValid(row: EnvelopeStateRow): boolean {
  if (row.state === 'S0_LEGACY') return true; // لا مغلّف مطلوب
  try {
    if (!row.envelope) return false;
    parseEnvelope(row.envelope);
  } catch {
    return false;
  }
  if (!row.canary || typeof row.canary.iv !== 'string' || typeof row.canary.ct !== 'string' ||
      typeof row.canary.mac !== 'string') {
    return false;
  }
  if (!hex32(row.saltPin)) return false;
  if (!Number.isInteger(row.rounds) || row.rounds < 1) return false;
  return true;
}

async function deleteLegacySpaceKeys(spaceId: string): Promise<boolean> {
  const names = spaceCryptoKeyNames(spaceId);
  const results = await Promise.allSettled(Object.values(names).map(async key => {
    await SecureStore.deleteItemAsync(key);
    if (await SecureStore.getItemAsync(key) !== null) throw Error('legacy-cleanup-unverified');
  }));
  return results.every(result => result.status === 'fulfilled');
}

async function restoreLegacySpaceKeys(
  spaceId: string,
  encHex: string,
  macHex: string,
  keyId: string
): Promise<void> {
  const { names, enc, mac, keyId: existingId } = await readSpaceKeyRecords(spaceId);
  if ((enc && enc !== encHex) || (mac && mac !== macHex) || (existingId && existingId !== keyId)) {
    throw new SpaceKeysUnavailableError(spaceId);
  }
  if (!enc) await SecureStore.setItemAsync(names.enc, encHex);
  if (!mac) await SecureStore.setItemAsync(names.mac, macHex);
  if (!existingId) await SecureStore.setItemAsync(names.keyId, keyId);
  // تحقق قراءة بعد كتابة (نمط MIUI)
  const backEnc = await SecureStore.getItemAsync(names.enc);
  const backMac = await SecureStore.getItemAsync(names.mac);
  if (backEnc !== encHex || backMac !== macHex || await SecureStore.getItemAsync(names.keyId) !== keyId) {
    throw new SpaceKeysUnavailableError(spaceId);
  }
}

/* ==================== العمليات ==================== */

export interface StageOptions {
  rounds?: number;
  now?: () => number;
}

/**
 * S0 → S1: لفّ بايتات المفاتيح القديمة في مغلّف جديد.
 * المفاتيح القديمة **لا تُمسّ** إطلاقاً في هذه الخطوة.
 * فشل الكتابة ⇒ لا صف ⇒ بقي S0 (التعافي الذاتي بالغياب).
 */
export async function stageMigration(
  store: EnvelopeStateStore,
  spaceId: string,
  pin: string,
  opts: StageOptions = {}
): Promise<EnvelopeStateRow> {
  const normalized = normalizePin(pin);
  if (!normalized) throw new EnvelopeError('pin-empty');
  const now = opts.now ?? (() => Date.now());

  // مصدر الحقيقة: بايتات المفاتيح الحالية — تُقرأ ولا تُولَّد
  const keys = await loadSpaceCryptoKeys(spaceId);
  const encHex = toHexLocal(keys.enc);
  const macHex = toHexLocal(keys.mac);

  const saltPin = toHexLocal(await Crypto.getRandomBytesAsync(16));
  const rounds = opts.rounds ?? K_PIN_ROUNDS_DEFAULT;
  const material = await deriveEnvelopeKeyMaterial(spaceId, normalized, saltPin, rounds);
  const envelope = await sealSpaceKeys(material, spaceId, keys.keyId, encHex, macHex, now());
  const canary = await sealCanary(material, spaceId);

  const existing = await store.get(spaceId);
  const row: EnvelopeStateRow = {
    spaceId,
    state: 'S1_STAGED',
    envelope,
    canary,
    saltPin,
    rounds,
    pinUpgradeOffered: existing?.pinUpgradeOffered ?? false,
    updatedAtMs: now(),
  };
  await store.put(row); // إن رمت ⇒ لا شيء كُتب ⇒ S0
  return row;
}

/**
 * S1 → S2: فك المغلّف + مطابقة DBK بزمن ثابت + canary.
 * رمز خاطئ أو مغلّف متلف ⇒ `EnvelopeError` (الحالة لا تتغير).
 */
export async function verifyMigration(
  store: EnvelopeStateStore,
  spaceId: string,
  pin: string,
  opts: StageOptions = {}
): Promise<EnvelopeStateRow> {
  const now = opts.now ?? (() => Date.now());
  const row = await store.get(spaceId);
  if (!row || !row.envelope) throw new EnvelopeError('envelope-malformed', 'no-row');
  if (row.state === 'S0_LEGACY') throw new EnvelopeError('envelope-malformed', 'not-staged');

  await loadOrCreateDeviceKey(false);
  const material = await deriveEnvelopeKeyMaterial(spaceId, pin, row.saltPin, row.rounds);

  // ١) فك المغلّف (يرمي عند MAC فاشل — رمز خاطئ أو عبث، بلا تمييز)
  const opened = await openEnvelopeKeys(row.envelope, spaceId, material);

  // ٢) مطابقة DBK مع المفاتيح القديمة بزمن ثابت (لازم تكون ما زالت موجودة)
  const keys = await loadSpaceCryptoKeys(spaceId);
  if (
    !timingSafeEqualHex(opened.encHex, toHexLocal(keys.enc)) ||
    !timingSafeEqualHex(opened.macHex, toHexLocal(keys.mac))
  ) {
    throw new EnvelopeError('envelope-mac-failed', 'dbk-mismatch');
  }

  // ٣) canary — سجل تحقق مشفر بـ KEK نفسه
  await openCanary(material, spaceId, row.canary);

  const updated: EnvelopeStateRow = { ...row, state: 'S2_VERIFIED', updatedAtMs: now() };
  await store.put(updated);
  return updated;
}

export interface CommitOptions {
  /** المساحات النشطة الواجب توفر نسخة .mfz متحقَّق منها لكل واحدة منها */
  activeSpaceIds?: string[];
  now?: () => number;
}

/**
 * S2 → S3: القفل الإلزامي ثم حذف المفاتيح القديمة.
 * `hasVerifiedBackupForAllSpaces` يرجع false ⇒ رفض صريح (`backup-gate-failed`)
 * وتبقى الحالة S2 (لا حذف، لا فقدان).
 */
export async function commitMigration(
  store: EnvelopeStateStore,
  spaceId: string,
  opts: CommitOptions = {}
): Promise<EnvelopeStateRow & { cleanupPending?: true }> {
  const now = opts.now ?? (() => Date.now());
  const row = await store.get(spaceId);
  if (!row) throw new EnvelopeError('envelope-malformed', 'no-row');
  if (row.state !== 'S2_VERIFIED') {
    throw new EnvelopeError('envelope-malformed', `commit-from-${row.state}`);
  }

  // القفل الإلزامي: نسخة .mfz متحقَّق منها لكل مساحة نشطة
  const spaceIds =
    opts.activeSpaceIds && opts.activeSpaceIds.length > 0 ? opts.activeSpaceIds : [spaceId];
  const backupOk = await getAtomicSnapshotWriter().hasVerifiedBackupForAllSpaces(spaceIds);
  if (!backupOk) throw new EnvelopeError('keys-unavailable', 'backup-gate-failed');

  if (row.spaceId !== spaceId || !isRowStructurallyValid(row)) {
    throw new EnvelopeError('envelope-malformed', 'invalid-staged-row');
  }
  const updated: EnvelopeStateRow = { ...row, state: 'S3_COMMITTED', updatedAtMs: now() };
  const expected = JSON.stringify(rowToRaw(updated));
  await store.put(updated);
  const confirmed = await store.get(spaceId);
  if (!confirmed || JSON.stringify(rowToRaw(confirmed)) !== expected) {
    throw new EnvelopeError('keys-unavailable', 'commit-not-verified');
  }
  // S3 is authoritative even when cleanup is interrupted. Never roll it back.
  const complete = await deleteLegacySpaceKeys(spaceId);
  return complete ? confirmed : { ...confirmed, cleanupPending: true };
}

/**
 * التعافي الذاتي عند الإقلاع: S1/S2 بتالف بنيوي (أو مفاتيح قديمة مفقودة)
 * ⇒ تراجع آمن إلى S0_LEGACY مع إفراغ حقول المغلّف. لا فقدان بيانات: المفاتيح
 * القديمة لم تُحذف قبل S3، وS0 يعني «المسار القديم يعمل كما كان».
 * يعيد الحالة النهائية بعد المعالجة.
 */
export async function selfHealOnBoot(
  store: EnvelopeStateStore,
  spaceId: string
): Promise<EnvelopeMigrationState> {
  const row = await store.get(spaceId);
  if (!row) return 'S0_LEGACY';
  if (row.state === 'S0_LEGACY') return 'S0_LEGACY';

  if (row.rotation) throw Error('pin-recovery-required');
  if (row.state === 'S3_COMMITTED') {
    if (!isRowStructurallyValid(row)) throw new EnvelopeError('envelope-malformed', 'committed-row');
    return row.state;
  }
  // An incomplete legacy upgrade must never destroy the only surviving envelope.
  const records = await readSpaceKeyRecords(spaceId);
  if (!records.enc || !records.mac) throw Error('legacy-keys-unavailable');
  await loadSpaceCryptoKeys(spaceId);
  if (!isRowStructurallyValid(row)) return rollbackToLegacy(store, row);

  // S3_COMMITTED: المغلّف هو المصدر — فحص بنيوي فقط (أعلاه)
  return row.state;
}

/** تراجع صريح إلى S0 (يُستدعى من selfHeal أو من فشل مفتوح أثناء الجلسة) */
export async function rollbackToLegacy(
  store: EnvelopeStateStore,
  row: EnvelopeStateRow
): Promise<EnvelopeMigrationState> {
  const reverted: EnvelopeStateRow = {
    ...row,
    state: 'S0_LEGACY',
    envelope: null,
    canary: null,
    updatedAtMs: Date.now(),
  };
  await store.put(reverted);
  clearUnlockedKeyCache(row.spaceId);
  return 'S0_LEGACY';
}

export interface ChangePinOptions {
  rounds?: number;
  now?: () => number;
}

/**
 * تغيير PIN: إعادة تغليف ذرّية بنفس نمط الخطوات الآمنة.
 *  ١) فتح بالمغلّف القديم (إثبات حيازة الرمز الحالي).
 *  ٢) الرمز الجديد يجب أن يجتاز `validateNewPin` (6 أرقام فأكثر).
 *  ٣) تغليف جديد بملح ودورات جديدة + canary جديد.
 *  ٤) تحقق بالفك بالرمز الجديد ومطابقة البايتات، ثم استبدال الصف (كتابة واحدة).
 * الحالة لا تتدهور أبداً: أي فشل قبل الاستبدال يترك الصف السابق كما هو.
 */
export async function changePinMigration(
  store: EnvelopeStateStore,
  spaceId: string,
  oldPin: string,
  newPin: string,
  opts: ChangePinOptions = {}
): Promise<EnvelopeStateRow> {
  const now = opts.now ?? (() => Date.now());
  const validation = validateNewPin(newPin);
  if (!validation.ok) {
    throw new EnvelopeError('pin-empty', validation.reason ?? 'invalid');
  }
  const row = await store.get(spaceId);
  if (!row?.envelope || row.spaceId !== spaceId || !isRowStructurallyValid(row) || row.rotation) {
    throw new EnvelopeError('envelope-malformed', 'invalid-rotation-source');
  }
  await loadOrCreateDeviceKey(false);

  // ١) إثبات الحيازة: الفتح بالرمز القديم
  const oldMaterial = await deriveEnvelopeKeyMaterial(
    spaceId,
    oldPin,
    row.saltPin,
    row.rounds
  );
  const opened = await openEnvelopeKeys(row.envelope, spaceId, oldMaterial);
  await openCanary(oldMaterial, spaceId, row.canary);

  // ٢) تغليف جديد بملح ودورات جديدة
  const saltPin = toHexLocal(await Crypto.getRandomBytesAsync(16));
  const rounds = opts.rounds ?? row.rounds;
  const newMaterial = await deriveEnvelopeKeyMaterial(spaceId, newPin, saltPin, rounds);
  const envelope = await sealSpaceKeys(
    newMaterial,
    spaceId,
    row.envelope.kid,
    opened.encHex,
    opened.macHex,
    now()
  );
  const canary = await sealCanary(newMaterial, spaceId);

  // ٣) تحقق قبل الاستبدال: الفك بالرمز الجديد يعطي نفس البايتات
  const checkMaterial = await deriveEnvelopeKeyMaterial(spaceId, newPin, saltPin, rounds);
  const check = await openEnvelopeKeys(envelope, spaceId, checkMaterial);
  if (
    !timingSafeEqualHex(check.encHex, opened.encHex) ||
    !timingSafeEqualHex(check.macHex, opened.macHex)
  ) {
    throw new EnvelopeError('envelope-mac-failed', 'rewrap-verify');
  }
  await openCanary(checkMaterial, spaceId, canary);

  // ٤) الاستبدال الذرّي: كتابة واحدة للصف الجديد
  const updated: EnvelopeStateRow = {
    ...row,
    envelope,
    canary,
    saltPin,
    rounds,
    // الرمز الجديد 6+ ⇒ لم تعد دعوة الترقية لازمة
    pinUpgradeOffered: true,
    updatedAtMs: now(),
  };
  await putChecked(store, updated);
  clearUnlockedKeyCache(spaceId); // أي كاش قديم بمفاتيح الرمز القديم يُمسح
  return updated;
}

/**
 * إزالة PIN: S3→S0 (أو أي حالة متقدمة→S0) مع **إبقاء المفاتيح القديمة
 * تعمل**: إن حُذفت في S3 تُعاد كتابة بايتاتها (المستخرجة من المغلّف
 * بعد إثبات الحيازة بالرمز الحالي) في SecureStore.
 */
export async function removePinMigration(
  store: EnvelopeStateStore,
  spaceId: string,
  pin: string
): Promise<EnvelopeMigrationState> {
  const row = await store.get(spaceId);
  if (!row || !row.envelope) throw new EnvelopeError('envelope-malformed', 'no-row');

  // إثبات الحيازة بالرمز الحالي قبل أي إزالة
  await loadOrCreateDeviceKey(false);
  const material = await deriveEnvelopeKeyMaterial(spaceId, pin, row.saltPin, row.rounds);
  const opened = await openEnvelopeKeys(row.envelope, spaceId, material);
  await openCanary(material, spaceId, row.canary);

  // إن كانت المفاتيح القديمة محذوفة (S3) — تُعاد من بايتات المغلّف
  await restoreLegacySpaceKeys(spaceId, opened.encHex, opened.macHex, row.envelope.kid);

  clearUnlockedKeyCache(spaceId);
  await rollbackToLegacy(store, row);
  return 'S0_LEGACY';
}

/**
 * تسجيل «عُرضت دعوة الترقية» مرة واحدة — لا إزعاج متكرر.
 * ملاحظة: الحالة/العلم هنا هو مصدر قرار الواجهة (مع `shouldOfferPinUpgrade`).
 */
export async function markPinUpgradeOffered(
  store: EnvelopeStateStore,
  spaceId: string
): Promise<void> {
  const row = await store.get(spaceId);
  if (!row || row.pinUpgradeOffered) return;
  await store.put({ ...row, pinUpgradeOffered: true, updatedAtMs: Date.now() });
}

/**
 * فتح جلسة مغلّف: يشتق KEK بالرمز ويفك المغلّف ويخزّن المادة في كاش
 * الجلسة (ذاكري). يعيد مادة KeyMaterial جاهزة لـ `getActiveKeyMaterial`.
 * `ensureDeviceKey` يضمن وجود K_dev (يُنشئه عند أول استخدام).
 */
export async function unlockEnvelopeSession(
  store: EnvelopeStateStore,
  spaceId: string,
  pin: string,
  opts?: import('../../core/seams/pbkdf2Engine').Pbkdf2EngineOptions
): Promise<{ keyId: string; enc: Uint8Array; mac: Uint8Array }> {
  const row = await store.get(spaceId);
  if (!row || !row.envelope) throw new EnvelopeError('envelope-malformed', 'no-row');
  await loadOrCreateDeviceKey(false);
  const material = await deriveEnvelopeKeyMaterial(spaceId, pin, row.saltPin, row.rounds, opts);
  const opened = await openEnvelopeKeys(row.envelope, spaceId, material);
  await openCanary(material, spaceId, row.canary);
  const enc = fromHexLocal(opened.encHex);
  const mac = fromHexLocal(opened.macHex);
  cacheUnlockedKeys(spaceId, { keyId: row.envelope.kid, enc, mac });
  return { keyId: row.envelope.kid, enc, mac };
}

function fromHexLocal(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

async function putChecked(store: EnvelopeStateStore, row: EnvelopeStateRow) {
  const expected = JSON.stringify(rowToRaw(row));
  await store.put(row);
  const saved = await store.get(row.spaceId);
  if (!saved || JSON.stringify(rowToRaw(saved)) !== expected) throw Error('envelope-write-unverified');
}

// The verifier is device-wide. Prepare every protected space before switching it.
export async function stagePinRotation(
  store: EnvelopeStateStore, oldPin: string, newPin: string, from: string, to: string
) {
  if (!hex32(from) || !hex32(to) || from === to) throw Error('pin-revision-invalid');
  for (const active of await store.list()) {
    if (active.state === 'S0_LEGACY') continue;
    const scratch = createMemoryEnvelopeStateStore();
    await scratch.put(active);
    const candidate = await changePinMigration(scratch, active.spaceId, oldPin, newPin);
    const staged = { ...active, rotation: { phase: 'S1_STAGED' as const, from, to, candidate } };
    await putChecked(store, staged);
    await putChecked(store, { ...active, rotation: { ...staged.rotation, phase: 'S2_VERIFIED' } });
  }
}

// Idempotent across interruptions during staging, verifier replacement and promotion.
// Only the durable verifier revision decides which slot is authoritative.
export async function recoverPinRotation(
  store: EnvelopeStateStore, revision: () => Promise<string | null>
) {
  const pending = (await store.list()).filter(row => row.rotation);
  if (!pending.length) return;
  const current = await revision();
  for (const row of pending) {
    const { rotation, ...active } = row;
    if (!rotation || !hex32(current) || !hex32(rotation.from) || !hex32(rotation.to) ||
        rotation.from === rotation.to) throw Error('pin-revision-unavailable');
    const candidate = rotation.candidate;
    if (current === rotation.from && isRowStructurallyValid(active)) {
      await putChecked(store, active);
    } else if (current === rotation.to && rotation.phase === 'S2_VERIFIED' &&
        candidate && !candidate.rotation && candidate.spaceId === active.spaceId &&
        candidate.state === active.state && candidate.envelope?.kid === active.envelope?.kid &&
        isRowStructurallyValid(candidate)) {
      await putChecked(store, candidate);
    } else {
      throw Error('pin-rotation-inconsistent');
    }
    clearUnlockedKeyCache(active.spaceId);
  }
}
