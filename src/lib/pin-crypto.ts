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
 * رمز الدخول الرئيسي (PIN) + عبارة مرور النسخة الاحتياطية + ملف `.mfz`.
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
 *
 * ما تغيّر في 3.4.0:
 *  ١) عبارة مرور النسخة الاحتياطية أصبحت **منفصلة** عن رمز التطبيق: ٨ أحرف على الأقل
 *     مع حرف ورقم (والرمز القديم ٤–٦ أرقام يبقى مقبولاً للتوافق الخلفي).
 *  ٢) رفع كلفة KDF: سجل الرمز 100000 دورة، وملف `.mfz` 150000 دورة، مع قراءة
 *     الملفات القديمة كما هي (12000 أو 4000 دورة) بلا أي كسر.
 *  ٣) ترقية شفافة لسجل الرمز عند أول تحقق ناجح من سجل قديم (بأقل دورات).
 *  ٤) عدّاد المحاولات انتقل إلى SecureStore مع قفل متصاعد (30ث ← 2د ← 10د).
 */

/** مفتاح سجل الرمز في SecureStore (مشفّر بنظام التشغيل) */
const PIN_KEY = 'mahfazati.pin.v1';
/**
 * عدّاد المحاولات (v2) في SecureStore — لا يحتوي أي سر، لكنه لا يُكتب في AsyncStorage
 * كي لا يستطيع تطبيق آخر تصفيره بسهولة على الأجهزة غير المحمية.
 */
const ATTEMPTS_KEY_SECURE = 'mahfazati.pin.attempts.v2';
/** العدّاد القديم في AsyncStorage — يُقرأ مرة واحدة للترحيل ثم يُحذف ولا يُكتب أبداً */
const ATTEMPTS_KEY_LEGACY = 'mahfazati.pin.attempts.v1';

/** أقل طول مقبول لرمز التطبيق */
export const PIN_MIN_LENGTH = 4;
/** أقصى طول مقبول لرمز التطبيق */
export const PIN_MAX_LENGTH = 6;
/** عدد المحاولات الخاطئة المتتالية قبل القفل المؤقت */
export const PIN_MAX_ATTEMPTS = 5;
/**
 * مدة القفل المؤقت بعد استنفاد المحاولات (٣٠ ثانية) — المرحلة الأولى.
 * يبقى مُصدَّراً للتوافق مع الكود والشاشات القائمة (LockGate).
 */
export const PIN_LOCKOUT_MS = 30_000;
/**
 * مراحل القفل المتصاعد: كل ٥ محاولات فاشلة تُقفل الجهاز لمدة أطول.
 *  - المرحلة 0: ٣٠ ثانية (أول قفل).
 *  - المرحلة 1: دقيقتان (بعد انتهاء الأول ثم ٥ محاولات فاشلة).
 *  - المرحلة 2: ١٠ دقائق، وهي السقف الذي لا يُتجاوز أبداً.
 */
export const PIN_LOCKOUT_STAGES_MS = [PIN_LOCKOUT_MS, 120_000, 600_000] as const;

/**
 * دورات PBKDF2 لسجل الرمز (3.4.0+): 100000 دورة.
 * الرمز ٤–٦ أرقام فقط، فمساحة البحث ضيّقة جداً؛ رفع الدورات يضاعف كلفة كل تخمين
 * على من سرق ملف SecureStore. القفل المتصاعد يبقى خط الدفاع الأول على الجهاز.
 */
export const PIN_KDF_ROUNDS = 100_000;
/** دورات السجلات القديمة (3.2.x / 3.3.0) — تُقرأ كما هي ثم تُرقّى شفافياً */
export const PIN_KDF_ROUNDS_LEGACY = 4_000;

/** أقل طول لعبارة مرور النسخة الاحتياطية */
export const BACKUP_PASSPHRASE_MIN_LENGTH = 8;
/** الطول الذي تبدأ عنده العبارة القوية */
export const BACKUP_PASSPHRASE_STRONG_LENGTH = 12;

/** صيغة ملف النسخة الاحتياطية (تبقى `mfz1` كما هي) */
const MFZ_FORMAT = 'mfz1' as const;
/** نسخة الحاوية القديمة (تبقى 1 كما هي) */
const MFZ_VERSION = 1;
/** نسخة الصيغة داخل الترويسة: غيابها يعني 1 (v3.2.x / v3.3.0)، والقيمة 2 = v3.4.0+ */
export const MFZ_FORMAT_VERSION = 2;
const MFZ_KDF = 'PBKDF2-HMAC-SHA256' as const;
/** دورات PBKDF2 للملفات الجديدة (3.4.0+): 150000 دورة */
export const MFZ_KDF_ITERATIONS = 150_000;
/** دورات الملفات القديمة (3.2.x / 3.3.0) — تُقرأ كما هي */
export const MFZ_KDF_ITERATIONS_LEGACY = 12_000;
/**
 * سقف أمان لدورات KDF في أي ملف يُقرأ من الخارج: ترويسة معبوثة بعدد دورات
 * ضخم (مليار مثلاً) = حرمان خدمة على الجهاز. ما فوق السقف **يُرفض ولا يُقصّ**:
 * قيمة من ملف غير موثوق لا تُشتق منها مفاتيح أبداً، ولا تُقبل «مقيّدة».
 */
export const MAX_KDF_ITERATIONS = 1_000_000;
/**
 * الاسم القديم للسقف نفسه — يبقى مصدَّراً للتوافق الخلفي (سكربت مزامنة الوثائق
 * والاختبارات القائمة تتتبعه، و`parsePinRecord` يحرس به دورات سجل الرمز).
 */
export const MFZ_MAX_ROUNDS = MAX_KDF_ITERATIONS;

/** رمز خطأ الصيغة v2 — يُستعمل في الرسالة ويُفحص آلياً في الاختبارات */
export const MFZ_V2_INVALID = 'mfz-v2-invalid';

/**
 * خطأ صيغة `.mfz`. رسالته تبدأ بـ`mfz-corrupt` (يبقى التوافق مع كل من يطابق
 * الرسالة القديمة) ثم تحمل الرمز المحدد، فتعرف طبقة العرض سبب الرفض بدقة:
 *  - `mfz-corrupt`      : أي خلل في ترويسة v1/البنية العامة.
 *  - `mfz-v2-invalid`   : ترويسة v2 ناقصة أو متعارضة — لا نزول صامت إلى v1.
 */
export class MfzFormatError extends Error {
  readonly code: string;

  constructor(code: string, detail?: string) {
    super(`mfz-corrupt:${code}${detail ? `:${detail}` : ''}`);
    this.name = 'MfzFormatError';
    this.code = code;
  }
}

/* ---------- عبارة مرور النسخة الاحتياطية (منفصلة عن رمز التطبيق) ---------- */

/** نوع العبارة المستعملة في الملف — معلومة غير سرّية تُحفظ في الترويسة */
export type PassphraseKind = 'strong' | 'app-pin';

/** أسباب رفض عبارة المرور — رموز ASCII ثابتة تُترجم في طبقة العرض */
export type BackupPassphraseReason = 'too-short' | 'no-letter' | 'no-digit' | 'weak-symbols';

export interface BackupPassphraseCheck {
  ok: boolean;
  reasons: BackupPassphraseReason[];
}

/** حروف لاتينية + مجموعات يونيكود شائعة (عربية/يونانية/سيريلية…) بلا اعتماد على \p{L} في Hermes */
const LETTER_RE = /[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F\u0370-\u03FF\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u0900-\u097F\u0E00-\u0E7F\u4E00-\u9FFF]/;
/** أرقام لاتينية فقط — كسياسة رمز التطبيق نفسها */
const DIGIT_RE = /[0-9]/;
/** الرموز المقبولة كـ«رمز» في قوة العبارة */
const SYMBOL_RE = /[!@#$%^&*()\-_+=\[\]{};:,.?\/|~]/;

/**
 * تحقق عبارة مرور النسخة الاحتياطية.
 * الصلاحية: ٨ أحرف على الأقل + حرف واحد على الأقل + رقم واحد على الأقل.
 * `weak-symbols` تنبيه إرشادي فقط (غياب الرمز) ولا يجعل `ok` خاطئة.
 */
export function validateBackupPassphrase(pass: string): BackupPassphraseCheck {
  const text = typeof pass === 'string' ? pass : '';
  const reasons: BackupPassphraseReason[] = [];
  if (text.length < BACKUP_PASSPHRASE_MIN_LENGTH) reasons.push('too-short');
  if (!LETTER_RE.test(text)) reasons.push('no-letter');
  if (!DIGIT_RE.test(text)) reasons.push('no-digit');
  if (!SYMBOL_RE.test(text)) reasons.push('weak-symbols');
  const ok =
    !reasons.includes('too-short') &&
    !reasons.includes('no-letter') &&
    !reasons.includes('no-digit');
  return { ok, reasons };
}

export type PassphraseStrength = 'weak' | 'fair' | 'strong';

/**
 * قوة عبارة المرور — دالة نقية حتمية (نفس المدخل ⇒ نفس النتيجة دائماً):
 *  - weak  : أقل من ٨ أحرف، أو بلا حرف/رقم.
 *  - fair  : ٨+ مع حرف ورقم، أو ١٢+ مع حرف ورقم بلا رمز.
 *  - strong: ١٢+ ومعها حرف ورقم ورمز واحد على الأقل من `!@#$%^&*()-_+=[]{};:,.?/|~`.
 */
export function passphraseStrength(pass: string): PassphraseStrength {
  const text = typeof pass === 'string' ? pass : '';
  const hasLetter = LETTER_RE.test(text);
  const hasDigit = DIGIT_RE.test(text);
  const hasSymbol = SYMBOL_RE.test(text);
  if (text.length < BACKUP_PASSPHRASE_MIN_LENGTH || !hasLetter || !hasDigit) return 'weak';
  if (text.length >= BACKUP_PASSPHRASE_STRONG_LENGTH && hasSymbol) return 'strong';
  return 'fair';
}

/* ---------- سجل الرمز في SecureStore ---------- */

/**
 * تجاوز دورات PBKDF2 لسجل الرمز — **للاختبارات فقط**.
 * الـ mock في Jest ينفّذ SHA-256 حقيقياً عند كل استدعاء HMAC، فـ 100000 دورة
 * تستغرق عشرات الثواني داخل الاختبار الواحد. القيمة `null` تعني الإنتاج
 * (PIN_KDF_ROUNDS) دائماً؛ لا يوجد أي مسار في التطبيق يستدعي هذا المُصدَّر.
 */
let pinKdfRoundsOverride: number | null = null;

/** عدد الدورات الذي يُكتب به سجل جديد الآن (الإنتاج: PIN_KDF_ROUNDS) */
function pinKdfTargetRounds(): number {
  return pinKdfRoundsOverride ?? PIN_KDF_ROUNDS;
}

/** للاختبارات فقط: تقليل دورات KDF مؤقتاً (لا يُستعمل في الإنتاج مطلقاً) */
export function __setPinKdfRoundsForTests(rounds: number): void {
  pinKdfRoundsOverride = Number.isFinite(rounds) && rounds >= 1 ? Math.floor(rounds) : null;
}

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
 * السجل الجديد يُكتب بدورات PIN_KDF_ROUNDS (100000) وبملح عشوائي جديد.
 */
export async function setPin(pin: string): Promise<void> {
  if (!validatePinFormat(pin)) throw new Error('pin-invalid');
  if (await hasPinSet()) throw new Error('pin-exists');
  const rounds = pinKdfTargetRounds();
  const salt = toHex(await Crypto.getRandomBytesAsync(16));
  const hash = await pbkdf2Hex(toHex(utf8ToBytes(pin)), salt, rounds, 32);
  await writePinRecord({ salt, hash, rounds, createdAt: new Date().toISOString() });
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
  const rounds = pinKdfTargetRounds();
  const salt = toHex(await Crypto.getRandomBytesAsync(16));
  const hash = await pbkdf2Hex(toHex(utf8ToBytes(newPin)), salt, rounds, 32);
  try {
    await writePinRecord({ salt, hash, rounds, createdAt: new Date().toISOString() });
  } catch {
    return false; // فشل التخزين لا يجوز أن يترك المستخدم بظن أن الرمز تغيّر
  }
  await resetPinFailures();
  return true;
}

/**
 * ترقية سجل قديم شفافياً: ملح جديد + دورات PIN_KDF_ROUNDS.
 * «أفضل جهد» بالكامل: أي فشل في الكتابة يُتجاهل، والدخول ينجح رغم ذلك.
 */
async function upgradePinRecord(pin: string, previous: PinRecord): Promise<void> {
  try {
    const rounds = pinKdfTargetRounds();
    const salt = toHex(await Crypto.getRandomBytesAsync(16));
    const hash = await pbkdf2Hex(toHex(utf8ToBytes(pin)), salt, rounds, 32);
    await writePinRecord({
      salt,
      hash,
      rounds,
      // نحافظ على وقت الإنشاء الأصلي: الترقية ليست رمزاً جديداً
      createdAt: previous.createdAt || new Date().toISOString(),
    });
  } catch {
    // فشل الترقية لا يجوز أن يُفشل تسجيل الدخول نفسه (شاومي/MIUI مثلاً)
  }
}

/**
 * التحقق من الرمز بمقارنة بزمن ثابت (لا تسريب لعدد الحروف المطابقة).
 * عند النجاح من سجل بدورات أقل من PIN_KDF_ROUNDS يُعاد تجزئته وكتابته شفافياً،
 * ويُصفَّر عدّاد المحاولات (المستوى المتصاعد يعود إلى الصفر).
 */
export async function verifyPin(pin: string): Promise<boolean> {
  if (typeof pin !== 'string' || pin.length === 0) return false;
  const record = await readPinRecord();
  if (!record) return false;
  let match: boolean;
  try {
    const hash = await pbkdf2Hex(toHex(utf8ToBytes(pin)), record.salt, record.rounds, 32);
    match = timingSafeEqualHex(hash, record.hash);
  } catch {
    return false;
  }
  if (!match) return false;
  // ١) ترقية شفافة للسجل القديم (بأقل دورات) — لا تُفشل الدخول أبداً
  if (record.rounds < pinKdfTargetRounds()) await upgradePinRecord(pin, record);
  // ٢) نجاح التحقق يُصفّر القفل والتصعيد معاً
  await resetAttemptsAfterSuccess();
  return true;
}

/** تصفير العدّاد بعد نجاح التحقق — لا يرمي ولا يُفشل الدخول */
async function resetAttemptsAfterSuccess(): Promise<void> {
  try {
    const record = await readAttempts();
    if (
      record.failures !== 0 ||
      record.lockedUntil !== 0 ||
      record.stage !== 0 ||
      record.locks !== 0
    ) {
      await resetPinFailures();
    }
  } catch {
    // تجاهل: نجاح الرمز لا يتعلّق بنجاح كتابة العدّاد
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
  attemptsMemoryOnly = false;
  try {
    await SecureStore.deleteItemAsync(ATTEMPTS_KEY_SECURE);
  } catch {
    // تجاهل: لا سر في العدّاد
  }
  try {
    await AsyncStorage.removeItem(ATTEMPTS_KEY_LEGACY);
  } catch {
    // تجاهل: لا سر في العدّاد القديم
  }
}

/* ---------- عدّاد المحاولات (قفل متصاعد) ---------- */

export interface PinAttemptState {
  /** المحاولات المتبقية قبل القفل (0 = مقفل الآن) */
  attemptsLeft: number;
  /** نهاية القفل (0 = غير مقفل) */
  lockedUntil: number;
  /**
   * مستوى التصعيد: فهرس مدة القفل الجاري/الأخير في `PIN_LOCKOUT_STAGES_MS`
   * (0 = أول قفل أو لا قفل، 1 = دقيقتان، 2 = ١٠ دقائق — السقف).
   */
  stage: number;
}

interface AttemptRecord {
  /** محاولات فاشلة متتالية (يُصفَّر عند القفل وعند النجاح) */
  failures: number;
  /** نهاية القفل المؤقت */
  lockedUntil: number;
  /** فهرس مدة القفل المستعملة (0..2) — المعروض في `PinAttemptState.stage` */
  stage: number;
  /** عدد مرات القفل المكتملة (يسقُف عند آخر مرحلة فلا يتجاوز 10 دقائق أبداً) */
  locks: number;
}

/** آخر فهرس صالح في مراحل القفل */
const MAX_LOCKOUT_STAGE = PIN_LOCKOUT_STAGES_MS.length - 1;

/** ذاكرة جلسة للعدّاد: القراءة الثانية لا تلمس القرص */
let attemptCache: AttemptRecord | null = null;
/** SecureStore معطّل: العدّاد في الذاكرة لهذه الجلسة فقط (لا يُكتب في AsyncStorage) */
let attemptsMemoryOnly = false;
/** طابور تسلسلي: كتابتان متزامنتان لا تُفقد إحداهما (لا سباق على العدّاد) */
let attemptQueue: Promise<unknown> = Promise.resolve();

function enqueueAttempts<T>(task: () => Promise<T>): Promise<T> {
  const run = attemptQueue.then(task);
  attemptQueue = run.catch(() => undefined);
  return run;
}

function emptyAttemptRecord(): AttemptRecord {
  return { failures: 0, lockedUntil: 0, stage: 0, locks: 0 };
}

function clampStage(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.floor(n), MAX_LOCKOUT_STAGE);
}

function sanitizeAttempts(raw: string | null): AttemptRecord {
  if (!raw) return emptyAttemptRecord();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return emptyAttemptRecord();
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return emptyAttemptRecord();
  }
  const value = parsed as Partial<AttemptRecord>;
  const failures = Number(value.failures);
  const lockedUntil = Number(value.lockedUntil);
  return {
    failures: Number.isFinite(failures) && failures > 0 ? Math.floor(failures) : 0,
    lockedUntil: Number.isFinite(lockedUntil) && lockedUntil > 0 ? Math.floor(lockedUntil) : 0,
    stage: clampStage(value.stage),
    locks: clampStage(value.locks),
  };
}

/**
 * كتابة العدّاد في SecureStore — تعيد نجاح الكتابة فقط (لا ترمي أبداً).
 * عند الفشل يبقى السجل في ذاكرة الجلسة (`attemptCache`) ولا نكتب في AsyncStorage
 * أبداً: العدّاد المرئي لتطبيق آخر هو ثغرة تجعل القفل بلا معنى.
 */
async function writeAttempts(record: AttemptRecord): Promise<boolean> {
  attemptCache = record;
  try {
    await SecureStore.setItemAsync(ATTEMPTS_KEY_SECURE, JSON.stringify(record), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    attemptsMemoryOnly = false;
    return true;
  } catch {
    attemptsMemoryOnly = true;
    return false;
  }
}

/**
 * ترحيل العدّاد القديم من AsyncStorage — يُقرأ مرة واحدة فقط.
 * `persist=false` (SecureStore معطّل): نقرأ القيمة للجلسة الحالية ولا نحذف المصدر
 * كي تُرحَّل فعلاً في إقلاع لاحق ينجح فيه SecureStore.
 * الحذف لا يحدث إلا بعد نجاح كتابة v2 فعلياً.
 */
async function migrateLegacyAttempts(persist: boolean): Promise<AttemptRecord | null> {
  let raw: string | null = null;
  try {
    raw = await AsyncStorage.getItem(ATTEMPTS_KEY_LEGACY);
  } catch {
    return null;
  }
  if (!raw) return null;
  const record = sanitizeAttempts(raw);
  if (!persist) return record;
  const saved = await writeAttempts(record);
  if (saved) {
    try {
      await AsyncStorage.removeItem(ATTEMPTS_KEY_LEGACY);
    } catch {
      // حذف فاشل لا يضرّ: v2 موجود ولن نعود لقراءة القديم
    }
  }
  return record;
}

async function readAttempts(): Promise<AttemptRecord> {
  if (attemptCache) return attemptCache;
  let stored: string | null = null;
  try {
    stored = await SecureStore.getItemAsync(ATTEMPTS_KEY_SECURE);
  } catch {
    // SecureStore معطّل (شاومي): نستعمل الذاكرة، مع محاولة الاستفادة من العدّاد القديم
    attemptsMemoryOnly = true;
    attemptCache = (await migrateLegacyAttempts(false)) ?? emptyAttemptRecord();
    return attemptCache;
  }
  if (stored !== null) {
    attemptCache = sanitizeAttempts(stored);
    return attemptCache;
  }
  // لا v2: أول إقلاع بعد 3.3.0 — نُرحّل v1 مرة واحدة ثم نمسحه
  attemptCache = (await migrateLegacyAttempts(true)) ?? emptyAttemptRecord();
  return attemptCache;
}

/**
 * حالة القفل الحالية كما تُشتق من العدّاد (قفل منتهٍ = غير مقفل).
 * لا ترمي أبداً: أي فشل يعني «غير مقفل، محاولات كاملة».
 */
export async function getPinAttemptState(now: number = Date.now()): Promise<PinAttemptState> {
  try {
    const record = await readAttempts();
    const stage = clampStage(record.stage);
    if (record.lockedUntil > now) {
      return { attemptsLeft: 0, lockedUntil: record.lockedUntil, stage };
    }
    const failures = Math.min(Math.max(record.failures, 0), PIN_MAX_ATTEMPTS);
    return { attemptsLeft: PIN_MAX_ATTEMPTS - failures, lockedUntil: 0, stage };
  } catch {
    return { attemptsLeft: PIN_MAX_ATTEMPTS, lockedUntil: 0, stage: 0 };
  }
}

/**
 * تسجيل محاولة فاشلة. عند الوصول إلى `PIN_MAX_ATTEMPTS` يبدأ قفل مؤقت
 * ويُصفَّر العدّاد (فبعد انتهاء القفل تعود المحاولات كاملة).
 *
 * التصعيد: أول قفل ٣٠ ثانية، ثم دقيقتان، ثم ١٠ دقائق، ثم يبقى ١٠ دقائق دائماً
 * (السقف لا يُتجاوز مهما تكرّرت المحاولات).
 */
export async function registerPinFailure(now: number = Date.now()): Promise<PinAttemptState> {
  return enqueueAttempts(async () => {
    const record = await readAttempts();
    const stage = clampStage(record.stage);
    // مقفل أصلاً: لا نزيد شيئاً ولا نمدّد المدة
    if (record.lockedUntil > now) {
      return { attemptsLeft: 0, lockedUntil: record.lockedUntil, stage };
    }
    const failures = Math.min(Math.max(record.failures, 0), PIN_MAX_ATTEMPTS - 1) + 1;
    if (failures >= PIN_MAX_ATTEMPTS) {
      const lockStage = Math.min(Math.max(record.locks, 0), MAX_LOCKOUT_STAGE);
      const lockedUntil = now + PIN_LOCKOUT_STAGES_MS[lockStage];
      await writeAttempts({
        failures: 0,
        lockedUntil,
        stage: lockStage,
        locks: Math.min(lockStage + 1, MAX_LOCKOUT_STAGE),
      });
      return { attemptsLeft: 0, lockedUntil, stage: lockStage };
    }
    await writeAttempts({
      failures,
      lockedUntil: 0,
      stage,
      locks: clampStage(record.locks),
    });
    return { attemptsLeft: PIN_MAX_ATTEMPTS - failures, lockedUntil: 0, stage };
  });
}

/** تصفير العدّاد والتصعيد معاً (بعد نجاح أو بعد ضبط/حذف رمز) */
export async function resetPinFailures(): Promise<void> {
  return enqueueAttempts(async () => {
    await writeAttempts(emptyAttemptRecord());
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
  /** دورات KDF — يبقى للقارئات القديمة ويساوي `kdfIterations` في الملفات الجديدة */
  rounds: number;
  /** نسخة صيغة الترويسة: 1 = v3.2.x/3.3.0 (غياب الحقل)، 2 = v3.4.0+ */
  formatVersion: number;
  /** دورات PBKDF2 الفعلية المستعملة في الاشتقاق */
  kdfIterations: number;
  /** نوع العبارة وقت التصدير — معلومة غير سرّية */
  passphraseKind?: PassphraseKind;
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

/**
 * رفض ترويسة عام (v1 أو بنية غير مفهومة) — رسم الرسالة يبقى `mfz-corrupt:<reason>`
 * كي تظل كل المطابقات القائمة على `mfz-corrupt` تعمل.
 */
function throwMfzCorrupt(detail: string): never {
  throw new MfzFormatError('mfz-corrupt', detail);
}

/** رفض ترويسة v2 ناقصة/متعارضة — رمز مستقل `mfz-v2-invalid` بلا أي نزول إلى v1 */
function throwMfzV2Invalid(detail: string): never {
  throw new MfzFormatError(MFZ_V2_INVALID, detail);
}

/** يرفض حسب نسخة الصيغة: v2 ⇒ `mfz-v2-invalid`، وما عداها ⇒ `mfz-corrupt` */
function throwMfzBad(detail: string, isV2: boolean): never {
  if (isV2) throwMfzV2Invalid(detail);
  throwMfzCorrupt(detail);
}

/**
 * يقرأ عدّاد دورات من الترويسة: `null` إن غاب الحقل، أو عدد صحيح داخل
 * `[1, MAX_KDF_ITERATIONS]` فقط.
 * النوع يجب أن يكون `number` فعلاً: لا نقبل نصاً يشبه الرقم (`"150000"`)،
 * ولا كسراً، ولا سالباً، ولا نُقصّ قيمة كبيرة — الملف غير الموثوق يُرفض كاملاً.
 */
function readMfzIterations(
  obj: Record<string, unknown>,
  key: 'rounds' | 'kdfIterations',
  isV2: boolean
): number | null {
  const value = obj[key];
  if (value === undefined) return null;
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > MAX_KDF_ITERATIONS
  ) {
    throwMfzBad(key === 'rounds' ? 'bad-rounds' : 'bad-kdf-iterations', isV2);
  }
  return value;
}

/**
 * تحليل الترويسة — **صارم ويرمي** عند أول خلل (لا `null` صامت):
 * تقبل صيغتين:
 *  - v3.2.x / v3.3.0: بلا `formatVersion` وبلا `kdfIterations` (`rounds` = 12000 أو 4000).
 *  - v3.4.0+       : `formatVersion: 2` و`kdfIterations` **إلزامي** مع إبقاء `rounds`.
 *
 * قواعد الأمان المطبقة هنا:
 *  ١) دورات KDF الفعلية داخل `[1, MAX_KDF_ITERATIONS]` دائماً؛ ما فوق السقف يُرفض
 *     (لا يُقصّ) قبل أي اشتقاق مفتاح.
 *  ٢) `formatVersion: 2` يتطلب `kdfIterations`؛ غيابه أو تعارضه مع `rounds` ⇒
 *     `mfz-v2-invalid` صريح، **لا** معالجة الملف كأنه v1 بدورات `rounds`.
 *  ٣) `formatVersion` أحدث من المدعوم لا يُخمَّن ولا يُقرأ بأي مسار توافق.
 */
function parseMfz(text: unknown): ParsedMfz {
  const clean = normalizeMfzText(text);
  if (!clean) throwMfzCorrupt('not-json-text');
  let raw: unknown;
  try {
    raw = JSON.parse(clean);
  } catch {
    throwMfzCorrupt('invalid-json');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throwMfzCorrupt('not-object');
  const obj = raw as Record<string, unknown>;
  if (obj.format !== MFZ_FORMAT) throwMfzCorrupt('bad-format');
  if (obj.kdf !== MFZ_KDF) throwMfzCorrupt('bad-kdf');
  const version = Number(obj.version);
  if (!Number.isInteger(version) || version !== MFZ_VERSION) throwMfzCorrupt('bad-version');

  // نسخة الصيغة: غيابها يعني 1 (ملفات 3.2.x / 3.3.0)
  const rawFormatVersion = obj.formatVersion === undefined ? 1 : Number(obj.formatVersion);
  if (
    !Number.isInteger(rawFormatVersion) ||
    rawFormatVersion < 1 ||
    rawFormatVersion > MFZ_FORMAT_VERSION
  ) {
    throwMfzCorrupt('unsupported-format-version');
  }
  const isV2 = rawFormatVersion === MFZ_FORMAT_VERSION;

  // حارس DoS: أي عدد دورات غير صحيح أو خارج [1, MAX_KDF_ITERATIONS] ⇒ رفض قبل الاشتقاق
  const rawRounds = readMfzIterations(obj, 'rounds', isV2);
  const rawKdfIterations = readMfzIterations(obj, 'kdfIterations', isV2);

  let kdfIterations: number;
  if (isV2) {
    // v2 تُعلن دوراتها في `kdfIterations`: غيابه ترويسة ناقصة لا ملف v1
    if (rawKdfIterations === null) throwMfzV2Invalid('missing-kdf-iterations');
    kdfIterations = rawKdfIterations;
    // و`rounds` (حيّ للقارئات القديمة) إن حضر يجب أن يطابق، وإلا فهو تعارض
    if (rawRounds !== null && rawRounds !== kdfIterations) {
      throwMfzV2Invalid('rounds-kdf-iterations-mismatch');
    }
  } else {
    // v1: `rounds` هو المصدر (مع تسامح تجاه kdfIterations في ملفات نادرة)
    const legacyIterations = rawKdfIterations ?? rawRounds;
    if (legacyIterations === null) throwMfzCorrupt('missing-iterations');
    kdfIterations = legacyIterations;
  }

  const kind = obj.passphraseKind;
  if (kind !== undefined && kind !== 'strong' && kind !== 'app-pin') {
    throwMfzBad('bad-passphrase-kind', isV2);
  }

  const salt = obj.salt;
  const iv = obj.iv;
  const mac = obj.mac;
  const data = obj.data;
  if (!isHex(salt, 32)) throwMfzBad('bad-salt', isV2);
  if (!isHex(iv, 32)) throwMfzBad('bad-iv', isV2);
  if (!isHex(mac, 64)) throwMfzBad('bad-mac', isV2);
  if (typeof data !== 'string' || data.length === 0 || data.length % 2 !== 0) {
    throwMfzBad('bad-data', isV2);
  }
  if (!/^[0-9a-fA-F]+$/.test(data)) throwMfzBad('bad-data', isV2);

  return {
    header: {
      format: MFZ_FORMAT,
      version,
      kdf: MFZ_KDF,
      rounds: rawRounds ?? kdfIterations,
      formatVersion: rawFormatVersion,
      kdfIterations,
      passphraseKind: kind === 'strong' || kind === 'app-pin' ? kind : undefined,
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

/** هل النص ملف `.mfz` سليم الترويسة؟ (لا يرمي أبداً) */
export function isMfzText(text: string): boolean {
  try {
    parseMfz(text);
    return true;
  } catch {
    return false;
  }
}

/** ترويسة الملف بلا البيانات، أو null إن كان النص تالفاً (لا يرمي أبداً) */
export function parseMfzHeader(text: string): MfzHeader | null {
  try {
    return parseMfz(text).header;
  } catch {
    return null;
  }
}

/** خيارات التشفير — `iterations` للاختبارات فقط (الإنتاج: MFZ_KDF_ITERATIONS) */
export interface MfzEncryptOptions {
  /** عدد دورات PBKDF2 بديل — **للاختبارات فقط** */
  iterations?: number;
  /** نوع العبارة: قوية أو رمز تطبيق قديم (يُستنتج تلقائياً إن غاب) */
  kind?: PassphraseKind;
}

/**
 * يشفّر قاعدة البيانات (JSON) في ملف `.mfz` نصي واحد.
 * المفتاح من **عبارة مرور المستخدم** (أو رمزه القديم ٤–٦ أرقام) والملح عشوائي
 * داخل الترويسة، فالناتج يفكّ على أي جهاز.
 *
 * يقبل:
 *  - عبارة قوية: ٨+ أحرف مع حرف ورقم (والأفضل ١٢+ مع رمز) ⇒ `passphraseKind: 'strong'`.
 *  - رمز تطبيق قديم ٤–٦ أرقام ⇒ `passphraseKind: 'app-pin'` (توافق خلفي كامل).
 *
 * الترويسة الجديدة تحمل `formatVersion: 2` و`kdfIterations: 150000` مع إبقاء
 * `rounds` و`version: 1` كي تظل القارئات القديمة تفهم الملف.
 */
export async function encryptBackupToMfz(
  dbJson: string,
  passphrase: string,
  meta: MfzMeta,
  now: Date = new Date(),
  opts?: MfzEncryptOptions
): Promise<string> {
  if (typeof dbJson !== 'string' || dbJson.length === 0) throw new Error('mfz-empty');
  if (typeof passphrase !== 'string' || passphrase.length === 0) throw new Error('pin-invalid');
  const at = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();

  // ١) نوع العبارة: يُستنتج تلقائياً من الشكل إن لم يُحدَّد، مع احترام قرار المستدعي
  const isLegacyPin = validatePinFormat(passphrase);
  const kind: PassphraseKind = opts?.kind ?? (isLegacyPin ? 'app-pin' : 'strong');
  if (kind === 'app-pin') {
    if (!isLegacyPin) throw new Error('pin-invalid');
  } else if (!(isLegacyPin || validateBackupPassphrase(passphrase).ok)) {
    // عبارة ضعيفة في مسار «قوية» ⇒ رفض واضح (رمز من عائلة mfz-*)
    throw new Error('mfz-weak-passphrase');
  }

  // ٢) الدورات: القيمة الافتراضية الإنتاجية، مع تجاوز اختباري محصور
  const iterations = opts?.iterations === undefined ? MFZ_KDF_ITERATIONS : Number(opts.iterations);
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_KDF_ITERATIONS) {
    throw new Error('mfz-bad-iterations');
  }

  const salt = toHex(await Crypto.getRandomBytesAsync(16));
  const iv = toHex(await Crypto.getRandomBytesAsync(16));
  const keyHex = await pbkdf2Hex(toHex(utf8ToBytes(passphrase)), salt, iterations, 32);
  const encKey = fromHex(await sha256Hex(keyHex + ':enc'));
  const macKey = fromHex(await sha256Hex(keyHex + ':mac'));

  const ctr = new aesjs.ModeOfOperation.ctr(encKey, new aesjs.Counter(fromHex(iv)));
  const cipherHex = toHex(ctr.encrypt(utf8ToBytes(dbJson)));
  // التوقيع يغطي الملح والـ IV والنص المشفّر: أي عبث في أي منها يُكشف قبل فك التشفير
  // (يبقى بهذا الشكل بالضبط كي تُتحقّق الملفات القديمة بنفس الطريقة)
  const mac = await hmacSha256Hex(macKey, `${salt}:${iv}:${cipherHex}`);

  const file = {
    format: MFZ_FORMAT,
    version: MFZ_VERSION,
    kdf: MFZ_KDF,
    // `rounds` = الدورات الفعلية: تحفظه القارئات القديمة وتتجاهل الحقول الجديدة
    rounds: iterations,
    formatVersion: MFZ_FORMAT_VERSION,
    kdfIterations: iterations,
    passphraseKind: kind,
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
 * - رمز/عبارة خاطئة أو ملف معبوث ⇒ `mfz-wrong-pin` (لا نفرّق: التفريق يسرّب معلومة).
 * - ترويسة غير مطابقة للصيغة ⇒ `mfz-corrupt:<reason>`، وترويسة v2 ناقصة/متعارضة
 *   ⇒ `mfz-corrupt:mfz-v2-invalid:<reason>` — **لا نزول صامت إلى مسار v1**.
 *
 * ترتيب العمليات مقصود وآمن (Fail-Fast): اشتقاق المفتاح ⇒ HMAC ⇒ مقارنة بزمن
 * ثابت ⇒ **ثم** اشتقاق مفتاح التشفير وتفكيك AES. فإن فشل التوقيع (رمز خاطئ أو
 * عبث) لا يُنشأ كائن AES ولا يُفكّ حرف واحد من الحمولة.
 *
 * يقبل الملفات القديمة (v3.2.x / 3.3.0) كما هي: يشتق بعدد الدورات المذكور في
 * ترويستها (`rounds`) وبالملح نفسه، فتُفكّ بلا أي ترحيل.
 */
export async function decryptBackupFromMfz(
  mfzText: string,
  passphrase: string
): Promise<{ dbJson: string; header: MfzHeader }> {
  // التحليل يرمي بنفسه (mfz-corrupt / mfz-corrupt:mfz-v2-invalid)
  const { header, data } = parseMfz(mfzText);
  if (typeof passphrase !== 'string' || passphrase.length === 0) {
    throw new Error('mfz-wrong-pin');
  }

  const keyHex = await pbkdf2Hex(
    toHex(utf8ToBytes(passphrase)),
    header.salt,
    header.kdfIterations,
    32
  );
  // ١) التحقق من التوقيع أولاً — قبل اشتقاق مفتاح التشفير وقبل أي AES
  const macKey = fromHex(await sha256Hex(keyHex + ':mac'));
  const expected = await hmacSha256Hex(macKey, `${header.salt}:${header.iv}:${data}`);
  if (!timingSafeEqualHex(expected, header.mac)) throw new Error('mfz-wrong-pin');

  // ٢) التوقيع سليم فقط الآن: نشتق مفتاح التشفير ونفكّ
  const encKey = fromHex(await sha256Hex(keyHex + ':enc'));
  const ctr = new aesjs.ModeOfOperation.ctr(encKey, new aesjs.Counter(fromHex(header.iv)));
  const dbJson = bytesToUtf8(ctr.decrypt(fromHex(data)));
  return { dbJson, header };
}

/* ---------- للاختبارات فقط ---------- */

/**
 * تصفير كل الحالة في الذاكرة (كاش العدّاد وطابور الكتابة وتجاوز دورات KDF)
 * وحذف مفاتيح التخزين (الرمز، العدّاد v2، والعدّاد القديم v1).
 * الحذف «أفضل جهد» بلا انتظار — الاختبارات تُصفّر مخازنها الوهمية بنفسها.
 */
export function __resetPinStateForTests(): void {
  attemptCache = null;
  attemptQueue = Promise.resolve();
  attemptsMemoryOnly = false;
  pinKdfRoundsOverride = null;
  void SecureStore.deleteItemAsync(PIN_KEY).catch(() => undefined);
  void SecureStore.deleteItemAsync(ATTEMPTS_KEY_SECURE).catch(() => undefined);
  void AsyncStorage.removeItem(ATTEMPTS_KEY_LEGACY).catch(() => undefined);
}

/** هل العدّاد يعمل في الذاكرة فقط (SecureStore معطّل)؟ — للاختبارات والتشخيص */
export function __isAttemptCounterMemoryOnlyForTests(): boolean {
  return attemptsMemoryOnly;
}
