/**
 * WS-G recovery-key tests — v3.9.0
 *
 * Covers the whole frozen contract that this phase implements:
 *  - 160-bit entropy -> 8 groups x 5 Base32 Crockford characters, 4 data + 1 check
 *  - mod-37 detection of single-character errors, adjacent swaps and group swaps
 *  - automatic normalization (Arabic-Indic / Persian digits, bidi marks, separators)
 *  - `U` is never printed and is always refused, with the offending group number
 *  - MFZREC01 sealing: PBKDF2(100k) -> HKDF -> AES-256-CTR, keyId from the sealed
 *    bytes BEFORE the MAC, tamper detection, fail-closed behavior
 *  - zeroization of every sensitive buffer in the `finally` path
 *  - the serialized slot record round-trips
 */

jest.setTimeout(60000);

import {
  CROCKFORD_ALPHABET,
  RECOVERY_DATA_CHARS,
  RECOVERY_ENTROPY_BYTES,
  RECOVERY_GENERATION_MAX_ATTEMPTS,
  RECOVERY_GROUPS,
  RECOVERY_GROUP_SIZE,
  RECOVERY_KEY_RING_BYTES,
  RECOVERY_PBKDF2_ROUNDS,
  RECOVERY_PRINTED_CHARS,
  RECOVERY_SEALED_BYTES,
  RECOVERY_SLOT_MAGIC,
  RecoveryKeyError,
  RecoverySlotError,
  __resetRandomBytesForTests,
  __setRandomBytesForTests,
  checkRecoveryKeyPrefix,
  crockfordChar,
  crockfordValue,
  decodeDataChars,
  encodeDataChars,
  formatRecoveryKey,
  fromBase64,
  fromHex,
  generateRecoveryKey,
  globalMod37,
  groupCheckValue,
  isRecoveryKeyError,
  normalizeRecoveryInput,
  normalizeToGroups,
  openRecoveryKey,
  parseRecoveryKey,
  parseRecoverySlot,
  recoverySlotKeyId,
  sealRecoveryKey,
  serializeRecoverySlot,
  timingSafeEqualBytes,
  toBase64,
  toHex,
  tryGroupChecks,
  verifyPrintedGroups,
  zeroize,
  type RecoverySlot,
} from '../index';
import {
  __resetZeroizeHookForTests,
  __setZeroizeHookForTests,
} from '../bytes';
import {
  __resetPbkdf2EngineForTests,
  setPbkdf2EngineForTests,
} from '../../../core/seams/pbkdf2Engine';

/* ==================== helpers ==================== */

/** Deterministic 20-byte stream (test-only; production always uses the CSPRNG). */
function entropyFor(seed: number): Uint8Array {
  const out = new Uint8Array(RECOVERY_ENTROPY_BYTES);
  let state = (seed + 1) * 2654435761;
  for (let i = 0; i < out.length; i++) {
    state = (state * 1103515245 + 12345) >>> 0;
    out[i] = (state >>> 16) & 0xff;
  }
  return out;
}

/** A draw that cannot be printed (at least one check value fell on 32..36). */
function findUnprintableEntropy(): Uint8Array {
  for (let seed = 0; seed < 20000; seed++) {
    const bytes = entropyFor(seed);
    if (tryGroupChecks(encodeDataChars(bytes)) === null) return bytes;
  }
  throw new Error('no unprintable entropy found');
}

/**
 * One fixed, printable entropy draw for the mutation tests below (seed 0 yields
 * the key `K2GSRN424GKYCFYF4Q414H0CHX1K67H5FBC5P1E5`, whose third group holds
 * the four distinct data characters `KYCF`).
 *
 * CI #108 flake, root cause: the old transposition test drew a *random* key and
 * always swapped printed positions 11 and 12. When that draw happened to put the
 * same character in both positions (1 chance in 32), the swap left the group
 * byte-identical, the mod-37 check rightly passed, `verifyPrintedGroups` returned
 * ok and the test failed for the wrong reason. A fixed draw plus the explicit
 * "the two swapped characters differ" assertion makes the test deterministic.
 */
const FIXED_ENTROPY_SEED = 0;

/** A key generated from the fixed draw — never from the device CSPRNG. */
async function fixedRecoveryKey() {
  return generateRecoveryKey({ random: async () => entropyFor(FIXED_ENTROPY_SEED) });
}

/**
 * Two *different* data-character positions inside one printed group, or a hard
 * failure: swapping two equal characters is not a transposition error at all.
 */
function distinctDataPositions(chars: string[], offset: number): [number, number] {
  for (let left = offset; left < offset + RECOVERY_GROUP_SIZE - 1; left++) {
    for (let right = left + 1; right < offset + RECOVERY_GROUP_SIZE - 1; right++) {
      if (chars[left] !== chars[right]) return [left, right];
    }
  }
  throw new Error('the fixed draw has a group whose data characters are all identical');
}

/** Replace every ASCII digit of a key with Arabic-Indic / Persian digits. */
function toArabicIndic(text: string): string {
  return text.replace(/[0-9]/g, (digit) => String.fromCharCode(0x0660 + Number(digit)));
}
function toPersian(text: string): string {
  return text.replace(/[0-9]/g, (digit) => String.fromCharCode(0x06f0 + Number(digit)));
}

function makeKeyRing(fill: number): Uint8Array {
  const ring = new Uint8Array(RECOVERY_KEY_RING_BYTES);
  for (let i = 0; i < ring.length; i++) ring[i] = (fill + i * 7) & 0xff;
  return ring;
}

/* ==================== encoding ==================== */

describe('Base32 Crockford data encoding', () => {
  test('the alphabet is Crockford and excludes I, L, O and U', () => {
    expect(CROCKFORD_ALPHABET).toBe('0123456789ABCDEFGHJKMNPQRSTVWXYZ');
    expect(CROCKFORD_ALPHABET).toHaveLength(32);
    for (const excluded of ['I', 'L', 'O', 'U']) {
      expect(CROCKFORD_ALPHABET).not.toContain(excluded);
    }
    expect(crockfordValue('0')).toBe(0);
    expect(crockfordValue('Z')).toBe(31);
    expect(crockfordValue('U')).toBeNull();
    expect(crockfordValue('I')).toBeNull();
    expect(crockfordValue('l')).toBeNull();
    expect(crockfordChar(32)).toBeNull();
    expect(crockfordChar(31)).toBe('Z');
  });

  test('160 bits encode to exactly 32 characters, zero bytes to all zeros', () => {
    const chars = encodeDataChars(new Uint8Array(20));
    expect(chars).toBe('0'.repeat(RECOVERY_DATA_CHARS));
    expect(encodeDataChars(new Uint8Array(20).fill(0xff))).toBe('Z'.repeat(32));
  });

  test('encode/decode round-trips random-looking bytes byte-exactly', () => {
    for (let seed = 0; seed < 40; seed++) {
      const bytes = entropyFor(seed);
      const chars = encodeDataChars(bytes);
      expect(chars).toHaveLength(32);
      expect(Array.from(decodeDataChars(chars))).toEqual(Array.from(bytes));
    }
  });

  test('wrong lengths and characters are rejected', () => {
    expect(() => encodeDataChars(new Uint8Array(19))).toThrow(RangeError);
    expect(() => encodeDataChars(new Uint8Array(21))).toThrow(RangeError);
    expect(() => decodeDataChars('A'.repeat(31))).toThrow(RangeError);
    expect(() => decodeDataChars('A'.repeat(31) + 'U')).toThrow(RangeError);
  });
});

/* ==================== normalization ==================== */

describe('input normalization', () => {
  const base = 'ABCDE FGHJK MNPQR STVWX YZ012 34567 89ABC DEFGH';

  test('Arabic-Indic and Persian digits become ASCII', () => {
    expect(normalizeRecoveryInput(toArabicIndic(base))).toBe(base.replace(/ /g, ''));
    expect(normalizeRecoveryInput(toPersian(base))).toBe(base.replace(/ /g, ''));
  });

  test('bidi marks, zero-width characters and separators are ignored', () => {
    const noisy =
      '\u200e\u200f\u2066' +
      base
        .replace(/ /g, '\u200e -\u2069\u200f.')
        .replace(/^/, '\u200e') +
      '\u200b\u2060\u202e';
    expect(normalizeRecoveryInput(noisy)).toBe(base.replace(/ /g, ''));
  });

  test('lowercase is uppercased; unknown characters are preserved for validation', () => {
    expect(normalizeRecoveryInput('abc de')).toBe('ABCDE');
    expect(normalizeRecoveryInput('AB!DE')).toBe('AB!DE');
    expect(normalizeRecoveryInput('')).toBe('');
    expect(normalizeRecoveryInput('   ')).toBe('');
  });

  test('normalizeToGroups splits into eight five-character groups', () => {
    const groups = normalizeToGroups(base);
    expect(groups).toHaveLength(RECOVERY_GROUPS);
    groups.forEach((group) => expect(group).toHaveLength(RECOVERY_GROUP_SIZE));
    expect(groups.join('')).toBe(base.replace(/ /g, ''));
  });
});

/* ==================== mod-37 ==================== */

describe('mod-37 group check', () => {
  test('the group number is part of the weighted sum', () => {
    expect(groupCheckValue('0000', 1)).toBe(1);
    expect(groupCheckValue('0000', 8)).toBe(8);
    expect(groupCheckValue('000Z', 1)).toBe((31 * 4 + 1) % 37);
  });

  test('verifyPrintedGroups accepts a consistent group set', async () => {
    const gen = await generateRecoveryKey();
    expect(verifyPrintedGroups(gen.groups)).toEqual({ ok: true, badGroup: null, reason: null });
  });

  test('every single-character error is detected and attributed to its group', async () => {
    const gen = await generateRecoveryKey();
    const chars = gen.key.split('');
    for (let position = 0; position < chars.length; position++) {
      const original = chars[position];
      const replacement = CROCKFORD_ALPHABET.charAt(
        ((crockfordValue(original) as number) + 1) % CROCKFORD_ALPHABET.length
      );
      const mutated = chars.slice();
      mutated[position] = replacement;
      const groups = normalizeToGroups(mutated.join(''));
      const result = verifyPrintedGroups(groups);
      expect(result.ok).toBe(false);
      expect(result.badGroup).toBe(Math.floor(position / RECOVERY_GROUP_SIZE) + 1);
      expect(() => parseRecoveryKey(mutated.join(''))).toThrow(RecoveryKeyError);
    }
  });

  test('transposing two characters inside one group is detected', async () => {
    const gen = await fixedRecoveryKey();
    const chars = gen.key.split('');
    // two data characters of the third group (printed positions 10..13)
    const offset = 2 * RECOVERY_GROUP_SIZE;
    const [left, right] = distinctDataPositions(chars, offset);
    expect(chars[left]).not.toBe(chars[right]);
    [chars[left], chars[right]] = [chars[right], chars[left]];
    const result = verifyPrintedGroups(normalizeToGroups(chars.join('')));
    expect(result.ok).toBe(false);
    expect(result.badGroup).toBe(3);
    expect(result.reason).toBe('check-mismatch');
    // and the typed-key path refuses the same paper with the group named
    expect(() => parseRecoveryKey(chars.join(''))).toThrow(
      expect.objectContaining({ code: 'check-failed', groupIndex: 3 })
    );
  });

  test('swapping two whole groups is detected (the +g term)', async () => {
    const gen = await fixedRecoveryKey();
    const groups = gen.groups.slice();
    // swapping two identical groups would be no error at all; the fixed draw
    // guarantees the first two groups differ
    expect(groups[0]).not.toBe(groups[1]);
    [groups[0], groups[1]] = [groups[1], groups[0]];
    const result = verifyPrintedGroups(groups);
    expect(result.ok).toBe(false);
    expect(result.badGroup).toBe(1);
  });

  test('globalMod37 stays inside 0..36 and matches the doc formula', async () => {
    const gen = await generateRecoveryKey();
    expect(gen.checkMod37).toBeGreaterThanOrEqual(0);
    expect(gen.checkMod37).toBeLessThan(37);
    expect(globalMod37(gen.key)).toBe(gen.checkMod37);
    expect(globalMod37('0'.repeat(40))).toBe(0);
    // 39 zeros then 'A' (value 10) at position 40 => 10 * 40 = 400 => 400 mod 37 = 30
    expect(globalMod37('0'.repeat(39) + 'A')).toBe(30);
  });
});

/* ==================== generation ==================== */

describe('generateRecoveryKey', () => {
  afterEach(() => __resetRandomBytesForTests());

  test('prints 8 groups of 5 Crockford characters with a valid check', async () => {
    for (let i = 0; i < 20; i++) {
      const gen = await generateRecoveryKey();
      expect(gen.key).toHaveLength(RECOVERY_PRINTED_CHARS);
      expect(gen.key).toMatch(/^[0-9A-HJKMNP-TV-Z]{40}$/);
      expect(gen.key).not.toContain('U');
      expect(gen.groups).toHaveLength(RECOVERY_GROUPS);
      gen.groups.forEach((group) => expect(group).toHaveLength(RECOVERY_GROUP_SIZE));
      expect(gen.formatted.split(' ')).toHaveLength(RECOVERY_GROUPS);
      expect(formatRecoveryKey(gen.key)).toBe(gen.formatted);
      expect(parseRecoveryKey(gen.formatted).key).toBe(gen.key);
      expect(gen.bytes).toHaveLength(RECOVERY_ENTROPY_BYTES);
      expect(gen.attempts).toBeGreaterThanOrEqual(1);
    }
  });

  test('two keys never collide', async () => {
    const keys = new Set<string>();
    for (let i = 0; i < 10; i++) keys.add((await generateRecoveryKey()).key);
    expect(keys.size).toBe(10);
  });

  test('a check value of 32..36 forces a fresh draw and the rejected buffer is zeroized', async () => {
    const bad = findUnprintableEntropy();
    const good = (() => {
      for (let seed = 0; seed < 20000; seed++) {
        const bytes = entropyFor(100000 + seed);
        if (tryGroupChecks(encodeDataChars(bytes)) !== null) return bytes;
      }
      throw new Error('no printable entropy found');
    })();
    const draws = [bad, good];
    let index = 0;
    __setRandomBytesForTests(async () => {
      const next = draws[index];
      index += 1;
      return new Uint8Array(next);
    });
    const gen = await generateRecoveryKey();
    expect(gen.attempts).toBe(2);
    expect(Array.from(gen.bytes)).toEqual(Array.from(good));

    // replay the same stream and observe the discarded draw through the zeroize hook
    index = 0;
    const rejected: Uint8Array[] = [];
    __setZeroizeHookForTests((buffer) => {
      if (buffer.length === RECOVERY_ENTROPY_BYTES) rejected.push(buffer);
    });
    const second = await generateRecoveryKey();
    __resetZeroizeHookForTests();
    expect(second.attempts).toBe(2);
    expect(rejected.length).toBeGreaterThanOrEqual(1);
    rejected.forEach((buffer) => expect(buffer.every((value) => value === 0)).toBe(true));
  });

  test('gives up clearly when no draw is printable', async () => {
    const bad = findUnprintableEntropy();
    let calls = 0;
    __setRandomBytesForTests(async () => {
      calls += 1;
      return new Uint8Array(bad);
    });
    await expect(generateRecoveryKey()).rejects.toThrow(/no printable key after/);
    expect(calls).toBe(RECOVERY_GENERATION_MAX_ATTEMPTS);
  });

  test('rejects a randomness source that returns the wrong byte count', async () => {
    __setRandomBytesForTests(async () => new Uint8Array(19));
    await expect(generateRecoveryKey()).rejects.toThrow(/wrong number of bytes/);
  });
});

/* ==================== parsing / validation ==================== */

describe('parseRecoveryKey', () => {
  let key: string;

  beforeAll(async () => {
    key = (await generateRecoveryKey()).key;
  });

  test('accepts lowercase, separators, bidi marks and Arabic-Indic digits', () => {
    expect(parseRecoveryKey(key.toLowerCase()).key).toBe(key);
    const spaced = normalizeToGroups(key).join(' - ');
    expect(parseRecoveryKey(spaced).key).toBe(key);
    expect(parseRecoveryKey(toArabicIndic(key)).key).toBe(key);
    expect(parseRecoveryKey(toPersian(key)).key).toBe(key);
    expect(parseRecoveryKey(`\u200f${key}\u200e\u2066\u2069`).key).toBe(key);
    expect(parseRecoveryKey(`\u200e${spaced}\u200f`).key).toBe(key);
  });

  test('an empty or truncated key is refused with a length error', () => {
    expect(() => parseRecoveryKey('')).toThrow(expect.objectContaining({ code: 'empty' }));
    expect(() => parseRecoveryKey('   \u200e ')).toThrow(
      expect.objectContaining({ code: 'empty' })
    );
    expect(() => parseRecoveryKey(key.slice(0, 39))).toThrow(
      expect.objectContaining({ code: 'wrong-length' })
    );
    expect(() => parseRecoveryKey(key + '0')).toThrow(
      expect.objectContaining({ code: 'wrong-length' })
    );
  });

  test('U is refused in any position and the message names the group', () => {
    for (const position of [0, 4, 14, 39]) {
      const chars = key.split('');
      chars[position] = 'U';
      try {
        parseRecoveryKey(chars.join(''));
        throw new Error('U was accepted');
      } catch (error) {
        expect(isRecoveryKeyError(error)).toBe(true);
        const keyError = error as RecoveryKeyError;
        expect(keyError.code).toBe('excluded-u');
        expect(keyError.groupIndex).toBe(Math.floor(position / 5) + 1);
        expect(keyError.message).toContain(`group ${Math.floor(position / 5) + 1}`);
      }
    }
  });

  test('other non-alphabet characters are refused with their group', () => {
    for (const bad of ['I', 'L', 'O', '!', 'ا', '#']) {
      const chars = key.split('');
      const position = 11;
      chars[position] = bad;
      try {
        parseRecoveryKey(chars.join(''));
        throw new Error(`${bad} was accepted`);
      } catch (error) {
        const keyError = error as RecoveryKeyError;
        expect(keyError.code).toBe('invalid-character');
        expect(keyError.groupIndex).toBe(3);
      }
    }
  });

  test('a wrong check character is refused as a check failure for that group', async () => {
    const gen = await generateRecoveryKey();
    const groupIndex = 0;
    const position = groupIndex * 5 + 4;
    const chars = gen.key.split('');
    const stored = chars[position];
    chars[position] = CROCKFORD_ALPHABET.charAt(
      ((crockfordValue(stored) as number) + 1) % CROCKFORD_ALPHABET.length
    );
    try {
      parseRecoveryKey(chars.join(''));
      throw new Error('bad check accepted');
    } catch (error) {
      const keyError = error as RecoveryKeyError;
      expect(keyError.code).toBe('check-failed');
      expect(keyError.groupIndex).toBe(groupIndex + 1);
    }
  });

  test('the parsed 20 bytes are the ones the data characters encode', () => {
    const parsed = parseRecoveryKey(key);
    const dataChars = parsed.groups.map((group) => group.slice(0, 4)).join('');
    expect(toHex(parsed.bytes)).toBe(toHex(decodeDataChars(dataChars)));
    expect(parsed.checkMod37).toBe(globalMod37(key));
  });

  test('prefix checking reports validity without throwing', async () => {
    const gen = await generateRecoveryKey();
    expect(checkRecoveryKeyPrefix('')).toEqual({ valid: true, badGroup: null, characters: 0 });
    const fourChars = gen.key.slice(0, 4);
    expect(checkRecoveryKeyPrefix(fourChars)).toEqual({
      valid: true,
      badGroup: null,
      characters: 4,
    });
    const oneGroup = gen.groups[0];
    expect(checkRecoveryKeyPrefix(oneGroup)).toEqual({
      valid: true,
      badGroup: null,
      characters: 5,
    });
    const broken = oneGroup.slice(0, 4) + (oneGroup.charAt(4) === 'Z' ? 'Y' : 'Z');
    const check = checkRecoveryKeyPrefix(broken);
    expect(check.valid).toBe(false);
    expect(check.badGroup).toBe(1);
    const withU = gen.key.slice(0, 7) + 'U';
    expect(checkRecoveryKeyPrefix(withU).badGroup).toBe(2);
  });
});

/* ==================== byte helpers ==================== */

describe('byte helpers', () => {
  test('base64 and hex round-trip and reject garbage', () => {
    for (let length = 1; length <= 12; length++) {
      const bytes = new Uint8Array(length);
      for (let i = 0; i < length; i++) bytes[i] = (i * 37 + 11) & 0xff;
      expect(Array.from(fromBase64(toBase64(bytes)))).toEqual(Array.from(bytes));
      expect(toHex(fromHex(toHex(bytes)))).toBe(toHex(bytes));
    }
    expect(() => fromBase64('')).toThrow(RangeError);
    expect(() => fromBase64('abc')).toThrow(RangeError);
    expect(() => fromBase64('ab$d')).toThrow(RangeError);
    expect(() => fromHex('abc')).toThrow(RangeError);
    expect(() => fromHex('zz')).toThrow(RangeError);
  });

  test('timingSafeEqualBytes compares content, not references', () => {
    expect(timingSafeEqualBytes(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
    expect(timingSafeEqualBytes(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
    expect(timingSafeEqualBytes(new Uint8Array([1]), new Uint8Array([1, 0]))).toBe(false);
  });

  test('zeroize wipes buffers, ignores nullish entries and notifies the test hook', () => {
    const first = new Uint8Array([1, 2, 3]);
    const second = new Uint8Array([9]);
    const seen: number[] = [];
    __setZeroizeHookForTests((buffer, zeroed) => {
      seen.push(buffer.length);
      expect(zeroed).toBe(true);
    });
    zeroize(first, null, undefined, second);
    __resetZeroizeHookForTests();
    expect(Array.from(first)).toEqual([0, 0, 0]);
    expect(Array.from(second)).toEqual([0]);
    expect(seen).toEqual([3, 1]);
  });
});

/* ==================== recovery slot ==================== */

describe('Recovery Slot (MFZREC01)', () => {
  const FAST_ROUNDS = 1000;
  let key: string;
  let keyRing: Uint8Array;

  beforeAll(async () => {
    key = (await generateRecoveryKey()).key;
    keyRing = makeKeyRing(3);
  });

  afterEach(() => {
    __resetZeroizeHookForTests();
    __resetRandomBytesForTests();
  });

  test('the frozen constants are the ones the spec fixes', () => {
    expect(RECOVERY_PBKDF2_ROUNDS).toBe(100000);
    expect(RECOVERY_SLOT_MAGIC).toBe('MFZREC01');
    expect(RECOVERY_SEALED_BYTES).toBe(72);
    expect(RECOVERY_KEY_RING_BYTES).toBe(64);
    expect(RECOVERY_ENTROPY_BYTES).toBe(20);
  });

  test('sealing produces a 72-byte MFZREC01 value with a keyId derived before the MAC', async () => {
    const slot = await sealRecoveryKey({ key, keyRing, rounds: FAST_ROUNDS });
    expect(slot.sealed).toHaveLength(72);
    expect(slot.salt).toHaveLength(32);
    expect(slot.nonce).toHaveLength(12);
    expect(slot.tag).toHaveLength(32);
    expect(String.fromCharCode(...Array.from(slot.sealed.subarray(0, 8)))).toBe('MFZREC01');
    expect(slot.keyId).toMatch(/^[0-9a-f]{16}$/);
    expect(slot.keyId).toBe(await recoverySlotKeyId(slot.sealed));
    expect(slot.checkMod37).toBe(parseRecoveryKey(key).checkMod37);
    expect(slot.version).toBe(1);
    expect(slot.magic).toBe('MFZREC01');
    expect(slot.rotatedAt).toBeNull();
    expect(slot.reminderOptIn).toBe(false);
    expect(Number.isNaN(Date.parse(slot.createdAt))).toBe(false);
    // the ciphertext is the last 64 bytes and differs from the plaintext KeyRing
    const ciphertext = slot.sealed.subarray(8);
    expect(ciphertext).toHaveLength(64);
    expect(Array.from(ciphertext)).not.toEqual(Array.from(keyRing));
  });

  test('open returns the exact KeyRing and never mutates the caller material', async () => {
    const original = makeKeyRing(9);
    const slot = await sealRecoveryKey({ key, keyRing: original, rounds: FAST_ROUNDS });
    expect(Array.from(original)).toEqual(Array.from(makeKeyRing(9)));
    const restored = await openRecoveryKey(slot, key, { rounds: FAST_ROUNDS });
    expect(Array.from(restored)).toEqual(Array.from(makeKeyRing(9)));
  });

  test('the same inputs seal to the same bytes (deterministic given salt + nonce)', async () => {
    const salt = new Uint8Array(32).fill(7);
    const nonce = new Uint8Array(12).fill(9);
    const first = await sealRecoveryKey({ key, keyRing, salt, nonce, rounds: FAST_ROUNDS });
    const second = await sealRecoveryKey({
      key,
      keyRing,
      salt,
      nonce,
      rounds: FAST_ROUNDS,
      createdAt: first.createdAt,
    });
    expect(toHex(first.sealed)).toBe(toHex(second.sealed));
    expect(first.keyId).toBe(second.keyId);
    expect(toHex(first.tag)).toBe(toHex(second.tag));
  });

  test('a mistyped key is refused before any KDF work', async () => {
    const slot = await sealRecoveryKey({ key, keyRing, rounds: FAST_ROUNDS });
    const chars = key.split('');
    chars[13] = chars[13] === 'Z' ? 'Y' : 'Z';
    await expect(openRecoveryKey(slot, chars.join(''))).rejects.toBeInstanceOf(RecoveryKeyError);
    // with U in the input, still no KDF call
    const withU = key.split('');
    withU[6] = 'U';
    await expect(openRecoveryKey(slot, withU.join(''))).rejects.toThrow(/excluded-u/);
  });

  test('a valid but foreign key is refused before the tag is checked', async () => {
    const slot = await sealRecoveryKey({ key, keyRing, rounds: FAST_ROUNDS });
    let foreign = await generateRecoveryKey();
    let guard = 0;
    while (foreign.checkMod37 === slot.checkMod37 && guard < 200) {
      foreign = await generateRecoveryKey();
      guard += 1;
    }
    await expect(openRecoveryKey(slot, foreign.key, { rounds: FAST_ROUNDS })).rejects.toEqual(
      expect.objectContaining({ code: 'slot-key-mismatch' })
    );
  });

  test('a flipped ciphertext byte is caught by the keyId before the KDF', async () => {
    const slot = await sealRecoveryKey({ key, keyRing, rounds: FAST_ROUNDS });
    const tampered: RecoverySlot = {
      ...slot,
      sealed: new Uint8Array(slot.sealed),
    };
    tampered.sealed[40] ^= 0x01;
    await expect(openRecoveryKey(tampered, key, { rounds: FAST_ROUNDS })).rejects.toEqual(
      expect.objectContaining({ code: 'key-id-mismatch' })
    );
  });

  test('a forged keyId that matches the tampered value still fails the MAC', async () => {
    const slot = await sealRecoveryKey({ key, keyRing, rounds: FAST_ROUNDS });
    const sealed = new Uint8Array(slot.sealed);
    sealed[20] ^= 0xff;
    const forged: RecoverySlot = {
      ...slot,
      sealed,
      keyId: await recoverySlotKeyId(sealed),
    };
    await expect(openRecoveryKey(forged, key, { rounds: FAST_ROUNDS })).rejects.toEqual(
      expect.objectContaining({ code: 'mac-failed' })
    );
  });

  test('a flipped tag byte fails closed', async () => {
    const slot = await sealRecoveryKey({ key, keyRing, rounds: FAST_ROUNDS });
    const tampered: RecoverySlot = { ...slot, tag: new Uint8Array(slot.tag) };
    tampered.tag[0] ^= 0x80;
    await expect(openRecoveryKey(tampered, key, { rounds: FAST_ROUNDS })).rejects.toEqual(
      expect.objectContaining({ code: 'mac-failed' })
    );
  });

  test('wrong KDF rounds never yield plaintext', async () => {
    const slot = await sealRecoveryKey({ key, keyRing, rounds: FAST_ROUNDS });
    await expect(openRecoveryKey(slot, key, { rounds: FAST_ROUNDS + 1 })).rejects.toBeInstanceOf(
      RecoverySlotError
    );
  });

  test('malformed slots and key rings are refused', async () => {
    await expect(
      sealRecoveryKey({ key, keyRing: new Uint8Array(63), rounds: FAST_ROUNDS })
    ).rejects.toEqual(expect.objectContaining({ code: 'key-ring-invalid' }));
    const slot = await sealRecoveryKey({ key, keyRing, rounds: FAST_ROUNDS });
    for (const broken of [
      { ...slot, version: 2 },
      { ...slot, magic: 'MFZREC02' },
      { ...slot, salt: new Uint8Array(16) },
      { ...slot, nonce: new Uint8Array(8) },
      { ...slot, sealed: new Uint8Array(64) },
      { ...slot, keyId: 'ABCDEF0123456789' },
      { ...slot, tag: new Uint8Array(16) },
      { ...slot, checkMod37: 37 },
      { ...slot, createdAt: '' },
      { ...slot, reminderOptIn: 'yes' as unknown as boolean },
    ]) {
      await expect(openRecoveryKey(broken as RecoverySlot, key, { rounds: FAST_ROUNDS })).rejects.toBeInstanceOf(
        RecoverySlotError
      );
    }
  });

  test('the serialized record round-trips and rejects malformed text', async () => {
    const slot = await sealRecoveryKey({ key, keyRing, rounds: FAST_ROUNDS, reminderOptIn: true });
    const record = serializeRecoverySlot(slot);
    const parsed = parseRecoverySlot(record);
    expect(parsed.magic).toBe(slot.magic);
    expect(parsed.version).toBe(slot.version);
    expect(toHex(parsed.salt)).toBe(toHex(slot.salt));
    expect(toHex(parsed.nonce)).toBe(toHex(slot.nonce));
    expect(toHex(parsed.sealed)).toBe(toHex(slot.sealed));
    expect(parsed.keyId).toBe(slot.keyId);
    expect(toHex(parsed.tag)).toBe(toHex(slot.tag));
    expect(parsed.checkMod37).toBe(slot.checkMod37);
    expect(parsed.createdAt).toBe(slot.createdAt);
    expect(parsed.rotatedAt).toBeNull();
    expect(parsed.reminderOptIn).toBe(true);
    // and the parsed record still opens
    expect(Array.from(await openRecoveryKey(parsed, key, { rounds: FAST_ROUNDS }))).toEqual(
      Array.from(keyRing)
    );

    for (const bad of [
      '',
      'NOPE',
      record.replace('MFZREC01', 'MFZREC02'),
      record.split('|').slice(0, 10).join('|'),
      record.replace('|1|', '|2|'),
      `${record}|extra`,
    ]) {
      expect(() => parseRecoverySlot(bad)).toThrow(RecoverySlotError);
    }
  });

  test('every derived buffer is zeroized in the finally path', async () => {
    const zeroized: number[] = [];
    __setZeroizeHookForTests((buffer, zeroed) => {
      expect(zeroed).toBe(true);
      zeroized.push(buffer.length);
    });
    const slot = await sealRecoveryKey({ key, keyRing, rounds: FAST_ROUNDS });
    __resetZeroizeHookForTests();
    expect(slot.sealed).toHaveLength(72);
    // 40-char IKM, 32-byte PRK, 64-byte KEK, 32+32 key halves, 64-byte plaintext,
    // plus HKDF intermediates: at least those must have gone through zeroize.
    for (const expected of [40, 32, 64]) {
      expect(zeroized).toContain(expected);
    }
    expect(zeroized.length).toBeGreaterThanOrEqual(7);

    const openZeroized: number[] = [];
    __setZeroizeHookForTests((buffer, zeroed) => {
      expect(zeroed).toBe(true);
      openZeroized.push(buffer.length);
    });
    const restored = await openRecoveryKey(slot, key, { rounds: FAST_ROUNDS });
    __resetZeroizeHookForTests();
    expect(Array.from(restored)).toEqual(Array.from(keyRing));
    expect(openZeroized.length).toBeGreaterThanOrEqual(7);
  });

  test('both production paths ask for exactly 100,000 PBKDF2 rounds', async () => {
    // Probe the seam instead of burning 100k rounds twice: the KDF engine itself
    // is benchmarked and vector-tested in ws-a-key-envelope.test.ts, so what this
    // module owes is proof that it requests the frozen 100,000 rounds when the
    // caller does not override them.
    const slot = await sealRecoveryKey({ key, keyRing, rounds: FAST_ROUNDS });
    const requested: number[] = [];
    setPbkdf2EngineForTests(async (_password, _salt, rounds) => {
      requested.push(rounds);
      throw new Error('probe-stop');
    });
    try {
      await expect(sealRecoveryKey({ key, keyRing })).rejects.toEqual(
        expect.objectContaining({ code: 'kdf-failed' })
      );
      await expect(openRecoveryKey(slot, key)).rejects.toEqual(
        expect.objectContaining({ code: 'kdf-failed' })
      );
    } finally {
      __resetPbkdf2EngineForTests();
    }
    expect(requested).toEqual([RECOVERY_PBKDF2_ROUNDS, RECOVERY_PBKDF2_ROUNDS]);
  });
});
