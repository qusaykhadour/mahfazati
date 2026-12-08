import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import aesjs from 'aes-js';
import { profileDataKey } from './profiles';

/**
 * تشفير البيانات الحساسة (AES-256-CTR + HMAC-SHA256) قبل حفظها في AsyncStorage.
 *
 * استراتيجية المفتاح — ثلاثة أوضاع (حصيلة اختبار عملي على شاومي MIUI/HyperOS):
 *  1) secure   : المفتاح العشوائي في Android Keystore عبر expo-secure-store (الأنسب أمنياً).
 *  2) fallback : أجهزة يتعطل فيها SecureStore عند إعادة التشغيل (مثل شاومي) — نستخدم مفتاحاً
 *                محلياً ثابتاً مشتقاً PBKDF2-HMAC-SHA256 من بذرة عشوائية مخزنة داخل التطبيق،
 *                فيبقى المفتاح ثابتاً ولا تضيع البيانات أبداً عند إعادة التشغيل.
 *  3) locked   : Fail-Closed — يوجد مخزون مشفر لكن مفتاحه غير متوفر. يُمنع منعاً باتاً
 *                توليد مفتاح جديد أو الكتابة فوق البيانات؛ يعمل التطبيق للقراءة فقط
 *                حتى يستورد المستخدم نسخته الاحتياطية أو يمسح البيانات بوعي.
 *
 * الصيغة الحالية v2 مع إبقاء قراءة الصيغة v1 للتوافق الخلفي.
 */

const KEY_NAME = 'mahfazati.db.key.v1';
const PREFIX_V1 = 'mahfazati.enc.v1:';
const PREFIX_V2 = 'mahfazati.enc.v2:';
/** نسخة استرجاع مشفرة دائماً بالمفتاح المحلي المشتق — تنقذ البيانات إذا ضاع مفتاح Keystore */
let recoveryKey = 'mahfazati.db.recovery.v1';
let activeDataKey = 'mahfazati.db.v1';
/** علامة الوضع في AsyncStorage (تخزين موثوق على كل الأجهزة) */
const MODE_MARKER = 'mahfazati.crypt.mode.v1';
/** بذرة المفتاح المحلي (عشوائية، داخل التطبيق) */
const FALLBACK_SEED = 'mahfazati.crypt.fallback.seed.v1';
/** ملح ثابت للتشتقاق */
const PEPPER = 'mahfazati::local-key::v1';
/** دورات PBKDF2 للبذور القديمة (قبل 2.0.0) — يجب البقاء كما هي ليبقى فك التشفير ممكناً */
const PBKDF2_ROUNDS_LEGACY = 1000;
/**
 * دورات PBKDF2 للبذور الجديدة (2.0.0+).
 * كل دورة = استدعاءان أصليان عبر الجسر (HMAC ×2)، لذا لا نرفعها إلى 100k+ التي
 * ستجمّد الإطلاق بثوانٍ في Hermes. 10k أقوى 10× من القديمة وتُحتسب مرة واحدة
 * ثم تُخزَّن في ذاكرة الجلسة (resolvedKeys). يُحفظ العدد بجانب البذرة كي تبقى
 * الترقيات مستقبلية دون كسر فك التشفير.
 */
const PBKDF2_ROUNDS = 10000;
/** مفتاح حفظ عدد دورات البذرة الحالية (غيابه = بذرة قديمة بدورات legacy) */
const FALLBACK_KDF_ROUNDS_KEY = 'mahfazati.crypt.kdf.rounds.v2';
/**
 * علم «الموافقة الصريحة» على الوضع المحلي المشتق (3.4.0+).
 * غيابه = false: لا ننشئ بذرة محلية جديدة بصمت أبداً؛ الجهاز الذي يتعطّل فيه
 * SecureStore يبقى في وضع locked (قراءة فقط) حتى يوافق المستخدم من الإعدادات.
 * الأجهزة التي تحمل MODE_MARKER === 'fallback' منذ إصدار أقدم تبقى تعمل كما هي.
 */
export const FALLBACK_COMPAT_KEY = 'mahfazati.crypt.fallback.compat.v1';

/** نوع وضع التشفير الحالي — يُعرض في شاشة الإعدادات */
export type CryptMode = 'secure' | 'fallback' | 'locked';

type Mode = CryptMode;
interface KeyState {
  mode: Mode;
  enc: Uint8Array;
  mac: Uint8Array;
}

/* ---------- UTF-8 صحيح (بديل aesjs.utils.utf8 الذي يُفسد الحروف المكوّنة من 4 بايت مثل الإيموجي) ---------- */

export function utf8ToBytes(s: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    let cp = s.codePointAt(i) as number;
    if (cp > 0xffff) i++; // زوج بديل — نُقدّم نقطة واحدة
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000)
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      );
  }
  return new Uint8Array(out);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i];
    let cp: number;
    if (b < 0x80) {
      cp = b;
      i += 1;
    } else if (b < 0xe0) {
      cp = ((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f);
      i += 2;
    } else if (b < 0xf0) {
      cp = ((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f);
      i += 3;
    } else {
      cp =
        ((b & 0x07) << 18) |
        ((bytes[i + 1] & 0x3f) << 12) |
        ((bytes[i + 2] & 0x3f) << 6) |
        (bytes[i + 3] & 0x3f);
      i += 4;
    }
    if (cp > 0xffff) {
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      out += String.fromCharCode(cp);
    }
  }
  return out;
}

/* ---------- أدوات hex صغيرة (بديل Buffer غير المتوفر في Hermes) ---------- */

export function toHex(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

export function fromHex(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  if (clean.length % 2 !== 0) throw new Error('hex غير صالح');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
  return out;
}

export function xorHex(a: string, b: string): string {
  let out = '';
  for (let i = 0; i < a.length; i += 2) {
    out += (parseInt(a.substr(i, 2), 16) ^ parseInt(b.substr(i, 2), 16))
      .toString(16)
      .padStart(2, '0');
  }
  return out;
}

/**
 * مقارنة سلسلتين hex بزمن ثابت بالنسبة للمحتوى (مقاومة لهجمات التوقيت).
 * الطول ليس سراً، لذا يُسمح بالخروج المبكر عند اختلافه؛ أما بعد تطابق الطول
 * فتُجمع فروق كل الحروف بـ XOR دون أي توقف مبكر (لا === ولا some ولا break).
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

/* ---------- تجزئة و HMAC و PBKDF2 (كل التمثيلات hex) ---------- */

export async function sha256Hex(data: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, data);
}

/** HMAC-SHA256 بمفتاح bytes على رسالة hex — HMAC قياسي (ipad/opad 64 بايت) */
export async function hmacSha256Hex(keyBytes: Uint8Array, messageHex: string): Promise<string> {
  let keyHex = toHex(keyBytes);
  while (keyHex.length < 128) keyHex += '0';
  if (keyHex.length > 128) keyHex = keyHex.slice(0, 128);
  let ipad = '';
  let opad = '';
  for (let i = 0; i < 128; i += 2) {
    const k = parseInt(keyHex.substr(i, 2), 16);
    ipad += (k ^ 0x36).toString(16).padStart(2, '0');
    opad += (k ^ 0x5c).toString(16).padStart(2, '0');
  }
  const inner = await sha256Hex(ipad + messageHex);
  return sha256Hex(opad + inner);
}

/** PBKDF2-HMAC-SHA256: password و salt و الناتج كلها hex */
export async function pbkdf2Hex(
  passwordHex: string,
  saltHex: string,
  rounds: number,
  dkLenBytes: number
): Promise<string> {
  const pw = fromHex(passwordHex);
  let acc = '';
  for (let block = 1; acc.length < dkLenBytes * 2; block++) {
    const intHex = block.toString(16).padStart(8, '0');
    let u = await hmacSha256Hex(pw, saltHex + intHex);
    let t = u;
    for (let i = 1; i < rounds; i++) {
      u = await hmacSha256Hex(pw, u);
      t = xorHex(t, u);
    }
    acc += t;
  }
  return acc.slice(0, dkLenBytes * 2);
}

/* ---------- إدارة الأوضاع ---------- */

let resolvedKeys: KeyState | null = null;
let resolving: Promise<KeyState> | null = null;

async function buildState(masterHex: string, mode: Exclude<Mode, 'locked'>): Promise<KeyState> {
  const encHex = await sha256Hex(masterHex + ':enc');
  const macHex = await sha256Hex(masterHex + ':mac');
  return { mode, enc: fromHex(encHex), mac: fromHex(macHex) };
}

async function readSecureKey(): Promise<string | null> {
  try {
    const hex = await SecureStore.getItemAsync(KEY_NAME);
    if (hex && /^[0-9a-fA-F]{64}$/.test(hex)) return hex.toLowerCase();
    return null;
  } catch {
    return null; // SecureStore معطل (مثل شاومي) — لا نرمي خطأً
  }
}

async function writeSecureKey(hex: string): Promise<boolean> {
  try {
    await SecureStore.setItemAsync(KEY_NAME, hex, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    // تحقق فعلي من القراءة — بعض الأجهزة "تكتب" ولا تقرأ بعد إعادة التشغيل
    const back = await readSecureKey();
    return back === hex;
  } catch {
    return false;
  }
}

/**
 * حذف مفتاح قاعدة البيانات من Android Keystore — أفضل جهد فقط.
 * لا يرمي أبداً: SecureStore قد يكون معطلاً (شاومي) أو غائباً في بيئة الاختبار،
 * وفشل حذفه لا يجوز أن يوقف المسح الشامل.
 */
export async function deleteSecureKeyAsync(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(KEY_NAME);
  } catch {
    // تجاهل: الحذف وسيلة تنظيف لا شرط لنجاح المسح
  }
}

async function hasEncryptedBlob(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(activeDataKey);
    return !!raw && isEncryptedPayload(raw);
  } catch {
    return false;
  }
}

export function setCryptProfileScope(profileId: string | null): void {
  activeDataKey = profileId ? profileDataKey(profileId, 'db.v2') : 'mahfazati.db.v1';
  recoveryKey = profileId
    ? profileDataKey(profileId, 'recovery.v1')
    : 'mahfazati.db.recovery.v1';
}

export function getRecoveryStorageKey(): string {
  return recoveryKey;
}

export function strToHex(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    out += s.charCodeAt(i).toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * هل وافق المستخدم صراحةً على الوضع المحلي المشتق (fallback)؟
 * الافتراضي false؛ أي فشل في القراءة يعني false (Fail-Closed).
 */
export async function isFallbackCompatEnabled(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(FALLBACK_COMPAT_KEY);
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

/**
 * تفعيل/إيقاف الموافقة على الوضع المحلي المشتق.
 * «أفضل جهد» بالكامل: لا يرمي أبداً مهما كان حال التخزين.
 */
export async function setFallbackCompatEnabled(enabled: boolean): Promise<void> {
  try {
    if (enabled) {
      await AsyncStorage.setItem(FALLBACK_COMPAT_KEY, '1');
    } else {
      await AsyncStorage.removeItem(FALLBACK_COMPAT_KEY);
    }
  } catch {
    // لا يجوز أن يُعطّل فشل كتابة العلم التطبيق — يبقى الوضع الافتراضي (مغلق)
  }
}

/**
 * وضع التشفير الحالي كما حُسم فعلاً في الجلسة (secure/fallback/locked).
 * للعرض في شاشة الإعدادات؛ لا يرمي أبداً (أي فشل ⇒ locked، وهي القراءة الآمنة).
 */
export async function getCryptModeAsync(): Promise<CryptMode> {
  try {
    return (await loadDerivedKeys()).mode;
  } catch {
    return 'locked';
  }
}

async function getFallbackKeyHex(): Promise<string | null> {
  try {
    let seed = await AsyncStorage.getItem(FALLBACK_SEED);
    let rounds = PBKDF2_ROUNDS_LEGACY;
    if (!seed || !/^[0-9a-f]{64}$/.test(seed)) {
      // بذرة جديدة → عدد الدورات القوي، ويُحفظ ليبقى فك التشفير ممكناً دائماً
      seed = toHex(await Crypto.getRandomBytesAsync(32));
      await AsyncStorage.setItem(FALLBACK_SEED, seed);
      await AsyncStorage.setItem(FALLBACK_KDF_ROUNDS_KEY, String(PBKDF2_ROUNDS));
      rounds = PBKDF2_ROUNDS;
    } else {
      // بذرة موجودة: نقرأ دوراتها المحفوظة (غيابها = بذرة قديمة بدورات legacy)
      const saved = await AsyncStorage.getItem(FALLBACK_KDF_ROUNDS_KEY);
      const parsed = saved ? parseInt(saved, 10) : NaN;
      if (Number.isFinite(parsed) && parsed >= PBKDF2_ROUNDS_LEGACY) rounds = parsed;
    }
    // مفتاح محلي ثابت: PBKDF2-HMAC-SHA256(البذرة، ملح ثابت للتطبيق) بعدد دورات البذرة نفسه
    return pbkdf2Hex(seed, strToHex(PEPPER), rounds, 32);
  } catch {
    return null; // لا يمكن ضمان ثبات البذرة — لا نختار fallback
  }
}

async function resolve(): Promise<KeyState> {
  const marker = await AsyncStorage.getItem(MODE_MARKER);

  // ١) وضع محفوظ صريح
  if (marker === 'fallback') {
    const hex = await getFallbackKeyHex();
    if (hex) return buildState(hex, 'fallback');
    return { mode: 'locked', enc: new Uint8Array(0), mac: new Uint8Array(0) };
  }
  if (marker === 'secure') {
    const hex = await readSecureKey();
    if (hex) return buildState(hex, 'secure');
    // العلامة secure لكن القراءة فشلت: Fail-Closed إن وُجد مخزون مشفر
    if (await hasEncryptedBlob()) {
      return { mode: 'locked', enc: new Uint8Array(0), mac: new Uint8Array(0) };
    }
    // لا مخزون — العلامة قديمة: نعيد التأسيس كأنها بداية
    await AsyncStorage.removeItem(MODE_MARKER);
  }

  // ٢) لا علامة: نقرر
  const hex = await readSecureKey();
  if (hex) {
    await AsyncStorage.setItem(MODE_MARKER, 'secure').catch(() => {});
    return buildState(hex, 'secure');
  }

  // Fail-Closed: مخزون مشفر موجود بلا مفتاح — يُمنع توليد مفتاح جديد فوقه
  if (await hasEncryptedBlob()) {
    return { mode: 'locked', enc: new Uint8Array(0), mac: new Uint8Array(0) };
  }

  // ٣) بداية نظيفة: نحاول SecureStore أولاً
  const fresh = toHex(await Crypto.getRandomBytesAsync(32));
  if (await writeSecureKey(fresh)) {
    await AsyncStorage.setItem(MODE_MARKER, 'secure').catch(() => {});
    return buildState(fresh, 'secure');
  }

  // ٤) SecureStore لا يثبت (شاومي...) — المفتاح المحلي المشتق **اختياري صريح**:
  //    لا ننشئ بذرة جديدة بصمت أبداً. لا موافقة ⇒ locked (قراءة فقط للبيانات المشفرة
  //    الموجودة، ولا كتابة بمفتاح أضعف). الموافقة تُحفظ في FALLBACK_COMPAT_KEY.
  if (await isFallbackCompatEnabled()) {
    const local = await getFallbackKeyHex();
    if (local) {
      await AsyncStorage.setItem(MODE_MARKER, 'fallback').catch(() => {});
      return buildState(local, 'fallback');
    }
  }

  // ٥) Fail-Closed: لا مفتاح Keystore، لا مخزون مشفر، ولا موافقة على المفتاح المحلي.
  //    لا شيء يُفقَد هنا (البداية نظيفة) لكننا لا نكتب بيانات جديدة بمفتاح أضعف؛
  //    يبقى التطبيق للقراءة فقط حتى يوافق المستخدم أو يصلح SecureStore.
  return { mode: 'locked', enc: new Uint8Array(0), mac: new Uint8Array(0) };
}

async function loadDerivedKeys(): Promise<KeyState> {
  if (resolvedKeys) return resolvedKeys;
  if (!resolving) {
    resolving = resolve().then((state) => {
      // demoteToFallback قد تكون حسمت الحالة أثناء حلّ resolve() (سباق الإقلاع) — لا نكتب فوقها
      if (!resolvedKeys) resolvedKeys = state;
      resolving = null;
      return resolvedKeys;
    });
  }
  return resolving;
}

/** حالة المفتاح المحلي المشتق (لبطاقة الاسترجاع) — تُبنى كسولاً */
let fallbackState: KeyState | null = null;
async function loadFallbackState(): Promise<KeyState> {
  if (fallbackState) return fallbackState;
  const hex = await getFallbackKeyHex();
  if (!hex) throw new Error('لا يمكن بناء مفتاح الاسترجاع المحلي');
  fallbackState = await buildState(hex, 'fallback');
  return fallbackState;
}

/** يشفّر ببطاقة الاسترجاع (المفتاح المحلي المشتق) — بلا أي اعتماد على SecureStore */
export async function encryptRecovery(text: string): Promise<string> {
  const state = await loadFallbackState();
  const iv = await Crypto.getRandomBytesAsync(16);
  const ctr = new aesjs.ModeOfOperation.ctr(state.enc, new aesjs.Counter(iv));
  const cipher = ctr.encrypt(utf8ToBytes(text));
  const ivHex = toHex(iv);
  const ctHex = toHex(cipher);
  const mac = await hmacSha256Hex(state.mac, ivHex + ':' + ctHex);
  return `${PREFIX_V2}${ivHex}:${mac}:${ctHex}`;
}

/** يفك بطاقة الاسترجاع — ينجح فقط إذا كان المحتوى مشفراً بالمفتاح المحلي المشتق */
export async function decryptRecovery(payload: string): Promise<string> {
  if (!isEncryptedPayload(payload)) throw new Error('حمولة غير مشفرة');
  const prefix = payload.startsWith(PREFIX_V2) ? PREFIX_V2 : PREFIX_V1;
  const parts = payload.slice(prefix.length).split(':');
  if (parts.length !== 3) throw new Error('صيغة مشفرة غير صالحة');
  const [ivHex, macHex, ctHex] = parts;
  const state = await loadFallbackState();
  const expected = await hmacSha256Hex(state.mac, ivHex + ':' + ctHex);
  // مقارنة بزمن ثابت: لا يكفي أن نرفض العبث، بل بلا تسريب عدد الحروف المطابقة
  if (!timingSafeEqualHex(expected, macHex)) {
    throw new Error('بطاقة الاسترجاع لا تطابق المفتاح المحلي');
  }
  const ctr = new aesjs.ModeOfOperation.ctr(state.enc, new aesjs.Counter(fromHex(ivHex)));
  return bytesToUtf8(ctr.decrypt(fromHex(ctHex)));
}

/**
 * الانتقال الهادئ إلى الوضع المحلي المشتق بعد نجاح الاسترجاع — لا عودة لـ SecureStore.
 *
 * ملاحظة 3.4.0: هذا المسار **صريح ويأتي من مستخدم واعٍ** بعد استرجاع موثوق
 * (بطاقة استرجاع فُكّت بنجاح)، لذلك يعمل حتى لو كانت الموافقة العامة
 * (isFallbackCompatEnabled) مطفأة — الرفض هنا يعني ترك المستخدم بلا مخرج
 * من وضع locked بعد أن أثبت للتو أن بياناته سليمة. الفرق عن resolve() هو
 * أن resolve() لا يُنشئ بذرة بصمت أبداً.
 */
export async function demoteToFallback(): Promise<void> {
  const state = await loadFallbackState();
  resolvedKeys = state;
  resolving = null; // أي resolve() معلّق أصبح قديماً — الحالة المحلية المشتقة هي الحكم
  try {
    await AsyncStorage.setItem(MODE_MARKER, 'fallback');
  } catch {
    // العلامة اختيارية — الحالة المحلية تكفي لهذه الجلسة
  }
}

/** للاختبارات فقط: تصفير حالة المفاتيح في الذاكرة بين الاختبارات */
export function __resetCryptStateForTests(): void {
  resolvedKeys = null;
  resolving = null;
}

/**
 * تصفير كل حالة المفاتيح المخزّنة في ذاكرة الجلسة — بعد المسح الشامل أو تبديل الشخصية.
 * يشمل المفتاح المحلي المشتق (بطاقة الاسترجاع) كذلك، حتى لا تبقى أي بقايا مفاتيح
 * قابلة للاستعمال في الذاكرة بعد أن مُسحت البيانات من القرص.
 * أي عملية تشفير لاحقة تُعيد اشتقاق الحالة من جديد من المصدر (Keystore أو البذرة).
 */
export function clearCryptState(): void {
  resolvedKeys = null;
  resolving = null;
  fallbackState = null;
}

/** مفتاح بطاقة الاسترجاع في AsyncStorage — لمسحه عند المسح الشامل */
export const RECOVERY_STORAGE_KEY = 'mahfazati.db.recovery.v1';

/** true = يوجد مخزون مشفر لا يمكن قراءته — الوضع للقراءة فقط بلا كتابة */
export async function isCryptoLocked(): Promise<boolean> {
  return (await loadDerivedKeys()).mode === 'locked';
}

/* ---------- تشفير/فك التشفير ---------- */

export function isEncryptedPayload(raw: string): boolean {
  return typeof raw === 'string' && (raw.startsWith(PREFIX_V1) || raw.startsWith(PREFIX_V2));
}

/** يشفّر نصاً (JSON عادة) ويرجع حمولة موقعة ببادئة الصيغة — يرمي خطأً في وضع locked */
export async function encryptText(text: string): Promise<string> {
  const state = await loadDerivedKeys();
  if (state.mode === 'locked') throw new Error('crypto-locked: مفتاح فك المخزون غير متوفر');
  const iv = await Crypto.getRandomBytesAsync(16);
  const dataBytes = utf8ToBytes(text);
  const ctr = new aesjs.ModeOfOperation.ctr(state.enc, new aesjs.Counter(iv));
  const cipher = ctr.encrypt(dataBytes);
  const ivHex = toHex(iv);
  const ctHex = toHex(cipher);
  const mac = await hmacSha256Hex(state.mac, ivHex + ':' + ctHex);
  return `${PREFIX_V2}${ivHex}:${mac}:${ctHex}`;
}

/** يفك تشفير حمولة محفوظة — يرمي خطأً عند فشل الـ MAC (عبث أو تلف أو مفتاح آخر) */
export async function decryptText(payload: string): Promise<string> {
  if (!isEncryptedPayload(payload)) throw new Error('حمولة غير مشفرة');
  const prefix = payload.startsWith(PREFIX_V2) ? PREFIX_V2 : PREFIX_V1;
  const parts = payload.slice(prefix.length).split(':');
  if (parts.length !== 3) throw new Error('صيغة مشفرة غير صالحة');
  const [ivHex, macHex, ctHex] = parts;
  if (!/^[0-9a-f]{32}$/.test(ivHex) || !/^[0-9a-f]{64}$/.test(macHex)) {
    throw new Error('صيغة مشفرة غير صالحة');
  }
  const state = await loadDerivedKeys();
  if (state.mode === 'locked') throw new Error('crypto-locked: مفتاح فك المخزون غير متوفر');
  const expected = await hmacSha256Hex(state.mac, ivHex + ':' + ctHex);
  // مقارنة بزمن ثابت (انظر timingSafeEqualHex) — نفس الرسالة والنفي عند فشل الـ MAC
  if (!timingSafeEqualHex(expected, macHex)) {
    throw new Error('فشل التحقق من سلامة البيانات (MAC)');
  }
  const ctr = new aesjs.ModeOfOperation.ctr(state.enc, new aesjs.Counter(fromHex(ivHex)));
  return bytesToUtf8(ctr.decrypt(fromHex(ctHex)));
}
