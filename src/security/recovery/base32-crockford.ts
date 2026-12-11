/**
 * Base32 Crockford encoding and input normalization — WS-G (v3.9.0)
 *
 * One job only: turn 20 bytes (160 bits) into the 32 data characters that the
 * printed Emergency Recovery Key carries, decode them back, and normalize what a
 * human types before anything is compared (docs/09-recovery-key.md §3.1, §3.3).
 *
 * Deliberate rules:
 *  - Crockford alphabet ONLY (`0123456789ABCDEFGHJKMNPQRSTVWXYZ`): no `I`, `L`,
 *    `O` and no `U`. Values are 0..31, so every character is unambiguous on
 *    paper and none of them can be confused with a digit.
 *  - `U` is rejected on purpose: it is the one Crockford letter that exists only
 *    in the optional check-symbol alphabet, and this project never prints it.
 *  - Arabic-Indic (U+0660..U+0669) and Persian (U+06F0..U+06F9) digits are mapped
 *    to ASCII before any comparison; bidi marks, zero-width characters and
 *    separators (- . _ : , ; | / \ and every kind of space) are dropped.
 *  - The check characters are NOT handled here: see ./mod37.ts. This module only
 *    produces/consumes the 32 data characters.
 *
 * Pure functions, no native modules, no storage, no randomness.
 */

/** Crockford base32 alphabet — 32 symbols, no I/L/O/U. */
export const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Characters per printed group (4 data + 1 check, see ./mod37.ts). */
export const RECOVERY_GROUP_SIZE = 5;
/** Printed groups in one key. */
export const RECOVERY_GROUPS = 8;
/** Data characters carried by one key: 8 groups x 4 = 32 (160 bits). */
export const RECOVERY_DATA_CHARS = 32;
/** Total printed characters: 8 groups x 5 = 40. */
export const RECOVERY_PRINTED_CHARS = 40;

const CHAR_VALUE = (() => {
  const table = new Int8Array(128).fill(-1);
  for (let i = 0; i < CROCKFORD_ALPHABET.length; i++) {
    table[CROCKFORD_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

/** Bidi isolates/embeddings, marks and zero-width characters that carry no data. */
const IGNORED_CONTROLS = new Set<number>([
  0x061c, // ARABIC LETTER MARK
  0x200b, // ZERO WIDTH SPACE
  0x200c, // ZERO WIDTH NON-JOINER
  0x200d, // ZERO WIDTH JOINER
  0x200e, // LEFT-TO-RIGHT MARK
  0x200f, // RIGHT-TO-LEFT MARK
  0x202a, // LEFT-TO-RIGHT EMBEDDING
  0x202b, // RIGHT-TO-LEFT EMBEDDING
  0x202c, // POP DIRECTIONAL FORMATTING
  0x202d, // LEFT-TO-RIGHT OVERRIDE
  0x202e, // RIGHT-TO-LEFT OVERRIDE
  0x2060, // WORD JOINER
  0x2066, // LEFT-TO-RIGHT ISOLATE
  0x2067, // RIGHT-TO-LEFT ISOLATE
  0x2068, // FIRST STRONG ISOLATE
  0x2069, // POP DIRECTIONAL ISOLATE
  0xfeff, // ZERO WIDTH NO-BREAK SPACE (stray BOM)
]);

/** Separators a human may type between groups; they are never part of the value. */
const SEPARATORS = new Set<number>([
  0x09, // tab
  0x0a, // LF
  0x0d, // CR
  0x20, // space
  0x2d, // -
  0x2e, // .
  0x2f, // /
  0x3a, // :
  0x3b, // ;
  0x2c, // ,
  0x5c, // \
  0x5f, // _
  0x7c, // |
  0x2022, // bullet
  0x2013, // en dash
  0x2014, // em dash
  0x00a0, // no-break space
  0x00ad, // soft hyphen
  0x2007, // figure space
  0x2009, // thin space
  0x202f, // narrow no-break space
]);

/** Crockford value of one character (0..31), or null when it is outside the alphabet. */
export function crockfordValue(char: string): number | null {
  if (typeof char !== 'string' || char.length !== 1) return null;
  const code = char.charCodeAt(0);
  if (code >= CHAR_VALUE.length) return null;
  const value = CHAR_VALUE[code];
  return value < 0 ? null : value;
}

/** Crockford character for a value 0..31, or null when the value has no symbol. */
export function crockfordChar(value: number): string | null {
  if (!Number.isInteger(value) || value < 0 || value >= CROCKFORD_ALPHABET.length) return null;
  return CROCKFORD_ALPHABET.charAt(value);
}

/** Is this character the excluded `U` (either case)? */
export function isExcludedU(char: string): boolean {
  return char === 'U' || char === 'u';
}

/**
 * Normalize a printed key before any structural check or comparison:
 * Arabic-Indic/Persian digits -> ASCII, lowercase -> uppercase, separators,
 * bidi marks and zero-width characters dropped. Nothing else is rewritten, so a
 * genuinely wrong character still reaches validation and is reported by name.
 */
export function normalizeRecoveryInput(raw: string): string {
  if (typeof raw !== 'string' || raw.length === 0) return '';
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (IGNORED_CONTROLS.has(code) || SEPARATORS.has(code)) continue;
    if (code >= 0x0660 && code <= 0x0669) {
      // Arabic-Indic digits ٠..٩
      out += String.fromCharCode(code - 0x0660 + 0x30);
    } else if (code >= 0x06f0 && code <= 0x06f9) {
      // Persian/Urdu digits ۰..۹
      out += String.fromCharCode(code - 0x06f0 + 0x30);
    } else if (code >= 0x61 && code <= 0x7a) {
      out += String.fromCharCode(code - 0x20);
    } else {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

/** Drop every separator/control and uppercase — then split into printed groups. */
export function normalizeToGroups(raw: string): string[] {
  const normalized = normalizeRecoveryInput(raw);
  const groups: string[] = [];
  for (let i = 0; i + RECOVERY_GROUP_SIZE <= normalized.length; i += RECOVERY_GROUP_SIZE) {
    groups.push(normalized.slice(i, i + RECOVERY_GROUP_SIZE));
  }
  return groups;
}

/**
 * 20 bytes -> 32 Crockford data characters (5 bits each, MSB first).
 * The final 160-bit stream divides exactly into 32 symbols.
 */
export function encodeDataChars(bytes: Uint8Array): string {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 20) {
    throw new RangeError('recovery-base32:encode: expected exactly 20 bytes');
  }
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < bytes.length; i++) {
    buffer = (buffer << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += CROCKFORD_ALPHABET.charAt((buffer >>> bits) & 0x1f);
    }
  }
  return out;
}

/** 32 Crockford data characters -> 20 bytes. Throws on length/character problems. */
export function decodeDataChars(chars: string): Uint8Array {
  if (typeof chars !== 'string' || chars.length !== RECOVERY_DATA_CHARS) {
    throw new RangeError(
      `recovery-base32:decode: expected ${RECOVERY_DATA_CHARS} data characters`
    );
  }
  const bytes = new Uint8Array(20);
  let buffer = 0;
  let bits = 0;
  let index = 0;
  for (let i = 0; i < chars.length; i++) {
    const value = crockfordValue(chars.charAt(i));
    if (value === null) {
      throw new RangeError(`recovery-base32:decode: character ${i + 1} is outside the alphabet`);
    }
    buffer = (buffer << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes[index] = (buffer >>> bits) & 0xff;
      index += 1;
    }
  }
  return bytes;
}
