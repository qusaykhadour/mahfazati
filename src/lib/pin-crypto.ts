import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import aesjs from 'aes-js';
import {
  bytesToUtf8,
  fromHex,
  hmacSha256Hex,
  pbkdf2Hex,
  sha256Hex,
  timingSafeEqualHex,
  toHex,
  utf8ToBytes,
} from './crypt';

/**
 * رمز الدخول الرئيسي (PIN) + نسخ احتياطي مشفّر بصيغة `.mfz`.
 *
 * لماذا وحدة مستقلة عن `crypt.ts`؟
 *  - `crypt.ts` يحرس قاعدة البيانات بمفتاح محلي لا يعرفه المستخدم؛ أما هنا فالمفتاح
 *    مشتق من **رمز يعرفه المستخدم وحده**، فيصلح للملف المصدَّر الذي يُنقل بين الأجهزة.
 *  - الملف يحمل ترويسته الخاصة (ملح/دورات/IV/MAC) فيُفكّ على جهاز آخر، وبعد تغيير
 *    الرمز لاحقاً، بلا أي اعتماد على حالته الحالية.
 *  - لا نكرّر أي بدائية تشفير: كل شيء يُستورد من `crypt.ts` كما هو.
 *
 * قاعدة الفشل الآمن (Fail-Safe): أي تعطّل في `SecureStore` (شائع على شاومي/MIUI)
 * يعني «لا رمز مضبوط» فقط — لا انهيار للتطبيق أبداً، والبيانات لا تُمس.
 */

/** مفتاح سجل الرمز في SecureStore (مشفّر بنظام التشغيل) */
const PIN_KEY = 'mahfazati.pin.v1';
/** مفتاح عدّاد المحاولات في AsyncStorage (لا يحتوي أي سر) */
const ATTEMPTS_KEY = 'mahfazati.pin.attempts.v1';

/** أقل طول مقبول للرمز */
export const PIN_MIN_LENGTH = 4;
/** أقصى طول مقبول للرمز */
export const PIN_MAX_LENGTH = 6;
/** عدد المحاولات الخاطئة المتتالية قبل القفل المؤقت */
export const PIN_MAX_ATTEMPTS = 5;
/** مدة القفل المؤقت بعد استنفاد المحاولات (٣٠ ثانية) */
export const PIN_LOCKOUT_MS = 30_000;

/**
 * دورات PBKDF2 لسجل الرمز.
 * كل دورة = استدعاءان أصليان للتجزئة عبر الجسر، لذا 4000 كافية عملياً هنا:
 * الرمز ٤–٦ أرقام فقط، والقفل المؤقت (٥ محاولات/٣٠ ثانية) هو خط الدفاع الحقيقي.
 */
const PIN_ROUNDS = 4000;

/** صيغة ملف النسخة الاحتياطية */
const MFZ_FORMAT = 'mfz1' as const;
const MFZ_VERSION = 1;
const MFZ_KDF = 'PBKDF2-HMAC-SHA256' as const;
/** دورات PBKDF2 لملف `.mfz` — أعلى من سجل الرمز لأن الملف يخرج من الجهاز */
const MFZ_ROUNDS = 12000;
/** سقف أمان لدورات الملف: ترويسة معبوثة بعدد دورات ضخم = حرمان خدمة */
const MFZ_MAX_ROUNDS = 1_000_000;

/* ---------- سجل الرمز في SecureStore ---------- */

interface PinRecord {
  /** ملح عشوائي ١٦ بايت (32 hex) */
  salt: string;
  /** PBKDF2-HMAC-SHA256(الرمز، الملح، الدورات، ٣٢ بايت) — 64 hex */
  hash: string;
  /** عدد الدورات — يُحفظ مع السجل لتبقى الترقيات ممكنة */
  rounds: number;
  /** وقت الإنشاء ISO */
  createdAt: string;
}

function isHex(value: unknown, len: number): value is string {
  return typeof value === 'string' && value.length === len && /^[0-9a-fA-F]+$/.test(value);
}

/** هل الرمز صالح شكلاً؟ أرقام فقط بطول ٤–٦ */
export function validatePinFormat(pin: string): boolean {
  if (typeof pin !== 'string') return false;
  if (pin.length < PIN_MIN_LENGTH || pin.length > PIN_MAX_LENGTH) return false;
  return /^[0-9]+$/.test(pin);
}

function parsePinRecord(raw: string | null): PinRecord | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const value = parsed as Partial<PinRecord>;
  if (!isHex(value.salt, 32)) return null;
  if (!isHex(value.hash, 64)) return null;
  const rounds = Number(value.rounds);
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > MFZ_MAX_ROUNDS) return null;
  return {
    salt: value.salt,
    hash: value.hash,
    rounds,
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : '',
  };
}

/** أفضل جهد: يعيد null عند أي فشل في SecureStore (لا يرمي) */
async function readPinRecord(): Promise<PinRecord | null> {
  try {
    return parsePinRecord(await SecureStore.getItemAsync(PIN_KEY));
  } catch {
    return null;
  }
}

async function writePinRecord(record: PinRecord): Promise<void> {
  const text = JSON.stringify(record);
  try {
    await SecureStore.setItemAsync(PIN_KEY, text, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  } catch {
    throw new Error('pin-store-failed');
  }
  // تحقق فعلي بالقراءة: بعض أجهزة MIUI "تكتب" ولا تقرأ بعد إعادة التشغيل
  const back = await readPinRecord();
  if (!back || back.salt !== record.salt || back.hash !== record.hash) {
    throw new Error('pin-store-failed');
  }
}

/** هل يوجد رمز مضبوط؟ أي فشل في SecureStore ⇒ false (وضع بلا رمز) */
export async function hasPinSet(): Promise<boolean> {
  return (await readPinRecord()) !== null;
}

/**
 * ضبط رمز لأول مرة.
 * يرمي `pin-invalid` للصيغة الخاطئة، و`pin-exists` إن كان هناك رمز مضبوط.
 */
export async function setPin(pin: string): Promise<void> {
  if (!validatePinFormat(pin)) throw new Error('pin-invalid');
  if (await hasPinSet()) throw new Error('pin-exists');
  const salt = toHex(await Crypto.getRandomBytesAsync(16));
  const hash = await pbkdf2Hex(toHex(utf8ToBytes(pin)), salt, PIN_ROUNDS, 32);
  await writePinRecord({ salt, hash, rounds: PIN_ROUNDS, createdAt: new Date().toISOString() });
  // رمز جديد = عدّاد محاولات نظيف (الرمز القديم لم يعد صالحاً)
  await resetPinFailures();
}

/**
 * تغيير الرمز: يتحقق من القديم أولاً.
 * true = تغيّر، false = الرمز الحالي خاطئ أو الجديد غير صالح.
 */
export async function changePin(currentPin: string, newPin: string): Promise<boolean> {
  if (!validatePinFormat(newPin)) return false;
  if (!(await verifyPin(currentPin))) return false;
  const salt = toHex(await Crypto.getRandomBytesAsync(16));
  const hash = await pbkdf2Hex(toHex(utf8ToBytes(newPin)), salt, PIN_ROUNDS, 32);
  try {
    await writePinRecord({ salt, hash, rounds: PIN_ROUNDS, createdAt: new Date().toISOString() });
  } catch {
    return false; // فشل التخزين لا يجوز أن يترك المستخدم بظن أن الرمز تغيّر
  }
  await resetPinFailures();
  return true;
}

/** التحقق من الرمز بمقارنة بزمن ثابت (لا تسريب لعدد الحروف المطابقة) */
export async function verifyPin(pin: string): Promise<boolean> {
  if (typeof pin !== 'string' || pin.length === 0) return false;
  const record = await readPinRecord();
  if (!record) return false;
  try {
    const hash = await pbkdf2Hex(toHex(utf8ToBytes(pin)), record.salt, record.rounds, 32);
    return timingSafeEqualHex(hash, record.hash);
  } catch {
    return false;
  }
}

/** حذف الرمز — أفضل جهد، لا يرمي أبداً */
export async function clearPin(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(PIN_KEY);
  } catch {
    // الحذف وسيلة تنظيف لا شرط لنجاح العملية
  }
  attemptCache = null;
  try {
    await AsyncStorage.removeItem(ATTEMPTS_KEY);
  } catch {
    // تجاهل: لا سر في العدّاد
  }
}

/* ---------- عدّاد المحاولات (قفل مؤقت) ---------- */

export interface PinAttemptState {
  /** المحاولات المتبقية قبل القفل (0 = مقفل الآن) */
  attemptsLeft: number;
  /** نهاية القفل (0 = غير مقفل) */
  lockedUntil: number;
}

interface AttemptRecord {
  /** محاولات فاشلة متتالية (يُصفَّر عند القفل وعند النجاح) */
  failures: number;
  /** نهاية القفل المؤقت */
  lockedUntil: number;
}

/** ذاكرة جلسة للعدّاد: القراءة الثانية لا تلمس القرص */
let attemptCache: AttemptRecord | null = null;
/** طابور تسلسلي: كتابتان متزامنتان لا تُفقد إحداهما (لا سباق على العدّاد) */
let attemptQueue: Promise<unknown> = Promise.resolve();

function enqueueAttempts<T>(task: () => Promise<T>): Promise<T> {
  const run = attemptQueue.then(task);
  attemptQueue = run.catch(() => undefined);
  return run;
}

function sanitizeAttempts(raw: string | null): AttemptRecord {
  if (!raw) return { failures: 0, lockedUntil: 0 };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { failures: 0, lockedUntil: 0 };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { failures: 0, lockedUntil: 0 };
  }
  const value = parsed as Partial<AttemptRecord>;
  const failures = Number(value.failures);
  const lockedUntil = Number(value.lockedUntil);
  return {
    failures: Number.isFinite(failures) && failures > 0 ? Math.floor(failures) : 0,
    lockedUntil: Number.isFinite(lockedUntil) && lockedUntil > 0 ? Math.floor(lockedUntil) : 0,
  };
}

async function readAttempts(): Promise<AttemptRecord> {
  if (attemptCache) return attemptCache;
  try {
    const record = sanitizeAttempts(await AsyncStorage.getItem(ATTEMPTS_KEY));
    attemptCache = record;
    return record;
  } catch {
    return { failures: 0, lockedUntil: 0 };
  }
}

async function writeAttempts(record: AttemptRecord): Promise<void> {
  attemptCache = record;
  try {
    await AsyncStorage.setItem(ATTEMPTS_KEY, JSON.stringify(record));
  } catch {
    // فشل الكتابة يعني قفلاً مؤقتاً بلا استمرارية — لا يجوز أن يعطّل التطبيق
  }
}

/** حالة القفل الحالية كما تُشتق من العدّاد (قفل منتهٍ = غير مقفل) */
export async function getPinAttemptState(now: number = Date.now()): Promise<PinAttemptState> {
  const record = await readAttempts();
  if (record.lockedUntil > now) return { attemptsLeft: 0, lockedUntil: record.lockedUntil };
  const failures = Math.min(Math.max(record.failures, 0), PIN_MAX_ATTEMPTS);
  return { attemptsLeft: PIN_MAX_ATTEMPTS - failures, lockedUntil: 0 };
}

/**
 * تسجيل محاولة فاشلة. عند الوصول إلى `PIN_MAX_ATTEMPTS` يبدأ القفل المؤقت
 * ويُصفَّر العدّاد (فبعد انتهاء القفل تعود المحاولات كاملة).
 */
export async function registerPinFailure(now: number = Date.now()): Promise<PinAttemptState> {
  return enqueueAttempts(async () => {
    const record = await readAttempts();
    // مقفل أصلاً: لا نزيد شيئاً ولا نمدّد المدة
    if (record.lockedUntil > now) return { attemptsLeft: 0, lockedUntil: record.lockedUntil };
    const failures = Math.min(Math.max(record.failures, 0), PIN_MAX_ATTEMPTS - 1) + 1;
    if (failures >= PIN_MAX_ATTEMPTS) {
      const lockedUntil = now + PIN_LOCKOUT_MS;
      await writeAttempts({ failures: 0, lockedUntil });
      return { attemptsLeft: 0, lockedUntil };
    }
    await writeAttempts({ failures, lockedUntil: 0 });
    return { attemptsLeft: PIN_MAX_ATTEMPTS - failures, lockedUntil: 0 };
  });
}

/** تصفير العدّاد (بعد نجاح أو بعد ضبط/حذف رمز) */
export async function resetPinFailures(): Promise<void> {
  return enqueueAttempts(async () => {
    await writeAttempts({ failures: 0, lockedUntil: 0 });
  });
}

/* ---------- ملف النسخة الاحتياطية `.mfz` ---------- */

export interface MfzMeta {
  profileId: string;
  profileName: string;
}

export interface MfzHeader {
  format: 'mfz1';
  version: number;
  kdf: 'PBKDF2-HMAC-SHA256';
  rounds: number;
  salt: string;
  iv: string;
  mac: string;
  profileId: string;
  profileName: string;
  exportedAt: string;
}

interface ParsedMfz {
  header: MfzHeader;
  data: string;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * اسم الملف: `mahfazati-<slug>-YYYY-MM-DD.mfz`
 * الـ slug من `A-Za-z0-9` فقط؛ وأي اسم غير لاتيني (عربي مثلاً) ⇒ `space`.
 */
export function buildMfzFileName(profileName: string, date: Date = new Date()): string {
  const at = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const slug =
    String(profileName ?? '')
      .trim()
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'space';
  const stamp = `${at.getFullYear()}-${pad2(at.getMonth() + 1)}-${pad2(at.getDate())}`;
  return `mahfazati-${slug}-${stamp}.mfz`;
}

function normalizeMfzText(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (!clean || clean.charAt(0) !== '{') return null;
  return clean;
}

/** قراءة متحفّظة: أي خلل في الترويسة ⇒ null (لا رمي) */
function parseMfz(text: unknown): ParsedMfz | null {
  const clean = normalizeMfzText(text);
  if (!clean) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(clean);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.format !== MFZ_FORMAT) return null;
  if (obj.kdf !== MFZ_KDF) return null;
  const version = Number(obj.version);
  if (!Number.isInteger(version) || version !== MFZ_VERSION) return null;
  const rounds = Number(obj.rounds);
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > MFZ_MAX_ROUNDS) return null;

  const salt = obj.salt;
  const iv = obj.iv;
  const mac = obj.mac;
  const data = obj.data;
  if (!isHex(salt, 32) || !isHex(iv, 32) || !isHex(mac, 64)) return null;
  if (typeof data !== 'string' || data.length === 0 || data.length % 2 !== 0) return null;
  if (!/^[0-9a-fA-F]+$/.test(data)) return null;

  return {
    header: {
      format: MFZ_FORMAT,
      version,
      kdf: MFZ_KDF,
      rounds,
      salt,
      iv,
      mac,
      profileId: typeof obj.profileId === 'string' ? obj.profileId : '',
      profileName: typeof obj.profileName === 'string' ? obj.profileName : '',
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
    },
    data,
  };
}

/** هل النص ملف `.mfz` سليم الترويسة؟ */
export function isMfzText(text: string): boolean {
  return parseMfz(text) !== null;
}

/** ترويسة الملف بلا البيانات، أو null إن كان النص تالفاً */
export function parseMfzHeader(text: string): MfzHeader | null {
  const parsed = parseMfz(text);
  return parsed ? parsed.header : null;
}

/**
 * يشفّر قاعدة البيانات (JSON) في ملف `.mfz` نصي واحد.
 * المفتاح من **رمز المستخدم** والملح عشوائي داخل الترويسة، فالناتج يفكّ على أي جهاز.
 */
export async function encryptBackupToMfz(
  dbJson: string,
  pin: string,
  meta: MfzMeta,
  now: Date = new Date()
): Promise<string> {
  if (typeof dbJson !== 'string' || dbJson.length === 0) throw new Error('mfz-empty');
  if (typeof pin !== 'string' || pin.length === 0) throw new Error('pin-invalid');
  const at = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();

  const salt = toHex(await Crypto.getRandomBytesAsync(16));
  const iv = toHex(await Crypto.getRandomBytesAsync(16));
  const keyHex = await pbkdf2Hex(toHex(utf8ToBytes(pin)), salt, MFZ_ROUNDS, 32);
  const encKey = fromHex(await sha256Hex(keyHex + ':enc'));
  const macKey = fromHex(await sha256Hex(keyHex + ':mac'));

  const ctr = new aesjs.ModeOfOperation.ctr(encKey, new aesjs.Counter(fromHex(iv)));
  const cipherHex = toHex(ctr.encrypt(utf8ToBytes(dbJson)));
  // التوقيع يغطي الملح والـ IV والنص المشفّر: أي عبث في أي منها يُكشف قبل فك التشفير
  const mac = await hmacSha256Hex(macKey, `${salt}:${iv}:${cipherHex}`);

  const file = {
    format: MFZ_FORMAT,
    version: MFZ_VERSION,
    kdf: MFZ_KDF,
    rounds: MFZ_ROUNDS,
    salt,
    iv,
    mac,
    profileId: String(meta?.profileId ?? ''),
    profileName: String(meta?.profileName ?? ''),
    exportedAt: at.toISOString(),
    data: cipherHex,
  };
  return JSON.stringify(file);
}

/**
 * يفك ملف `.mfz`.
 * - رمز خاطئ أو ملف معبوث ⇒ `mfz-wrong-pin` (لا نفرّق: التفريق يسرّب معلومة).
 * - ملف غير مطابق للصيغة ⇒ `mfz-corrupt`.
 * التوقيع يُتحقق منه **قبل** أي فك تشفير.
 */
export async function decryptBackupFromMfz(
  mfzText: string,
  pin: string
): Promise<{ dbJson: string; header: MfzHeader }> {
  const parsed = parseMfz(mfzText);
  if (!parsed) throw new Error('mfz-corrupt');
  if (typeof pin !== 'string' || pin.length === 0) throw new Error('mfz-wrong-pin');
  const { header, data } = parsed;

  const keyHex = await pbkdf2Hex(toHex(utf8ToBytes(pin)), header.salt, header.rounds, 32);
  const macKey = fromHex(await sha256Hex(keyHex + ':mac'));
  const expected = await hmacSha256Hex(macKey, `${header.salt}:${header.iv}:${data}`);
  if (!timingSafeEqualHex(expected, header.mac)) throw new Error('mfz-wrong-pin');

  const encKey = fromHex(await sha256Hex(keyHex + ':enc'));
  const ctr = new aesjs.ModeOfOperation.ctr(encKey, new aesjs.Counter(fromHex(header.iv)));
  const dbJson = bytesToUtf8(ctr.decrypt(fromHex(data)));
  return { dbJson, header };
}

/* ---------- للاختبارات فقط ---------- */

/**
 * تصفير كل الحالة في الذاكرة (كاش العدّاد وطابور الكتابة) وحذف مفتاحَي التخزين.
 * الحذف «أفضل جهد» بلا انتظار — الاختبارات تُصفّر مخازنها الوهمية بنفسها.
 */
export function __resetPinStateForTests(): void {
  attemptCache = null;
  attemptQueue = Promise.resolve();
  void SecureStore.deleteItemAsync(PIN_KEY).catch(() => undefined);
  void AsyncStorage.removeItem(ATTEMPTS_KEY).catch(() => undefined);
}
