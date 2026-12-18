/**
 * محرك PBKDF2 الافتراضي (Default PBKDF2 Engine) — WS-A
 *
 * تنفيذ **قياسي (RFC 8018 / RFC 2104)** لـ PBKDF2-HMAC-SHA256 بلغة TypeScript
 * نقية في الذاكرة، مطابق **بايت-ببايت** للأوراكل المرجعي
 * (`crypto-reference/pbkdf2.ts` ⇒ `pbkdf2Reference` عبر `sha256Reference`).
 *
 * لماذا تنفيذ داخلي محسّن وليس استدعاء `hmacSha256Reference` في الحلقة؟
 *  - الأوراكل المرجعي يبني سلاسل hex لكل دورة (تخصيص ذاكرة + parseInt لكل
 *    بايت)، فيقيس ~123µs للدورة — أي ~12.3 ثانية عند 100k دورة.
 *  - المحرك هنا يحمل نفس الخوارزمية القياسية تماماً لكن بلا أي تخصيص في
 *    الحلقة الساخنة: مفاتيح HMAC جاهزة مسبقاً (ipad/opad)، وbuffers وسائط
 *    محجوزة وموسَّطة مسبقاً للرسائل الثابتة الطول (32 بايت)، وتجميع XOR مباشر.
 *  - التكافؤ مع الأوراكل يُثبَّت في `ws-a-key-envelope.test.ts` على متجهات
 *    عشوائية وأطوال متنوعة (دورات 1/2/10/64 وdkLen 32/48/80) — أي انحراف
 *    يفشل الاختبار فوراً.
 *
 * التقطيع (Yielding): تنازل عن خيط JavaScript كل `yieldInterval` دورة
 * (افتراضي 2000) عبر `setTimeout(0)` (macrotask) حتى لا يتجمد واجهة Hermes،
 * مع إرسال `onProgress(0..1)` بعد كل تنازل.
 *
 * الواجهة المصدَّرة تبقى متوافقة للخلف:
 *  - `getPbkdf2Engine` / `setPbkdf2EngineForTests` / `__resetPbkdf2EngineForTests`
 *  - التوقيع الجديد يضيف معاملاً خامساً اختيارياً (`opts`) — الدوال القديمة
 *    بأربعة معاملات تبقى قابلة للإسناد إلى `Pbkdf2EngineFn`.
 */

import { pbkdf2Reference } from '../crypto-reference/pbkdf2';

/* ==================== خيارات المحرك ==================== */

export interface Pbkdf2EngineOptions {
  /** يُستدعى بعد كل تنازل للخيط بكسر بين 0 و1 (ينتهي بـ 1 بالضبط) */
  onProgress?: (fraction: number) => void;
  /** عدد الدورات قبل كل تنازل — الافتراضي 2000 (للاختبارات/التشخيص) */
  yieldInterval?: number;
}

export type Pbkdf2EngineFn = (
  passwordHex: string,
  saltHex: string,
  rounds: number,
  dkLenBytes: number,
  opts?: Pbkdf2EngineOptions
) => Promise<string>;

/**
 * الدورات الافتراضية لاشتقاق `K_pin` في مغلّف المفاتيح.
 *
 * القرار مبني على **قياسات فعلية متكررة** على هذه الآلة (Node/V8، 8GB RAM)
 * ضمن `ws-a-key-envelope.test.ts` (بما فيها تحت حمل الوكلاء المتوازيين):
 *  - 10k ⇒ ~120–175ms، **30k ⇒ ~290–430ms**، 40k ⇒ ~400–710ms،
 *    60k ⇒ ~775–1110ms، 100k ⇒ ~966–1715ms.
 * الهدف `< 600ms` يتحقق بثبات عند 30k (الأسوأ المقاس ~430ms)، بينما 40k
 * يقترب من السقف تحت الحمل و60k/100k تتجاوزه في JS نقي (كل دورة = 4 ضغطات
 * كتلة SHA-256). فاختير **30,000 دورة**: ~7.5× سجل PIN القديم (4,000)
 * و2.5× دورات ملفات `.mfz` القديمة (12,000). المقايضة موثقة في تقرير WS-A:
 * على جهاز أبطأ من Node قد تتجاوز المدة 600ms — يُضبط من هذا الثابت وحده.
 */
export const ENVELOPE_KDF_ROUNDS_DEFAULT = 30_000;

/* ==================== SHA-256 داخلي محسّن (قياسي FIPS 180-4) ==================== */

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const SHA256_INIT = Uint32Array.of(
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
);

/**
 * ضغط كتلة واحدة (64 بايت) — تتراكم على `h`، و`w` جدول رسائل معاد استخدامه
 * (بلا تخصيص في الحلقة الساخنة). دالة متزامنة نقية ⇒ الآمن استخدام buffers
 * على مستوى الوحدة (لا إعادة دخول إطلاقاً).
 */
function compressBlock(h: Uint32Array, w: Uint32Array, block: Uint8Array, off: number): void {
  for (let i = 0; i < 16; i++) {
    const j = off + i * 4;
    w[i] = ((block[j] << 24) | (block[j + 1] << 16) | (block[j + 2] << 8) | block[j + 3]) >>> 0;
  }
  for (let i = 16; i < 64; i++) {
    const x = w[i - 15];
    const y = w[i - 2];
    const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
    const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
  }
  let a = h[0];
  let b = h[1];
  let c = h[2];
  let d = h[3];
  let e = h[4];
  let f = h[5];
  let g = h[6];
  let hh = h[7];
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const ch = (e & f) ^ (~e & g);
    const t1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (S0 + maj) >>> 0;
    hh = g;
    g = f;
    f = e;
    e = (d + t1) >>> 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) >>> 0;
  }
  h[0] = (h[0] + a) >>> 0;
  h[1] = (h[1] + b) >>> 0;
  h[2] = (h[2] + c) >>> 0;
  h[3] = (h[3] + d) >>> 0;
  h[4] = (h[4] + e) >>> 0;
  h[5] = (h[5] + f) >>> 0;
  h[6] = (h[6] + g) >>> 0;
  h[7] = (h[7] + hh) >>> 0;
}

/** scratch على مستوى الوحدة — كل المستدعين متزامنون فلا سباق ولا إعادة دخول */
const scratchH = new Uint32Array(8);
const scratchW = new Uint32Array(64);

/** SHA-256 كامل لرسالة خام — نفس مخرجات `sha256Reference` بايت-ببايت */
export function sha256Bytes(msg: Uint8Array): Uint8Array {
  const msgLen = msg.length;
  // نفس صيغة التوسيط في sha256Reference حرفياً
  const padLen = (56 - ((msgLen + 1) % 64) + 64) % 64;
  const padded = new Uint8Array(msgLen + 1 + padLen + 8);
  padded.set(msg);
  padded[msgLen] = 0x80;
  const msgLenBits = msgLen * 8;
  const view = new DataView(padded.buffer, padded.byteOffset + padded.length - 8, 8);
  view.setUint32(0, Math.floor(msgLenBits / 0x100000000), false);
  view.setUint32(4, msgLenBits >>> 0, false);

  scratchH.set(SHA256_INIT);
  for (let o = 0; o < padded.length; o += 64) {
    compressBlock(scratchH, scratchW, padded, o);
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) outView.setUint32(i * 4, scratchH[i], false);
  return out;
}

/**
 * ضغط وسائط مُوسَّطة مسبقاً (طولها مضاعف 64 وتحتوي 0x80 وحقل الطول) —
 * تُستدعى في مسار HMAC الساخن حيث تُجهَّز الوسائط مرة واحدة فقط.
 */
function compressPadded(padded: Uint8Array): Uint8Array {
  scratchH.set(SHA256_INIT);
  for (let o = 0; o < padded.length; o += 64) {
    compressBlock(scratchH, scratchW, padded, o);
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) outView.setUint32(i * 4, scratchH[i], false);
  return out;
}

/* ==================== أدوات بايت/hex ==================== */

const HEX_INDEX = (() => {
  const t = new Int8Array(128).fill(-1);
  for (let i = 0; i < 10; i++) t[48 + i] = i; // 0-9
  for (let i = 0; i < 6; i++) {
    t[97 + i] = 10 + i; // a-f فقط
    t[65 + i] = 10 + i; // A-F فقط
  }
  return t;
})();

/** فك hex صارم — يرمي على أي محرف غير سداسي أو طول فردي */
function hexToBytesStrict(hex: string): Uint8Array {
  if (typeof hex !== 'string' || hex.length % 2 !== 0) {
    throw new Error('pbkdf2-engine: bad-hex');
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    const hi = HEX_INDEX[hex.charCodeAt(i * 2)];
    const lo = HEX_INDEX[hex.charCodeAt(i * 2 + 1)];
    if (hi < 0 || lo < 0) throw new Error('pbkdf2-engine: bad-hex');
    out[i] = (hi << 4) | lo;
  }
  return out;
}

const HEX_CHARS = '0123456789abcdef';

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    out += HEX_CHARS.charAt(b >>> 4) + HEX_CHARS.charAt(b & 0x0f);
  }
  return out;
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

/* ==================== HMAC-SHA256 (RFC 2104) بسياق مُجهَّز ==================== */

interface HmacCtx {
  innerPad: Uint8Array; // 64 بايت: المفتاح ⊕ ipad
  outerPad: Uint8Array; // 64 بايت: المفتاح ⊕ opad
}

/**
 * تجهيز مفتاح HMAC مرة واحدة — مطابق تماماً لـ `hmacSha256Reference`:
 * مفتاح أطول من 64 بايت يُجزَّأ SHA-256، والأقصر يُحشى أصفاراً إلى 64.
 */
function makeHmacCtx(key: Uint8Array): HmacCtx {
  let k = key;
  if (k.length > 64) k = sha256Bytes(k);
  const innerPad = new Uint8Array(64);
  const outerPad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    const b = i < k.length ? k[i] : 0;
    innerPad[i] = b ^ 0x36;
    outerPad[i] = b ^ 0x5c;
  }
  return { innerPad, outerPad };
}

/** HMAC عام لأي طول رسالة — يُستعمل مرة واحدة لكل كتلة (رسالة الملح) */
function hmacGeneric(ctx: HmacCtx, msg: Uint8Array, out: Uint8Array): void {
  const inner = sha256Bytes(concatBytes(ctx.innerPad, msg));
  const outer = sha256Bytes(concatBytes(ctx.outerPad, inner));
  out.set(outer, 0);
}

/**
 * سياق HMAC جاهز لرسائل طولها 32 بايت الثابت (حلقة PBKDF2 الساخنة):
 * buffers الوسائط محجوزة وموسَّطة مسبقاً (رسالة 96 بايت = 64 مفتاح + 32
 *⇒ 128 بعد التوسيط، وحقل الطول = 768 بيت). كل دورة = 4 ضغطات كتلة
 * وبلا أي تخصيص ذاكرة.
 */
interface Fixed32HmacCtx {
  innerBuf: Uint8Array; // ipad || (توضع الرسالة عند 64..96)
  outerBuf: Uint8Array; // opad || inner (32 بايت عند 64..96)
}

function makeFixed32HmacCtx(ctx: HmacCtx): Fixed32HmacCtx {
  const innerBuf = new Uint8Array(128);
  const outerBuf = new Uint8Array(128);
  innerBuf.set(ctx.innerPad, 0);
  outerBuf.set(ctx.outerPad, 0);
  // التوسيط لرسالة طولها 96 بايت: 0x80 عند 96، والطول 768 بيت big-endian
  // في آخر 8 بايت (120..127) ⇒ البايت 126 = 0x03 (768 = 0x0300)
  innerBuf[96] = 0x80;
  outerBuf[96] = 0x80;
  innerBuf[126] = 0x03;
  outerBuf[126] = 0x03;
  return { innerBuf, outerBuf };
}

/** HMAC لرسالة 32 بايت — يكتب الناتج (32 بايت) في `out` */
function hmacFixed32(fctx: Fixed32HmacCtx, msg: Uint8Array, out: Uint8Array): void {
  fctx.innerBuf.set(msg, 64);
  const inner = compressPadded(fctx.innerBuf);
  fctx.outerBuf.set(inner, 64);
  out.set(compressPadded(fctx.outerBuf), 0);
}

/* ==================== PBKDF2-HMAC-SHA256 (RFC 8018) ==================== */

/** تنازل عن خيط JavaScript إلى macrotask (حتى لا يتجمد Hermes) */
function yieldToEventLoop(): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * التنفيذ القياسي المحسّن — مطابق بايت-ببايت لـ `pbkdf2Reference`:
 * نفس تقسيم الكتل، نفس `U_1 = PRF(P, salt || INT_32_BE(i))`،
 * ونفس التراكم `T = U_1 ⊕ U_2 ⊕ ... ⊕ U_c`.
 */
async function pbkdf2Standard(
  passwordHex: string,
  saltHex: string,
  rounds: number,
  dkLenBytes: number,
  opts?: Pbkdf2EngineOptions
): Promise<string> {
  if (!Number.isInteger(rounds) || rounds < 1) throw new Error('iterations must be >= 1');
  if (!Number.isInteger(dkLenBytes) || dkLenBytes < 1) throw new Error('dkLen must be >= 1');

  const password = hexToBytesStrict(passwordHex);
  const salt = hexToBytesStrict(saltHex);
  const ctx = makeHmacCtx(password);
  const fctx = makeFixed32HmacCtx(ctx);

  const hLen = 32;
  const l = Math.ceil(dkLenBytes / hLen);
  const result = new Uint8Array(l * hLen);

  const onProgress = opts?.onProgress;
  const yieldEvery =
    opts?.yieldInterval && opts.yieldInterval > 0 ? Math.floor(opts.yieldInterval) : 2000;
  const totalWork = rounds * l;
  let doneWork = 0;
  let lastReported = -1;

  const report = async (): Promise<void> => {
    await yieldToEventLoop();
    if (!onProgress) return;
    const fraction = Math.min(1, doneWork / totalWork);
    if (fraction !== lastReported) {
      lastReported = fraction;
      onProgress(fraction);
    }
  };

  const u = new Uint8Array(hLen); // U الحالي
  const uNext = new Uint8Array(hLen); // ناتج الدورة التالية
  const saltMsg = new Uint8Array(salt.length + 4);

  for (let block = 1; block <= l; block++) {
    // U_1 = PRF(P, salt || INT_32_BE(block))
    saltMsg.set(salt, 0);
    saltMsg[salt.length] = (block >>> 24) & 0xff;
    saltMsg[salt.length + 1] = (block >>> 16) & 0xff;
    saltMsg[salt.length + 2] = (block >>> 8) & 0xff;
    saltMsg[salt.length + 3] = block & 0xff;
    hmacGeneric(ctx, saltMsg, u);
    const acc = new Uint8Array(u); // T = U_1
    doneWork += 1;
    if (doneWork % yieldEvery === 0) await report();

    // U_i = PRF(P, U_{i-1})؛ T ^= U_i
    for (let c = 2; c <= rounds; c++) {
      hmacFixed32(fctx, u, uNext);
      for (let j = 0; j < hLen; j++) acc[j] ^= uNext[j];
      u.set(uNext);
      doneWork += 1;
      if (doneWork % yieldEvery === 0) await report();
    }

    result.set(acc, (block - 1) * hLen);
  }

  if (onProgress && lastReported !== 1) onProgress(1);
  return bytesToHex(result.subarray(0, dkLenBytes));
}

/* ==================== الدرز (Seam) ==================== */

let injectedEngine: Pbkdf2EngineFn | null = null;

/** يحقن بديلاً للاختبارات (التوقيع القديم بأربعة معاملات يبقى مقبولاً) */
export function setPbkdf2EngineForTests(engine: Pbkdf2EngineFn | null): void {
  injectedEngine = engine;
}

/** يحصل على محرك PBKDF2 الحالي — الافتراضي: المحرك القياسي المحسّن */
export function getPbkdf2Engine(): Pbkdf2EngineFn {
  if (injectedEngine) return injectedEngine;
  return pbkdf2Standard;
}

/** إعادة الضبط للاختبارات */
export function __resetPbkdf2EngineForTests(): void {
  injectedEngine = null;
}

/**
 * المحرك المرجعي البطيء (أوراكل) — يبقى متاحاً للمقارنة والتشخيص:
 * يفوض حرفياً إلى `pbkdf2Reference` من crypto-reference.
 */
export const pbkdf2ReferenceEngine: Pbkdf2EngineFn = (
  passwordHex: string,
  saltHex: string,
  rounds: number,
  dkLenBytes: number
): Promise<string> => pbkdf2Reference(passwordHex, saltHex, rounds, dkLenBytes);