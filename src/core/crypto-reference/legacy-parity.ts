/**
 * أوراكل تكافؤ الواجهة القديمة (Legacy Parity Oracle) — WS-0
 *
 * التنفيذ الإنتاجي الحالي في `src/lib/crypt.ts` يستخدم بنية HMAC غير قياسية:
 * يجزّئ نصَّ ASCII الممثِّل لـ hex الرسالة (عبر `digestStringAsync`) بدلاً من
 * بايتات الرسالة الخام، ويغذي مخرجات الدورات اللاحقة كسلاسل hex نصية.
 *
 * هذا السلوك «مُجمَّد» عمداً: كل البيانات المشفرة الحالية (MACs الصفوف،
 * أغلفة المفاتيح، البذور المشتقة) تعتمد عليه، وتغييره في أي طور يجعل
 * فك تشفير بيانات المستخدمين الموجودة مستحيلاً.
 *
 * يعيد هذا الملف إنتاج دلالات الواجهة القديمة بايت-ببايت حتى تثبت بوابة
 * `crypto-parity` أن أي إعادة كتابة مستقبلية لـ `crypt.ts` ستنتج تماماً
 * نفس المخرجات. الأوراكل القياسي (`sha256.ts` / `pbkdf2.ts`)
 * يبقى متاحاً للتشفير الجديد (مثل Key Envelope v2) حيث تُستخدم بايتات خام.
 */

import { sha256Reference } from './sha256';

/** تحويل hex مطابق تماماً لـ `toHex` في lib/crypt.ts (أحرف صغيرة، رقمان لكل بايت) */
function legacyToHex(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

/** تحويل hex مطابق تماماً لـ `fromHex` في lib/crypt.ts (يجرد غير hex، يرمي على طول فردي) */
function legacyFromHex(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  if (clean.length % 2 !== 0) throw new Error('hex غير صالح');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
  return out;
}

/** XOR hex مطابق تماماً لـ `xorHex` في lib/crypt.ts */
function legacyXorHex(a: string, b: string): string {
  let out = '';
  for (let i = 0; i < a.length; i += 2) {
    out += (parseInt(a.substr(i, 2), 16) ^ parseInt(b.substr(i, 2), 16))
      .toString(16)
      .padStart(2, '0');
  }
  return out;
}

/**
 * HMAC-SHA256 الواجهة القديمة — مطابق بايت-ببايت لـ `hmacSha256Hex` في lib/crypt.ts.
 *
 * @param keyBytes بايتات المفتاح (تُحوَّل لـ hex وتُحشّى بالأصفار أو تُقتطع إلى 128 محرفاً)
 * @param messageHex الرسالة كسلسلة hex — تُجزّأ كنص ASCII وليست كبايتات مفكوكة
 */
export async function hmacSha256LegacyHex(
  keyBytes: Uint8Array,
  messageHex: string
): Promise<string> {
  let keyHex = legacyToHex(keyBytes);
  while (keyHex.length < 128) keyHex += '0';
  if (keyHex.length > 128) keyHex = keyHex.slice(0, 128);

  let ipad = '';
  let opad = '';
  for (let i = 0; i < 128; i += 2) {
    const k = parseInt(keyHex.substr(i, 2), 16);
    ipad += (k ^ 0x36).toString(16).padStart(2, '0');
    opad += (k ^ 0x5c).toString(16).padStart(2, '0');
  }

  // sha256Reference(string) يجزّئ UTF-8 للسلسلة — مطابق لـ digestStringAsync
  // في expo-crypto الحقيقي والموك (كلاهما ASCII هنا فلا لبس في الترميز)
  const inner = await sha256Reference(ipad + messageHex);
  return sha256Reference(opad + inner);
}

/**
 * PBKDF2-HMAC-SHA256 الواجهة القديمة — مطابق بايت-ببايت لـ `pbkdf2Hex` في lib/crypt.ts.
 *
 * الفروق عن القياسي (RFC 8018):
 * - فهرس الكتلة سلسلة hex من 8 محارف (ASCII) وليس 4 بايت big-endian.
 * - ناتج كل دورة يُغذّى في الدورة التالية كسلسلة hex نصية وليس كبايتات.
 * - المفتاح هو بايتات كلمة المرور كما هي (الواجهة تستقبلها hex مفكوكة).
 */
export async function pbkdf2LegacyHex(
  passwordHex: string,
  saltHex: string,
  rounds: number,
  dkLenBytes: number
): Promise<string> {
  const pw = legacyFromHex(passwordHex);
  let acc = '';
  for (let block = 1; acc.length < dkLenBytes * 2; block++) {
    const intHex = block.toString(16).padStart(8, '0');
    let u = await hmacSha256LegacyHex(pw, saltHex + intHex);
    let t = u;
    for (let i = 1; i < rounds; i++) {
      u = await hmacSha256LegacyHex(pw, u);
      t = legacyXorHex(t, u);
    }
    acc += t;
  }
  return acc.slice(0, dkLenBytes * 2);
}