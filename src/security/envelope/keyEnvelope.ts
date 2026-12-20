/**
 * مغلّف مفاتيح SQLite بعاملين (PIN + جهاز) — WS-A
 *
 * الفكرة: بايتات مفتاح SQLite (`encHex`/`macHex` عبر `loadSpaceCryptoKeys`)
 * **لا تتغير أبداً** — التغليف يلفّها ولا يعيد توليدها، فيبقى فك التشفير
 * ممكناً حتى بعد الترقية أو التراجع.
 *
 * سلسلة الاشتقاق (كلها قياسية):
 *  1) `K_pin = PBKDF2-HMAC-SHA256(normalizePin(PIN), salt_pin, rounds, 32)`
 *     عبر محرك `getPbkdf2Engine()` (RFC 8018، مطابق بايت-ببايت للأوراكل).
 *  2) `K_dev` = 32 بايت عشوائي في `SecureStore` (Android Keystore) — يُنشأ
 *     مرة واحدة ولا يُغادر الجهاز.
 *  3) `KEK(64)` = **HKDF-SHA256** (RFC 5869: extract ثم expand) فوق
 *     `ikm = K_pin || K_dev`، `salt = salt_pin`،
 *     `info = "mahfazati|kek|v1|<spaceId>"` — الربط بالمساحة مدمج في KEK.
 *     `encKey = KEK[0..32)` و`macKey = KEK[32..64)`.
 *
 * التغليف: `(encBytes || macBytes)` = 64 بايت تُشفَّر بـ **AES-256-CTR**
 * (IV عشوائي 16 بايت، `aes-js`) ثم **HMAC-SHA256** (encrypt-then-MAC) على
 * `AAD || iv || ct` حيث `AAD = "mahfazati|envelope|v1|<spaceId>|<keyId>"`.
 * فك التغليف يتحقق من HMAC **بزمن ثابت قبل أي فك تشفير**.
 *
 * الأجهزة اللوحية بلا بصمة (مثل Redmi Pad 2): لا يوجد أي اعتماد على
 * المصادقة الحيوية في أي مسار هنا — PIN + K_dev فقط.
 */

import * as SecureStore from 'expo-secure-store';
import { readStoredKey, serializeKeyAccess } from '../../lib/key-read-guard';
import * as Crypto from 'expo-crypto';
import aesjs from 'aes-js';

import { EnvelopeV1, Hex, UnixMs } from '../../core/contracts';
import { hmacSha256Reference } from '../../core/crypto-reference/pbkdf2';
import {
  getPbkdf2Engine,
  Pbkdf2EngineOptions,
  ENVELOPE_KDF_ROUNDS_DEFAULT,
} from '../../core/seams/pbkdf2Engine';
import { normalizePin } from '../pin/normalizePin';

/* ==================== ثوابت العقد ==================== */

/** بادئة AAD maltabaقة مع عقد docs/08 §7.2 */
export const ENVELOPE_AAD_PREFIX = 'mahfazati|envelope|v1';
/** اسم مفتاح الجهاز K_dev في SecureStore */
export const DEVICE_KEY_NAME = 'mahfazati.envelope.kdev.v1';
/** اسم info لتوسيع HKDF إلى KEK (مربوط بالمساحة) */
export const KEK_INFO_PREFIX = 'mahfazati|kek|v1';
/** رسالة canary السرية (تُشفَّر وتُفك للتحقق في S2) */
export const CANARY_PREFIX = 'mahfazati|envelope|canary|v1';

/** الدورات الافتراضية لاشتقاق K_pin (انظر تقرير القياس في pbkdf2Engine) */
export const K_PIN_ROUNDS_DEFAULT = ENVELOPE_KDF_ROUNDS_DEFAULT;

/** AAD الكامل — ربط مزدوج بالمساحة وبمعرّف المفتاح */
export function envelopeAad(spaceId: string, keyId: string): string {
  return `${ENVELOPE_AAD_PREFIX}|${spaceId}|${keyId}`;
}

/** canary AAD */
export function canaryAad(spaceId: string): string {
  return `${CANARY_PREFIX}|${spaceId}`;
}

/* ==================== أخطاء ==================== */

export type EnvelopeErrorCode =
  | 'envelope-malformed'
  | 'envelope-mac-failed'
  | 'envelope-aad-mismatch'
  | 'envelope-plaintext-invalid'
  | 'envelope-canary-failed'
  | 'device-key-unavailable'
  | 'pin-empty'
  | 'keys-unavailable';

/**
 * خطأ مغلف/اشتقاق. لا نفرّق بين «رمز خاطئ» و«عبث» عند فشل MAC (التفريق
 * يسرّب معلومة) — كلاهما `envelope-mac-failed`.
 */
export class EnvelopeError extends Error {
  readonly code: EnvelopeErrorCode;

  constructor(code: EnvelopeErrorCode, detail?: string) {
    super(`envelope:${code}${detail ? `:${detail}` : ''}`);
    this.name = 'EnvelopeError';
    this.code = code;
  }
}

export function isEnvelopeError(error: unknown): error is EnvelopeError {
  return error instanceof EnvelopeError;
}

/* ==================== أدوات بايت/hex محلية (بلا اعتماد على crypt.ts) ==================== */

const HEX_64 = /^[0-9a-fA-F]{64}$/;
const HEX_32 = /^[0-9a-fA-F]{32}$/;
/** ملح K_pin: 16 بايت = 32 محرفاً (نفس طول ملح سجل PIN في pin-crypto) */
const HEX_SALT = /^[0-9a-fA-F]{32}$/;
const HEX_EVEN = /^[0-9a-fA-F]*$/;

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

function fromHex(hex: string): Uint8Array {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !HEX_EVEN.test(hex)) {
    throw new EnvelopeError('envelope-malformed', 'bad-hex');
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function utf8ToBytesLocal(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

/**
 * مقارنة بزمن ثابت لنفس دلالة `timingSafeEqualHex` في crypt.ts (المجمّد):
 * الطول ليس سراً (خروج مبكر مسموح)، وبعد تطابق الطول تُجمع كل الفروق
 * بـ XOR بلا أي توقف مبكر.
 */
export function timingSafeEqualHex(a: string, b: string): boolean {
  const x = typeof a === 'string' ? a.toLowerCase() : '';
  const y = typeof b === 'string' ? b.toLowerCase() : '';
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) {
    diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  }
  return diff === 0;
}

/* ==================== HKDF-SHA256 (RFC 5869) ==================== */

async function hexToBytesAsync(hex: string): Promise<Uint8Array> {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  return bytes;
}

/**
 * HKDF-SHA256 قياسي فوق `hmacSha256Reference` (extract ثم expand).
 * يُستخدم خارج الحلقة الساخنة (استدعاءات معدودة) لذا الأوراكل المرجعي كافٍ.
 */
export async function hkdfSha256(
  ikm: Uint8Array,
  salt: Uint8Array,
  info: string,
  length: number
): Promise<Uint8Array> {
  if (length < 1 || length > 255 * 32) throw new Error('hkdf: bad length');
  // extract: PRK = HMAC(salt, ikm)
  const prk = await hexToBytesAsync(await hmacSha256Reference(salt, ikm));
  // expand: T(1) = HMAC(prk, info || 0x01)، ...
  const okm = new Uint8Array(length);
  let offset = 0;
  let previous: Uint8Array = new Uint8Array(0);
  for (let i = 1; offset < length; i++) {
    const input = concatBytes(previous, utf8ToBytesLocal(info), new Uint8Array([i]));
    const block = await hexToBytesAsync(await hmacSha256Reference(prk, input));
    const take = Math.min(32, length - offset);
    okm.set(block.subarray(0, take), offset);
    offset += take;
    previous = block;
  }
  return okm;
}

/* ==================== مفتاح الجهاز K_dev ==================== */

/** يقرأ K_dev أو ينشئه (32 بايت عشوائي) مع تحقق قراءة بعد الكتابة (نمط MIUI) */
export function loadOrCreateDeviceKey(allowCreate = true): Promise<Uint8Array> {
  return serializeKeyAccess(DEVICE_KEY_NAME, async () => {
    const record = await readStoredKey(DEVICE_KEY_NAME);
    if (record.status === 'READ_ERROR') throw new EnvelopeError('device-key-unavailable', 'read-error');
    if (record.status === 'FOUND') {
      if (!HEX_64.test(record.value)) throw new EnvelopeError('device-key-unavailable', 'corrupt');
      return fromHex(record.value);
    }
    if (!allowCreate) throw new EnvelopeError('device-key-unavailable', 'missing');
    const created = await Crypto.getRandomBytesAsync(32);
    const createdHex = toHex(created);
    try {
      await SecureStore.setItemAsync(DEVICE_KEY_NAME, createdHex, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
    } catch {
      throw new EnvelopeError('device-key-unavailable', 'write-failed');
    }
    const back = await readStoredKey(DEVICE_KEY_NAME);
    if (back.status !== 'FOUND' || back.value !== createdHex) {
      throw new EnvelopeError('device-key-unavailable', 'readback-failed');
    }
    return created;
  });
}

/** حذف K_dev — أفضل جهد (يُستدعى عند إزالة التغليف كلياً) */
export async function deleteDeviceKey(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(DEVICE_KEY_NAME);
  } catch {
    // تجاهل: الحذف وسيلة تنظيف لا شرط
  }
}

/* ==================== اشتقاق KEK ==================== */

export interface EnvelopeKeyMaterial {
  encKey: Uint8Array; // 32 بايت
  macKey: Uint8Array; // 32 بايت
}

/**
 * `K_pin` ثم توسيع HKDF إلى KEK(64) مربوط بالمساحة.
 * أي رمز يدخل هنا يُطبَّع أولاً (أرقام عربية/فارسية ⇒ ASCII + NFC).
 */
export async function deriveEnvelopeKeyMaterial(
  spaceId: string,
  pin: string,
  saltPinHex: string,
  rounds: number = K_PIN_ROUNDS_DEFAULT,
  opts?: Pbkdf2EngineOptions
): Promise<EnvelopeKeyMaterial> {
  const normalized = normalizePin(pin);
  if (!normalized) throw new EnvelopeError('pin-empty');
  if (!HEX_SALT.test(saltPinHex)) throw new EnvelopeError('envelope-malformed', 'bad-salt');
  if (!Number.isInteger(rounds) || rounds < 1) {
    throw new EnvelopeError('envelope-malformed', 'bad-rounds');
  }

  // K_pin = PBKDF2(normalize(PIN), salt_pin, rounds, 32)
  const engine = getPbkdf2Engine();
  const kPinHex = await engine(
    toHex(utf8ToBytesLocal(normalized)),
    saltPinHex,
    rounds,
    32,
    opts
  );
  const kPin = fromHex(kPinHex);
  if (kPin.length !== 32) throw new EnvelopeError('envelope-malformed', 'bad-kpin');

  // K_dev + HKDF
  const kDev = await loadOrCreateDeviceKey();
  const ikm = concatBytes(kPin, kDev);
  const kek = await hkdfSha256(
    ikm,
    fromHex(saltPinHex),
    `${KEK_INFO_PREFIX}|${spaceId}`,
    64
  );
  return {
    encKey: kek.slice(0, 32),
    macKey: kek.slice(32, 64),
  };
}

/* ==================== التشفير/فك التشفير ==================== */

/* aes-js CTR متماثل (تشفير = فك) — دالتان صريحتان للتشفير والفك */
function aesEncryptCtr(key: Uint8Array, iv: Uint8Array, data: Uint8Array): Uint8Array {
  const ctr = new aesjs.ModeOfOperation.ctr(key, new aesjs.Counter(Array.from(iv)));
  return ctr.encrypt(data);
}

function aesDecryptCtr(key: Uint8Array, iv: Uint8Array, data: Uint8Array): Uint8Array {
  const ctr = new aesjs.ModeOfOperation.ctr(key, new aesjs.Counter(Array.from(iv)));
  return ctr.decrypt(data);
}

export interface SealedCanary {
  iv: string;
  ct: string;
  mac: string;
}

/**
 * يلفّ `(encHex || macHex)` في EnvelopeV1.
 * `encHex`/`macHex` يجب أن تكونا 64 محرفاً (32 بايت) — بايتات المفتاح
 * الأصلية حرفياً بلا إعادة توليد.
 */
export async function sealSpaceKeys(
  material: EnvelopeKeyMaterial,
  spaceId: string,
  keyId: string,
  encHex: string,
  macHex: string,
  nowMs: number = Date.now()
): Promise<EnvelopeV1> {
  if (!HEX_64.test(encHex) || !HEX_64.test(macHex)) {
    throw new EnvelopeError('envelope-malformed', 'bad-space-keys');
  }
  const plain = concatBytes(fromHex(encHex), fromHex(macHex)); // 64 بايت
  const ivBytes = await Crypto.getRandomBytesAsync(16);
  const ctBytes = aesEncryptCtr(material.encKey, ivBytes, plain);

  const ivHex = toHex(ivBytes);
  const ctHex = toHex(ctBytes);
  const aadBytes = utf8ToBytesLocal(envelopeAad(spaceId, keyId));
  const mac = await hmacSha256Reference(material.macKey, concatBytes(aadBytes, ivBytes, ctBytes));

  return {
    v: 1,
    alg: 'AES-256-CTR-HMAC-SHA256',
    kid: keyId,
    iv: ivHex as Hex,
    ct: ctHex as Hex,
    mac: mac as Hex,
    createdAt: nowMs as UnixMs,
    purpose: 'encrypt',
  };
}

/** تحليل EnvelopeV1 من أي مصدر (JSON/قاعدة) — صارم ويرمي عند أول خلل */
export function parseEnvelope(raw: unknown): EnvelopeV1 {
  if (!raw || typeof raw !== 'object') {
    throw new EnvelopeError('envelope-malformed', 'not-object');
  }
  const value = raw as Partial<EnvelopeV1>;
  if (value.v !== 1 || value.alg !== 'AES-256-CTR-HMAC-SHA256') {
    throw new EnvelopeError('envelope-malformed', 'bad-version-or-alg');
  }
  if (typeof value.kid !== 'string' || value.kid.length === 0 || value.kid.length > 128) {
    throw new EnvelopeError('envelope-malformed', 'bad-kid');
  }
  if (typeof value.iv !== 'string' || !HEX_32.test(value.iv)) {
    throw new EnvelopeError('envelope-malformed', 'bad-iv');
  }
  if (typeof value.ct !== 'string' || value.ct.length === 0 || value.ct.length % 2 !== 0 || !HEX_EVEN.test(value.ct)) {
    throw new EnvelopeError('envelope-malformed', 'bad-ct');
  }
  if (typeof value.mac !== 'string' || !/^[0-9a-fA-F]{64}$/.test(value.mac)) {
    throw new EnvelopeError('envelope-malformed', 'bad-mac');
  }
  if (typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt)) {
    throw new EnvelopeError('envelope-malformed', 'bad-createdAt');
  }
  if (value.purpose !== 'encrypt' && value.purpose !== 'decrypt' &&
      value.purpose !== 'sign' && value.purpose !== 'verify') {
    throw new EnvelopeError('envelope-malformed', 'bad-purpose');
  }
  return value as EnvelopeV1;
}

export interface OpenedSpaceKeys {
  encHex: string;
  macHex: string;
}

/**
 * يفك المغلّف: **HMAC أولاً بزمن ثابت** (encrypt-then-MAC)، ثم AES فقط.
 * `spaceId` الخاطئ أو `keyId` مختلف ⇒ AAD مختلف ⇒ فشل MAC ⇒ رفض.
 * رمز خاطئ ⇒ نفس الرفض (لا نفرّق، وإلا لسرّبنا معلومة).
 */
export async function openEnvelopeKeys(
  raw: unknown,
  spaceId: string,
  material: EnvelopeKeyMaterial,
  expectedKeyId?: string
): Promise<OpenedSpaceKeys> {
  const envelope = parseEnvelope(raw);
  if (expectedKeyId !== undefined && envelope.kid !== expectedKeyId) {
    throw new EnvelopeError('envelope-aad-mismatch', 'kid');
  }
  const ivBytes = fromHex(envelope.iv);
  const ctBytes = fromHex(envelope.ct);
  const aadBytes = utf8ToBytesLocal(envelopeAad(spaceId, envelope.kid));
  const expected = await hmacSha256Reference(
    material.macKey,
    concatBytes(aadBytes, ivBytes, ctBytes)
  );
  if (!timingSafeEqualHex(expected, envelope.mac)) {
    throw new EnvelopeError('envelope-mac-failed');
  }
  const plain = aesDecryptCtr(material.encKey, ivBytes, ctBytes);
  if (plain.length !== 64) {
    throw new EnvelopeError('envelope-plaintext-invalid', 'length');
  }
  return { encHex: toHex(plain.slice(0, 32)), macHex: toHex(plain.slice(32, 64)) };
}

/* ==================== canary (سجل التحقق) ==================== */

/**
 * يسجّل canary مشفراً بـ KEK نفسه: نص ثابت مربوط بالمساحة.
 * في S2 يُفك ويُطابق — إن تلف أو لم يطابق فالمغلّف مشكوك بسلامته.
 */
export async function sealCanary(
  material: EnvelopeKeyMaterial,
  spaceId: string
): Promise<SealedCanary> {
  const plain = utf8ToBytesLocal(canaryAad(spaceId));
  const ivBytes = await Crypto.getRandomBytesAsync(16);
  const ctBytes = aesEncryptCtr(material.encKey, ivBytes, plain);
  const ivHex = toHex(ivBytes);
  const ctHex = toHex(ctBytes);
  const mac = await hmacSha256Reference(
    material.macKey,
    concatBytes(utf8ToBytesLocal(canaryAad(spaceId)), ivBytes, ctBytes)
  );
  return { iv: ivHex, ct: ctHex, mac };
}

/** يفك canary ويتحقق من المطابقة الحرفية (يرمي EnvelopeError عند أي خلل) */
export async function openCanary(
  material: EnvelopeKeyMaterial,
  spaceId: string,
  sealed: SealedCanary | null | undefined
): Promise<void> {
  if (!sealed || typeof sealed.iv !== 'string' || typeof sealed.ct !== 'string' ||
      typeof sealed.mac !== 'string' || !HEX_32.test(sealed.iv) || !HEX_64.test(sealed.mac)) {
    throw new EnvelopeError('envelope-canary-failed', 'malformed');
  }
  const ivBytes = fromHex(sealed.iv);
  const ctBytes = fromHex(sealed.ct);
  const expected = await hmacSha256Reference(
    material.macKey,
    concatBytes(utf8ToBytesLocal(canaryAad(spaceId)), ivBytes, ctBytes)
  );
  if (!timingSafeEqualHex(expected, sealed.mac)) {
    throw new EnvelopeError('envelope-canary-failed', 'mac');
  }
  const plain = aesDecryptCtr(material.encKey, ivBytes, ctBytes);
  // مقارنة بايت-ببايت مع النص المتوقع (بلا TextDecoder — يعمل في Hermes وnode)
  const expectedPlain = utf8ToBytesLocal(canaryAad(spaceId));
  if (plain.length !== expectedPlain.length) {
    throw new EnvelopeError('envelope-canary-failed', 'plaintext');
  }
  let diff = 0;
  for (let i = 0; i < plain.length; i++) diff |= plain[i] ^ expectedPlain[i];
  if (diff !== 0) {
    throw new EnvelopeError('envelope-canary-failed', 'plaintext');
  }
}

/* ==================== كاش الجلسة (ذاكري — لا قرص أبداً) ==================== */

interface UnlockedEntry {
  keyId: string;
  enc: Uint8Array;
  mac: Uint8Array;
}

const unlockedCache = new Map<string, UnlockedEntry>();

/** يخزّن مادة مفتاح مفكوكة لجلسة المساحة (يستدعى بعد نجاح فك المغلّف) */
export function cacheUnlockedKeys(spaceId: string, entry: UnlockedEntry): void {
  unlockedCache.set(spaceId, entry);
}

/** يقرأ المادة المخزنة للجلسة — null إن لم تُفكّ هذه الجلسة */
export function getCachedUnlockedKeys(spaceId: string): UnlockedEntry | null {
  return unlockedCache.get(spaceId) ?? null;
}

/** يمسح كاش مساحة أو الكُل (قفل/تغيير رمز/إزالة) */
export function clearUnlockedKeyCache(spaceId?: string): void {
  if (spaceId === undefined) unlockedCache.clear();
  else unlockedCache.delete(spaceId);
}

/** للاختبارات فقط: حجم الكاش */
export function __getUnlockedCacheSizeForTests(): number {
  return unlockedCache.size;
}
