/**
 * Small byte helpers for the recovery module — WS-G (v3.9.0)
 *
 * Kept local on purpose: no Buffer (absent in Hermes), no btoa/atob (absent on
 * some RN engines), no new dependency. Everything here is byte-exact and pure.
 *
 * `zeroize` is the one place that wipes secret material. It overwrites the given
 * buffers in place and is always called from a `finally` block by the slot code,
 * so no temporary key material survives a thrown error either.
 */

const HEX_CHARS = '0123456789abcdef';

/** bytes -> lowercase hex. */
export function toHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const value = bytes[i];
    out += HEX_CHARS.charAt(value >>> 4) + HEX_CHARS.charAt(value & 0x0f);
  }
  return out;
}

/** Strict lowercase/uppercase hex -> bytes; throws on an odd length or a stray character. */
export function fromHex(hex: string): Uint8Array {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    throw new RangeError('recovery-bytes: invalid hex');
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/** Join byte arrays in order. */
export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const part of parts) total += part.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/**
 * Constant-time comparison for two byte arrays of the same length. The length is
 * not a secret (it is fixed by the format), so an early length mismatch is fine;
 * after that every byte is XOR-accumulated with no early exit.
 */
export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array)) return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/* ==================== base64 (standard, padded) ==================== */

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const B64_VALUE = (() => {
  const table = new Int8Array(128).fill(-1);
  for (let i = 0; i < B64_ALPHABET.length; i++) table[B64_ALPHABET.charCodeAt(i)] = i;
  return table;
})();

/** bytes -> standard padded base64. */
export function toBase64(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64_ALPHABET.charAt((n >>> 18) & 0x3f);
    out += B64_ALPHABET.charAt((n >>> 12) & 0x3f);
    out += B64_ALPHABET.charAt((n >>> 6) & 0x3f);
    out += B64_ALPHABET.charAt(n & 0x3f);
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    out += B64_ALPHABET.charAt((n >>> 18) & 0x3f);
    out += B64_ALPHABET.charAt((n >>> 12) & 0x3f);
    out += '==';
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += B64_ALPHABET.charAt((n >>> 18) & 0x3f);
    out += B64_ALPHABET.charAt((n >>> 12) & 0x3f);
    out += B64_ALPHABET.charAt((n >>> 6) & 0x3f);
    out += '=';
  }
  return out;
}

/** Standard padded base64 -> bytes; throws on any malformed input. */
export function fromBase64(text: string): Uint8Array {
  if (typeof text !== 'string' || text.length === 0 || text.length % 4 !== 0) {
    throw new RangeError('recovery-bytes: invalid base64 length');
  }
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((text.length / 4) * 3 - padding);
  let outIndex = 0;
  for (let i = 0; i < text.length; i += 4) {
    const chunk = [0, 1, 2, 3].map((offset) => {
      const char = text.charAt(i + offset);
      if (char === '=') return 0;
      const code = char.charCodeAt(0);
      const value = code < 128 ? B64_VALUE[code] : -1;
      if (value < 0) throw new RangeError('recovery-bytes: invalid base64 character');
      return value;
    });
    const n = (chunk[0] << 18) | (chunk[1] << 12) | (chunk[2] << 6) | chunk[3];
    if (outIndex < out.length) out[outIndex++] = (n >>> 16) & 0xff;
    if (outIndex < out.length) out[outIndex++] = (n >>> 8) & 0xff;
    if (outIndex < out.length) out[outIndex++] = n & 0xff;
  }
  return out;
}

/* ==================== zeroization ==================== */

export type ZeroizeHook = (bytes: Uint8Array, zeroed: boolean) => void;

let hook: ZeroizeHook | null = null;

/**
 * Overwrite every given buffer with zeros. `undefined`/`null` entries are
 * ignored so a `finally` block can pass values that were never assigned.
 * Returns the same array of buffers for convenience.
 */
export function zeroize(...buffers: Array<Uint8Array | null | undefined>): void {
  for (const buffer of buffers) {
    if (!(buffer instanceof Uint8Array)) continue;
    buffer.fill(0);
    if (hook) hook(buffer, buffer.every((value) => value === 0));
  }
}

/** Tests only: observe every buffer that goes through `zeroize`. */
export function __setZeroizeHookForTests(fn: ZeroizeHook | null): void {
  hook = fn;
}

/** Tests only: remove the observer. */
export function __resetZeroizeHookForTests(): void {
  hook = null;
}
