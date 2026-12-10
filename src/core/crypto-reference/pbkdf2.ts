/**
 * تطبيق مرجعي نقي لـ PBKDF2-HMAC-SHA256 (RFC 8018 / RFC 2898) — WS-0
 *
 * يستخدم `sha256Reference` كـ HMAC oracle.
 * لا يعتمد على `expo-crypto` — للأوراكل التحقق فقط.
 */

import { sha256Reference } from './sha256';

/**
 * HMAC-SHA256 نقي — يرجع hex lowercase
 */
export async function hmacSha256Reference(key: Uint8Array, message: Uint8Array): Promise<string> {
  const keyBytes = key;
  const blockSize = 64; // HMAC-SHA256 block size

  // توسيع المفتاح أو تجزئته
  let k = keyBytes;
  if (k.length > blockSize) {
    k = new Uint8Array(await hexToBytes(await sha256Reference(k)));
  }
  if (k.length < blockSize) {
    const padded = new Uint8Array(blockSize);
    padded.set(k);
    k = padded;
  }

  // ipad و opad
  const ipad = new Uint8Array(blockSize);
  const opad = new Uint8Array(blockSize);
  for (let i = 0; i < blockSize; i++) {
    ipad[i] = k[i] ^ 0x36;
    opad[i] = k[i] ^ 0x5c;
  }

  // HMAC = H((K ⊕ opad) || H((K ⊕ ipad) || message))
  const inner = await sha256Reference(concatBytes(ipad, message));
  const outer = await sha256Reference(concatBytes(opad, await hexToBytes(inner)));

  return outer;
}

/** PBKDF2-HMAC-SHA256 نقي (RFC 8018) — يرجع hex lowercase */
export async function pbkdf2Reference(
  password: string | Uint8Array,
  salt: string | Uint8Array,
  iterations: number,
  dkLen: number
): Promise<string> {
  const passwordBytes = typeof password === 'string' ? new TextEncoder().encode(password) : password;
  const saltBytes = typeof salt === 'string' ? new TextEncoder().encode(salt) : salt;

  if (iterations < 1) throw new Error('iterations must be >= 1');
  if (dkLen < 1) throw new Error('dkLen must be >= 1');

  const hLen = 32; // SHA-256 output length
  const l = Math.ceil(dkLen / hLen);
  if (l > 0xffffffff) throw new Error('derived key too long');

  const result = new Uint8Array(l * hLen);

  for (let i = 1; i <= l; i++) {
    const block = await pbkdf2Block(passwordBytes, saltBytes, iterations, i);
    result.set(block, (i - 1) * hLen);
  }

  return Array.from(result.slice(0, dkLen))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** يحسب كتلة واحدة من PBKDF2 (U_1 ⊕ U_2 ⊕ ... ⊕ U_c) */
async function pbkdf2Block(
  password: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  blockIndex: number
): Promise<Uint8Array> {
  // U_1 = PRF(password, salt || INT_32_BE(blockIndex))
  const saltWithBlock = concatBytes(salt, intToBytesBE(blockIndex));
  let u = await hexToBytes(await hmacSha256Reference(password, saltWithBlock));
  const result = new Uint8Array(u);

  // U_i = PRF(password, U_{i-1}) for i = 2..c
  for (let i = 2; i <= iterations; i++) {
    u = await hexToBytes(await hmacSha256Reference(password, u));
    for (let j = 0; j < result.length; j++) {
      result[j] ^= u[j];
    }
  }

  return result;
}

/** يدمج مصفوفتي بايت */
function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const result = new Uint8Array(a.length + b.length);
  result.set(a);
  result.set(b, a.length);
  return result;
}

/** يحول hex string إلى Uint8Array */
async function hexToBytes(hex: string): Promise<Uint8Array> {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return bytes;
}

/** يحول integer 32-bit إلى 4 بايت big-endian */
function intToBytesBE(value: number): Uint8Array {
  const bytes = new Uint8Array(4);
  bytes[0] = (value >>> 24) & 0xff;
  bytes[1] = (value >>> 16) & 0xff;
  bytes[2] = (value >>> 8) & 0xff;
  bytes[3] = value & 0xff;
  return bytes;
}