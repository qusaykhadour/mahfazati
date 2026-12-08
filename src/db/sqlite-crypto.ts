/**
 * تشفير الحقول على مستوى التطبيق + HMAC لكل صف (docs/08 §7).
 *
 * الصيغة (نفس عقد docs §7.2):
 *   { v: 1, alg: "AES-256-CTR-HMAC-SHA256", kid, iv, ct, mac }
 * تُخزَّن TEXT في الأعمدة `*_enc` (SQLite يخزنها كما هي رغم انتماء العمود لـBLOB).
 *
 * قواعد لا تُخترق:
 *  - كل حقل = IV عشوائي 16 بايت مستقل (لا IV مشترك بين حقول الصف).
 *  - MAC الحقل على `v1|kid|table|column|rowId|iv|ct` ويُتحقق منه **قبل** فك AES.
 *  - `row_mac` على القيم الواضحة والمشفرة معاً (حماية أعمدة الفرز والفهرسة).
 *  - المقارنة دائماً بزمن ثابت عبر `timingSafeEqualHex` من `lib/crypt`.
 *
 * @module db/sqlite-crypto
 */

import * as Crypto from 'expo-crypto';
import aesjs from 'aes-js';
import {
  bytesToUtf8,
  fromHex,
  hmacSha256Hex,
  timingSafeEqualHex,
  toHex,
  utf8ToBytes,
} from '../lib/crypt';

/* ==================== ثوابت العقد ==================== */

export const FIELD_CIPHER_VERSION = 1 as const;
export const FIELD_CIPHER_ALG = 'AES-256-CTR-HMAC-SHA256' as const;

/** معرّف نسخة المفتاح الافتراضي — يُخزَّن مع كل حقل فلا يُفكّ بمفتاح جيل آخر */
export const SPACE_KEY_ID_DEFAULT = 'space-key-v1';

/** بادئة أسماء مفاتيح SecureStore لكل مساحة (عقد docs §7.1 — لا تتغير) */
export const SPACE_KEY_PREFIX = 'mahfazati.profile.';

/** فاصل canonical للـrow MAC (Unit Separator) */
export const MAC_SEPARATOR = '\u001F';

/* ==================== أخطاء السلامة ==================== */

export interface TamperDetail {
  /** اسم الجدول (أو empty للخطأ العام) */
  table: string;
  /** اسم العمود — للحقل؛ '\u002A' للصف كله */
  column: string;
  /** معرّف الصف (أو space_id لجدول app_settings) */
  rowId: string;
}

/**
 * خطأ عبث/تلف بيانات مشفرة. لا يُبتلع ولا يُترجم إلى «سجل مفقود»:
 * أي فشل MAC يعني أن قيمة في القرص تغيّرت بعد الكتابة.
 */
export class DataTamperError extends Error {
  readonly table: string;
  readonly column: string;
  readonly rowId: string;

  constructor(message: string, detail: TamperDetail) {
    super(message);
    this.name = 'DataTamperError';
    this.table = detail.table;
    this.column = detail.column;
    this.rowId = detail.rowId;
  }
}

/** مفاتيح المساحة غير متوفرة (Keystore تعطّل / لم تُنشأ بعد) — ليس عبثاً */
export class SpaceKeysUnavailableError extends Error {
  readonly spaceId: string;

  constructor(spaceId: string) {
    super(`space-keys-unavailable:${spaceId}`);
    this.name = 'SpaceKeysUnavailableError';
    this.spaceId = spaceId;
  }
}

/** تمييز خطأ العبث عن أي خطأ آخر (مفيد لواجهة تعرض «البيانات تعرّضت للتلاعب») */
export function isDataTamperError(error: unknown): error is DataTamperError {
  return error instanceof DataTamperError;
}

/* ==================== المفاتيح ==================== */

export interface FieldCipherPayload {
  v: 1;
  alg: 'AES-256-CTR-HMAC-SHA256';
  kid: string;
  iv: string;
  ct: string;
  mac: string;
}

/** مفاتيح مساحة واحدة: AES-256 للتشفير، HMAC-SHA256 للصفوف/الحقول */
export interface SpaceCryptoKeys {
  keyId: string;
  enc: Uint8Array;
  mac: Uint8Array;
}

export interface SpaceKeyNames {
  enc: string;
  mac: string;
  keyId: string;
}

/** أسماء مفاتيح SecureStore لمساحة — العقد الثابت في docs §7.1 */
export function spaceCryptoKeyNames(spaceId: string): SpaceKeyNames {
  return {
    enc: `${SPACE_KEY_PREFIX}${spaceId}.sqlite.enc.v1`,
    mac: `${SPACE_KEY_PREFIX}${spaceId}.sqlite.mac.v1`,
    keyId: `${SPACE_KEY_PREFIX}${spaceId}.sqlite.keyid.v1`,
  };
}

const HEX_32 = /^[0-9a-fA-F]{64}$/;

/**
 * يبني مفاتيح المساحة من سلسلتين hex بطول 64 محرفاً (32 بايت).
 * حتمي بالكامل: نفس المدخلات ⇒ نفس المفاتيح (وهذا ما يجعل فك التشفير ممكناً بعد إعادة التشغيل).
 */
export function deriveSpaceKeys(
  spaceId: string,
  encKeyHex: string,
  macKeyHex: string,
  keyId: string = SPACE_KEY_ID_DEFAULT
): SpaceCryptoKeys {
  if (!HEX_32.test(encKeyHex) || !HEX_32.test(macKeyHex)) {
    throw new Error(`space-keys-invalid:${spaceId}`);
  }
  return {
    keyId: keyId || SPACE_KEY_ID_DEFAULT,
    enc: fromHex(encKeyHex),
    mac: fromHex(macKeyHex),
  };
}

/** محقن مفاتيح المساحة — الاختبارات تمرر مفاتيح مباشرة بلا SecureStore */
export type SpaceKeysResolver = (spaceId: string) => Promise<SpaceCryptoKeys>;

let injectedResolver: SpaceKeysResolver | null = null;

/**
 * يحقن بديلاً لقراءة المفاتيح (اختبار/محاكاة). `null` = العودة للمسار الإنتاجي
 * (SecureStore). لا يُستدعى تلقائياً من أي شاشة.
 */
export function setSpaceKeysResolver(resolver: SpaceKeysResolver | null): void {
  injectedResolver = resolver;
}

/** للاختبارات: إلغاء الحقن */
export function resetSpaceKeysResolver(): void {
  injectedResolver = null;
}

/** واجهة SecureStore التي نستعملها فقط (حتى لا نستورد الوحدة الأصلية في الاختبارات) */
interface SecureStoreLike {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
}

/** تحميل ديناميكي لـSecureStore — لا استيراد أعلى الملف */
async function loadSecureStore(): Promise<SecureStoreLike> {
  const mod = (await import('expo-secure-store')) as unknown as SecureStoreLike;
  return mod;
}

/**
 * يقرأ مفاتيح مساحة عبر المسار المُحقَن أو SecureStore.
 * يرمي `SpaceKeysUnavailableError` إذا غابت (Fail-Closed: لا توليد صامت هنا).
 */
export async function loadSpaceCryptoKeys(spaceId: string): Promise<SpaceCryptoKeys> {
  if (injectedResolver) return injectedResolver(spaceId);

  const names = spaceCryptoKeyNames(spaceId);
  const store = await loadSecureStore();
  let encHex: string | null = null;
  let macHex: string | null = null;
  let keyId: string | null = null;
  try {
    encHex = await store.getItemAsync(names.enc);
    macHex = await store.getItemAsync(names.mac);
    keyId = await store.getItemAsync(names.keyId);
  } catch {
    throw new SpaceKeysUnavailableError(spaceId);
  }
  if (!encHex || !macHex) throw new SpaceKeysUnavailableError(spaceId);
  return deriveSpaceKeys(spaceId, encHex, macHex, keyId ?? SPACE_KEY_ID_DEFAULT);
}

/**
 * ينشئ مفاتيح مساحة إن لم تكن موجودة (مع تحقق قراءة بعد الكتابة —
 * بعض أجهزة شاومي «تكتب» ولا تقرأ). تُستدعى مرة واحدة عند تأسيس مساحة SQLite.
 */
export async function ensureSpaceCryptoKeys(spaceId: string): Promise<SpaceCryptoKeys> {
  if (injectedResolver) return injectedResolver(spaceId);

  const names = spaceCryptoKeyNames(spaceId);
  try {
    return await loadSpaceCryptoKeys(spaceId);
  } catch {
    // لا مفاتيح بعد — نولّدها
  }
  const encHex = toHex(await Crypto.getRandomBytesAsync(32));
  const macHex = toHex(await Crypto.getRandomBytesAsync(32));
  const store = await loadSecureStore();
  await store.setItemAsync(names.enc, encHex);
  await store.setItemAsync(names.mac, macHex);
  await store.setItemAsync(names.keyId, SPACE_KEY_ID_DEFAULT);

  const backEnc = await store.getItemAsync(names.enc);
  const backMac = await store.getItemAsync(names.mac);
  if (backEnc !== encHex || backMac !== macHex) {
    throw new SpaceKeysUnavailableError(spaceId);
  }
  return deriveSpaceKeys(spaceId, encHex, macHex);
}

/* ==================== تشفير الحقل ==================== */

export interface FieldAad {
  table: string;
  column: string;
  rowId: string;
}

function fieldMacMessage(payload: FieldCipherPayload, aad: FieldAad): string {
  // docs §7.3: الرسالة hex لنص UTF-8 ثم HMAC — نفس الترتيب في التشفير والتحقق
  return toHex(
    utf8ToBytes(
      `v1|${payload.kid}|${aad.table}|${aad.column}|${aad.rowId}|${payload.iv}|${payload.ct}`
    )
  );
}

function assertKeys(keys: SpaceCryptoKeys): void {
  if (!keys || keys.enc.length !== 32 || keys.mac.length !== 32) {
    throw new Error('space-keys-invalid:expected-32-byte-keys');
  }
}

/**
 * يشفّر قيمة (تُسلسل JSON) ويعيد حمولة موقعة بصيغة docs §7.2.
 * الحقل نفسه لا يعرف معناه — الرقم والنص والمصفوفة تُشفَّر بنفس الطريقة.
 */
export async function encryptField(
  keys: SpaceCryptoKeys,
  input: unknown,
  aad: FieldAad
): Promise<string> {
  assertKeys(keys);
  const ivBytes = await Crypto.getRandomBytesAsync(16);
  const plain = utf8ToBytes(JSON.stringify(input));

  const counter = new aesjs.Counter(Array.from(ivBytes));
  const ctr = new aesjs.ModeOfOperation.ctr(keys.enc, counter);
  const encrypted = ctr.encrypt(plain);

  const iv = toHex(ivBytes);
  const ct = toHex(encrypted);
  const payload: FieldCipherPayload = {
    v: FIELD_CIPHER_VERSION,
    alg: FIELD_CIPHER_ALG,
    kid: keys.keyId,
    iv,
    ct,
    mac: '',
  };
  payload.mac = await hmacSha256Hex(keys.mac, fieldMacMessage(payload, aad));
  return JSON.stringify(payload);
}

function parseFieldPayload(raw: string, aad: FieldAad): FieldCipherPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new DataTamperError(
      `field-cipher-malformed:${aad.table}.${aad.column}:${aad.rowId}`,
      aad
    );
  }
  const payload = parsed as Partial<FieldCipherPayload> | null;
  if (!payload || payload.v !== FIELD_CIPHER_VERSION || payload.alg !== FIELD_CIPHER_ALG) {
    throw new Error('unsupported-field-cipher');
  }
  if (
    typeof payload.kid !== 'string' ||
    typeof payload.iv !== 'string' ||
    typeof payload.ct !== 'string' ||
    typeof payload.mac !== 'string'
  ) {
    throw new DataTamperError(
      `field-cipher-malformed:${aad.table}.${aad.column}:${aad.rowId}`,
      aad
    );
  }
  return payload as FieldCipherPayload;
}

/**
 * يفك تشفير حقل بعد **التحقق من MAC أولاً** (encrypt-then-MAC).
 * أي تعديل في `iv` أو `ct` أو `kid` ⇒ `DataTamperError` بلا أي محاولة فك.
 */
export async function decryptField<T>(
  keys: SpaceCryptoKeys,
  raw: string,
  aad: FieldAad
): Promise<T> {
  assertKeys(keys);
  const payload = parseFieldPayload(raw, aad);
  const expected = await hmacSha256Hex(keys.mac, fieldMacMessage(payload, aad));
  if (!timingSafeEqualHex(expected, payload.mac)) {
    throw new DataTamperError(
      `field-mac-failed:${aad.table}.${aad.column}:${aad.rowId}`,
      aad
    );
  }
  const counter = new aesjs.Counter(Array.from(fromHex(payload.iv)));
  const ctr = new aesjs.ModeOfOperation.ctr(keys.enc, counter);
  const decrypted = ctr.decrypt(fromHex(payload.ct));
  return JSON.parse(bytesToUtf8(decrypted)) as T;
}

/** تشفير عمود اختياري: null/undefined ⇒ null (العمود NULL في SQLite) */
export async function encryptNullableField(
  keys: SpaceCryptoKeys,
  input: unknown,
  aad: FieldAad
): Promise<string | null> {
  if (input === null || input === undefined) return null;
  return encryptField(keys, input, aad);
}

/** فك عمود اختياري — NULL يبقى null، والقيمة غير null تُتحقق وتُفك */
export async function decryptNullableField<T>(
  keys: SpaceCryptoKeys,
  raw: string | null | undefined,
  aad: FieldAad
): Promise<T | null> {
  if (raw === null || raw === undefined) return null;
  return decryptField<T>(keys, raw, aad);
}

/* ==================== Row MAC ==================== */

/** الجداول التي تحمل `row_mac` */
export type MacTable =
  | 'users'
  | 'spaces'
  | 'accounts'
  | 'categories'
  | 'transactions'
  | 'transaction_splits'
  | 'budgets'
  | 'debts'
  | 'debt_payments'
  | 'goals'
  | 'rate_history'
  | 'app_settings';

/**
 * الأعمدة المشمولة في `row_mac` لكل جدول — الحساسة والفهرسة معاً (docs §7.4).
 * لا تُشمل الطوابع الزمنية `created_at_ms`/`updated_at_ms` لأنها بيانات إدارة لا
 * تُغيّر معنى الصف، وشملها كان سيجبر إعادة توقيع عند أي لمسة تقنية.
 */
export const ROW_MAC_FIELDS: Record<MacTable, readonly string[]> = {
  users: ['id', 'name_enc', 'name_norm', 'is_admin'],
  spaces: ['id', 'user_id', 'name_enc', 'name_norm', 'active', 'last_used_at_ms'],
  accounts: [
    'id',
    'space_id',
    'name_enc',
    'name_norm',
    'kind',
    'currency',
    'opening_enc',
    'opening_sort_minor',
    'archived',
  ],
  categories: ['id', 'space_id', 'name_enc', 'name_norm', 'kind', 'color', 'emoji_enc', 'sort_order'],
  transactions: [
    'id',
    'space_id',
    'kind',
    'amount_enc',
    'amount_sort_minor',
    'currency',
    'account_id',
    'to_account_id',
    'to_amount_enc',
    'to_amount_sort_minor',
    'category_id',
    'note_enc',
    'note_norm',
    'occurred_at_ms',
    'date_ymd',
    'month_ym',
    'applied_rate_buy_enc',
    'applied_rate_sell_enc',
    'applied_rate_market',
    'applied_rate_at_ms',
    'receipt_file_enc',
    'receipt_mime',
    'receipt_bytes',
    'splits_enc',
  ],
  transaction_splits: [
    'id',
    'tx_id',
    'space_id',
    'category_id',
    'amount_enc',
    'amount_sort_minor',
    'note_enc',
    'note_norm',
  ],
  budgets: ['id', 'space_id', 'category_id', 'cap_enc', 'cap_sort_minor', 'month_ym'],
  debts: [
    'id',
    'space_id',
    'direction',
    'party_enc',
    'party_norm',
    'amount_enc',
    'amount_sort_minor',
    'paid_enc',
    'paid_sort_minor',
    'currency',
    'note_enc',
    'note_norm',
    'opened_at_ms',
    'due_at_ms',
    'reminder_id_enc',
    'archived',
  ],
  debt_payments: [
    'id',
    'debt_id',
    'space_id',
    'amount_enc',
    'amount_sort_minor',
    'currency',
    'paid_at_ms',
    'note_enc',
  ],
  goals: [
    'id',
    'space_id',
    'title_enc',
    'title_norm',
    'target_enc',
    'target_sort_minor',
    'saved_enc',
    'saved_sort_minor',
    'currency',
    'note_enc',
    'note_norm',
    'due_at_ms',
    'archived',
  ],
  rate_history: [
    'id',
    'space_id',
    'day_ymd',
    'currency',
    'market',
    'buy_enc',
    'buy_sort_minor',
    'sell_enc',
    'sell_sort_minor',
    'source_enc',
    'captured_at_ms',
  ],
  app_settings: [
    'space_id',
    'settings_enc',
    'base_currency',
    'preferred_market',
    'hide_amounts',
  ],
};

/** أي صف مقروء من SQLite كخريطة أعمدة → قيم */
export type RowValues = Record<string, unknown>;

function macValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? '1' : '0';
  throw new Error('row-mac-unsupported-value-type');
}

/**
 * الصيغة canonical: اسم الجدول أولاً ثم قيم الأعمدة بترتيب `ROW_MAC_FIELDS`،
 * مفصولة بـ`\u001F`. القيم الغائبة تصبح سلسلة فارغة (نفس سلوك docs §7.4).
 */
export function canonicalRow(table: MacTable, row: RowValues): string {
  const fields = ROW_MAC_FIELDS[table];
  const parts: string[] = [table];
  for (const field of fields) parts.push(macValue(row[field]));
  return parts.join(MAC_SEPARATOR);
}

/** HMAC-SHA256 للصف — يُخزَّن في `row_mac` */
export async function computeRowMac(
  keys: SpaceCryptoKeys,
  table: MacTable,
  row: RowValues
): Promise<string> {
  assertKeys(keys);
  const canonical = canonicalRow(table, row);
  return hmacSha256Hex(keys.mac, toHex(utf8ToBytes(canonical)));
}

/**
 * يتحقق من `row_mac` المخزّن — يرمي `DataTamperError` عند أي اختلاف.
 * يُستدعى في **كل** قراءة قبل إعادة السجل للواجهة.
 */
export async function assertRowMac(
  keys: SpaceCryptoKeys,
  table: MacTable,
  row: RowValues
): Promise<void> {
  const stored = macValue(row.row_mac);
  const expected = await computeRowMac(keys, table, row);
  if (!timingSafeEqualHex(expected, stored)) {
    const rowId = macValue(row.id ?? row.space_id ?? '');
    throw new DataTamperError(`row-mac-failed:${table}:${rowId}`, {
      table,
      column: '*',
      rowId,
    });
  }
}
