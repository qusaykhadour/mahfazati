jest.mock('../lib/pin-crypto', () => ({ PIN_MIN_LENGTH:4, PIN_MAX_LENGTH:6, verifyPin:async (pin:string)=>pin==='258046' }));
const CURRENT_PIN = '258046';
/**
 * WS-G2 recovery-store tests — v3.9.0
 *
 * The storage phase of the frozen recovery specification (docs/09-recovery-key.md
 * §4.3 + §5) is exercised against an in-memory `expo-secure-store` (mapped by
 * jest.config.js), so every assertion below is about real behavior of the module:
 *
 *  - provisioning stores the sealed `MFZREC01` record and nothing else: the 40
 *    printed characters and the 64-byte KeyRing never reach the store in clear;
 *  - the PIN-only gate must confirm before anything is generated or written;
 *  - a recovery with Arabic-Indic digits, Persian digits, lowercase, bidi marks and
 *    irregular separators returns the exact KeyRing;
 *  - a mistyped group is refused before any KDF work and names that group (1..8);
 *  - rotation is atomic: a failed new-slot write, a failed metadata write, a store
 *    that mangles the record, and even a failing restore all leave the previous
 *    slot exactly as it was (or say `rollback-failed` instead of pretending);
 *  - revoke deletes slot + metadata, is idempotent, and fails loudly if the store
 *    does not actually delete;
 *  - every intermediate buffer is zeroized.
 *
 * A fast PBKDF2 engine is injected through the existing seam so the suite stays in
 * the millisecond range; the frozen 100,000 rounds are asserted separately by
 * probing the seam instead of burning them.
 */

jest.setTimeout(60000);

import * as secureStoreModule from '../__mocks__/expo-secure-store';
import {
  RECOVERY_KEY_RING_BYTES,
  RECOVERY_PBKDF2_ROUNDS,
  RECOVERY_SLOT_VERSION,
  RecoveryKeyError,
  RecoverySlotError,
  generateRecoveryKey,
  isRecoveryKeyError,
  isRecoverySlotError,
  loadRecoverySlotMetadata,
  parseRecoverySlot,
  provisionRecoveryKey,
  recoverKeyRingWithRecoveryKey,
  recoveryStorageKeyNames,
  revokeRecoveryKey,
  rotateRecoveryKey,
  toBase64,
  toHex,
  runPinGatedRecoveryAction, setAnnualReminderEnabled,
  type RecoveryGrant,
} from '../security/recovery';
import {
  __resetZeroizeHookForTests,
  __setZeroizeHookForTests,
} from '../security/recovery/bytes';
import {
  __resetPbkdf2EngineForTests,
  setPbkdf2EngineForTests,
} from '../core/seams/pbkdf2Engine';
import type { Pbkdf2EngineFn } from '../core/seams/pbkdf2Engine';
import { sha256Reference } from '../core/crypto-reference/sha256';

/* ==================== in-memory SecureStore (same module the app imports) ==================== */

type StoreMock = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
  __reset(): void;
};

const storeMock = secureStoreModule as unknown as StoreMock;

/** Restore callbacks, unwound after every test. */
const restores: Array<() => void> = [];

function track(restore: () => void): void {
  restores.push(restore);
}

/** Record every write, so a test can prove nothing else was stored. */
function recordWrites(): Array<{ key: string; value: string }> {
  const writes: Array<{ key: string; value: string }> = [];
  const original = storeMock.setItemAsync;
  storeMock.setItemAsync = async (key, value) => {
    writes.push({ key, value });
    return original(key, value);
  };
  track(() => {
    storeMock.setItemAsync = original;
  });
  return writes;
}

/**
 * Inject a failing or record-mangling write for the first key that matches.
 * `once` decides whether the rollback path can write afterwards.
 */
function patchWrite(
  matcher: (key: string) => boolean,
  behavior: 'fail' | 'corrupt',
  options: { once?: boolean } = {}
): { hits: string[] } {
  const hits: string[] = [];
  const original = storeMock.setItemAsync;
  let armed = true;
  storeMock.setItemAsync = async (key, value) => {
    if (armed && matcher(key)) {
      hits.push(key);
      if (options.once !== false) armed = false;
      if (behavior === 'fail') throw new Error(`injected-write-failure:${key}`);
      await original(key, value.slice(0, 20)); // a store that truncates the record
      return;
    }
    await original(key, value);
  };
  track(() => {
    storeMock.setItemAsync = original;
  });
  return { hits };
}

/** A store that reports success but never deletes anything. */
function patchDeleteNoop(): void {
  const original = storeMock.deleteItemAsync;
  storeMock.deleteItemAsync = async () => undefined;
  track(() => {
    storeMock.deleteItemAsync = original;
  });
}

/* ==================== fast KDF (test-only, through the existing seam) ==================== */

/**
 * Deterministic stand-in for PBKDF2-HMAC-SHA256: same signature, same output
 * length, a fraction of the cost. Production never sees this — the module still
 * asks for `RECOVERY_PBKDF2_ROUNDS`.
 */
const FAST_KDF: Pbkdf2EngineFn = async (passwordHex, saltHex, rounds, dkLenBytes) => {
  let out = '';
  let counter = 0;
  while (out.length < dkLenBytes * 2) {
    const digest = await sha256Reference(
      new TextEncoder().encode(`${passwordHex}|${saltHex}|${rounds}|${counter}`)
    );
    out += digest;
    counter += 1;
  }
  return out.slice(0, dkLenBytes * 2);
};

/* ==================== helpers ==================== */

const SPACE = 'space-g2';
const OTHER_SPACE = 'space-g2-b';

function makeKeyRing(fill: number): Uint8Array {
  const ring = new Uint8Array(RECOVERY_KEY_RING_BYTES);
  for (let i = 0; i < ring.length; i++) ring[i] = (fill + i * 7) & 0xff;
  return ring;
}

const issue = (spaceId:string, ring:Uint8Array) => runPinGatedRecoveryAction({
  spaceId, action:'provision', pin:CURRENT_PIN, run: grant => provisionRecoveryKey(spaceId,ring,grant),
});
const rotate = (spaceId:string, ring:Uint8Array, pin = CURRENT_PIN) => runPinGatedRecoveryAction({
  spaceId, action:'rotate', pin, run: grant => rotateRecoveryKey(spaceId,ring,grant),
});
const revoke = (spaceId:string) => runPinGatedRecoveryAction({
  spaceId, action:'revoke', pin:CURRENT_PIN, run: grant => revokeRecoveryKey(spaceId,grant),
});
const remind = (spaceId:string, enabled:boolean) => runPinGatedRecoveryAction({
  spaceId, action:'reminder', pin:CURRENT_PIN, run: grant => setAnnualReminderEnabled(spaceId,enabled,grant),
});

/** ASCII digits -> Arabic-Indic digits (U+0660..U+0669). */
function toArabicIndic(text: string): string {
  return text.replace(/[0-9]/g, (digit) => String.fromCharCode(0x0660 + Number(digit)));
}

/** ASCII digits -> Persian digits (U+06F0..U+06F9). */
function toPersian(text: string): string {
  return text.replace(/[0-9]/g, (digit) => String.fromCharCode(0x06f0 + Number(digit)));
}

/** Re-join the eight groups with the separators a human actually types. */
function withIrregularSeparators(formatted: string): string {
  const separators = [' - ', ' \u2014 ', '\u200f-\u200e', '  ', ' \u2022 ', '\n', ' _ '];
  return formatted
    .split(' ')
    .map((group, index) => (index === 0 ? group : separators[index % separators.length] + group))
    .join('');
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the promise to reject, but it resolved');
}

function codeOf(error: unknown): string | undefined {
  return (error as { code?: string } | null)?.code;
}

/* ==================== lifecycle ==================== */

beforeEach(() => {
  secureStoreModule.__reset();
  setPbkdf2EngineForTests(FAST_KDF);
});

afterEach(() => {
  while (restores.length > 0) {
    const restore = restores.pop();
    restore?.();
  }
  __resetPbkdf2EngineForTests();
  __resetZeroizeHookForTests();
  secureStoreModule.__reset();
});

/* ==================== 1) provisioning ==================== */

describe('provisionRecoveryKey — storage hygiene', () => {
  test('stores the MFZREC01 slot and metadata, and no plaintext key material', async () => {
    const keyRing = makeKeyRing(5);
    const writes = recordWrites();

    const provisioned = await issue(SPACE, keyRing);

    const names = recoveryStorageKeyNames(SPACE);
    expect(names).toEqual({
      slot: 'mahfazati.profile.space-g2.recovery.slot.v1',
      meta: 'mahfazati.profile.space-g2.recovery.meta.v1',
    });

    // exactly two records, one slot and one metadata — nothing else
    expect(writes).toHaveLength(2);
    expect(writes.map((write) => write.key)).toEqual([names.slot, names.meta]);

    const slotRaw = writes[0].value;
    const metaRaw = writes[1].value;
    expect(slotRaw.startsWith('MFZREC01|')).toBe(true);
    expect(await storeMock.getItemAsync(names.slot)).toBe(slotRaw);

    // the printed paper key never reaches the store, in any form
    expect(provisioned.key).toHaveLength(40);
    expect(provisioned.formatted).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}( [0-9A-HJKMNP-TV-Z]{5}){7}$/);
    expect(slotRaw).not.toContain(provisioned.key);
    expect(metaRaw).not.toContain(provisioned.key);
    expect(slotRaw).not.toContain(provisioned.formatted.replace(/ /g, ''));
    expect(slotRaw.toLowerCase()).not.toContain(provisioned.key.toLowerCase());
    expect(metaRaw.toLowerCase()).not.toContain(provisioned.key.toLowerCase());

    // nor the KeyRing itself, in hex or base64
    expect(slotRaw).not.toContain(toHex(keyRing));
    expect(slotRaw).not.toContain(toBase64(keyRing));
    expect(metaRaw).not.toContain(toHex(keyRing));

    // the sealed payload is the frozen 72 bytes and is not the KeyRing
    const slot = parseRecoverySlot(slotRaw);
    expect(slot.magic).toBe('MFZREC01');
    expect(slot.version).toBe(RECOVERY_SLOT_VERSION);
    expect(slot.sealed).toHaveLength(72);
    expect(toHex(slot.sealed.subarray(8))).not.toBe(toHex(keyRing));
    expect(slot.keyId).toBe(provisioned.keyId);
    expect(slot.rotatedAt).toBeNull();
    expect(slot.reminderOptIn).toBe(false);
  });

  test('metadata is descriptive, versioned and the reminder stays opt-out', async () => {
    const first = await issue(SPACE, makeKeyRing(6));
    const metadata = await loadRecoverySlotMetadata(SPACE);

    expect(metadata).toEqual({
      spaceId: SPACE,
      createdAt: first.createdAt,
      slotVersion: RECOVERY_SLOT_VERSION,
      lastVerifiedAt: first.lastVerifiedAt,
      annualReminderEnabled: false,
    });

    const names = recoveryStorageKeyNames(SPACE);
    const raw = await storeMock.getItemAsync(names.meta);
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw as string)).toEqual(metadata);

    // another space is a completely separate namespace
    expect(await loadRecoverySlotMetadata(OTHER_SPACE)).toBeNull();
  });

  test('the slot is per space: two spaces never share a record', async () => {
    const ringA = makeKeyRing(21);
    const ringB = makeKeyRing(22);
    const a = await issue(SPACE, ringA);
    const b = await issue(OTHER_SPACE, ringB);

    expect(a.key).not.toBe(b.key);
    expect(await storeMock.getItemAsync(recoveryStorageKeyNames(SPACE).slot)).not.toBe(
      await storeMock.getItemAsync(recoveryStorageKeyNames(OTHER_SPACE).slot)
    );
    expect(Array.from(await recoverKeyRingWithRecoveryKey(SPACE, a.formatted))).toEqual(
      Array.from(ringA)
    );
    expect(Array.from(await recoverKeyRingWithRecoveryKey(OTHER_SPACE, b.formatted))).toEqual(
      Array.from(ringB)
    );
  });

  test('the frozen 100,000 PBKDF2 rounds are requested on the production path', async () => {
    const requested: number[] = [];
    setPbkdf2EngineForTests(async (_password, _salt, rounds) => {
      requested.push(rounds);
      throw new Error('probe-stop');
    });

    const error = await rejection(issue(SPACE, makeKeyRing(8)));
    expect(isRecoverySlotError(error)).toBe(true);
    expect(codeOf(error)).toBe('kdf-failed');
    expect(requested.length).toBeGreaterThanOrEqual(1);
    expect(requested.every((rounds) => rounds === RECOVERY_PBKDF2_ROUNDS)).toBe(true);
    expect(await storeMock.getItemAsync(recoveryStorageKeyNames(SPACE).slot)).toBeNull();
  });
});

/* ==================== 2) the PIN gate and the guards ==================== */

describe('provisionRecoveryKey — PIN-only gate and input guards', () => {
  test('nothing is generated or written when the PIN gate says no', async () => {
    const writes = recordWrites();
    const names = recoveryStorageKeyNames(SPACE);

    for (const forged of [undefined, true, {}, () => true, async () => false]) {
      const bad = forged as RecoveryGrant;
      for (const attempt of [
        () => provisionRecoveryKey(SPACE, makeKeyRing(1), bad),
        () => rotateRecoveryKey(SPACE, makeKeyRing(1), bad),
        () => revokeRecoveryKey(SPACE, bad),
        () => setAnnualReminderEnabled(SPACE, true, bad),
      ]) await expect(attempt()).rejects.toMatchObject({code: 'pin-required'});
    }
    expect(writes).toHaveLength(0);
    expect(await storeMock.getItemAsync(names.slot)).toBeNull();
    expect(await storeMock.getItemAsync(names.meta)).toBeNull();
  });

  test('a space id that SecureStore cannot address is refused', async () => {
    for (const bad of ['', ' space', 'space/one', 'space one', '.', 'a'.repeat(129)]) {
      const error = await rejection(provisionRecoveryKey(bad, makeKeyRing(1), {} as RecoveryGrant));
      expect(codeOf(error)).toBe('invalid-space-id');
    }
    expect(() => recoveryStorageKeyNames('bad/id')).toThrow(/invalid-space-id/);
  });

  test('a KeyRing that is not 64 bytes is refused before any write', async () => {
    for (const keyRing of [new Uint8Array(63), new Uint8Array(65), new Uint8Array(0)]) {
      const error = await rejection(issue(SPACE, keyRing));
      expect(codeOf(error)).toBe('key-ring-invalid');
    }
    expect(await storeMock.getItemAsync(recoveryStorageKeyNames(SPACE).slot)).toBeNull();
  });
});

/* ==================== 3) recovery ==================== */

describe('recoverKeyRingWithRecoveryKey', () => {
  test('returns the exact KeyRing from Arabic-Indic input with irregular separators', async () => {
    const keyRing = makeKeyRing(7);
    const provisioned = await issue(SPACE, keyRing);

    const arabic = `\u200f ${toArabicIndic(withIrregularSeparators(provisioned.formatted))} \u200e`;
    expect(Array.from(await recoverKeyRingWithRecoveryKey(SPACE, arabic))).toEqual(
      Array.from(keyRing)
    );

    // Persian digits, lowercase letters, tabs and a stray BOM are equally fine
    const persian = `\ufeff${toPersian(provisioned.formatted.toLowerCase()).replace(/ /g, '\t')}`;
    expect(Array.from(await recoverKeyRingWithRecoveryKey(SPACE, persian))).toEqual(
      Array.from(keyRing)
    );

    // the returned buffer is a copy, not a view into the slot
    const restored = await recoverKeyRingWithRecoveryKey(SPACE, provisioned.formatted);
    restored.fill(0);
    expect(Array.from(await recoverKeyRingWithRecoveryKey(SPACE, provisioned.formatted))).toEqual(
      Array.from(keyRing)
    );
  });

  test('a mistyped group is refused with that exact group number (1..8)', async () => {
    const provisioned = await issue(SPACE, makeKeyRing(4));
    const chars = provisioned.key.split('');

    for (let group = 1; group <= 8; group++) {
      const mutated = chars.slice();
      const position = (group - 1) * 5 + 1; // a data character of that group
      mutated[position] = mutated[position] === 'Z' ? 'Y' : 'Z';

      const error = await rejection(recoverKeyRingWithRecoveryKey(SPACE, mutated.join('')));
      expect(isRecoveryKeyError(error)).toBe(true);
      const keyError = error as RecoveryKeyError;
      expect(keyError.code).toBe('check-failed');
      expect(keyError.groupIndex).toBe(group);
    }

    // a letter outside the alphabet names its group too, and `U` is always refused
    const withU = chars.slice();
    withU[7] = 'U'; // group 2
    const uError = await rejection(recoverKeyRingWithRecoveryKey(SPACE, withU.join('')));
    expect(isRecoveryKeyError(uError)).toBe(true);
    expect((uError as RecoveryKeyError).code).toBe('excluded-u');
    expect((uError as RecoveryKeyError).groupIndex).toBe(2);

    const truncated = await rejection(
      recoverKeyRingWithRecoveryKey(SPACE, provisioned.key.slice(0, 39))
    );
    expect((truncated as RecoveryKeyError).code).toBe('wrong-length');
  });

  test('a well-formed key that belongs to another slot is refused', async () => {
    const keyRing = makeKeyRing(9);
    await issue(SPACE, keyRing);
    const foreign = await generateRecoveryKey();

    const error = await rejection(recoverKeyRingWithRecoveryKey(SPACE, foreign.formatted));
    expect(isRecoverySlotError(error)).toBe(true);
    expect(['slot-key-mismatch', 'key-id-mismatch', 'mac-failed']).toContain(codeOf(error));
  });

  test('a space without a slot says so instead of failing on a bad key', async () => {
    const error = await rejection(recoverKeyRingWithRecoveryKey(SPACE, 'A'.repeat(40)));
    expect(codeOf(error)).toBe('slot-missing');
  });

  test('a successful recovery stamps lastVerifiedAt without touching the slot', async () => {
    const provisioned = await issue(SPACE, makeKeyRing(10));
    const names = recoveryStorageKeyNames(SPACE);
    const slotBefore = await storeMock.getItemAsync(names.slot);

    const before = await loadRecoverySlotMetadata(SPACE);
    expect(before?.lastVerifiedAt).toBe(provisioned.lastVerifiedAt);

    // a visible gap so the new stamp cannot equal the old one
    await new Promise((resolve) => setTimeout(resolve, 5));
    await recoverKeyRingWithRecoveryKey(SPACE, provisioned.formatted);

    const after = await loadRecoverySlotMetadata(SPACE);
    expect(after?.lastVerifiedAt).not.toBe(before?.lastVerifiedAt);
    expect(Date.parse(after?.lastVerifiedAt as string)).toBeGreaterThan(
      Date.parse(provisioned.lastVerifiedAt)
    );
    expect(after?.createdAt).toBe(provisioned.createdAt);
    expect(await storeMock.getItemAsync(names.slot)).toBe(slotBefore);
  });

  test('a malformed stored slot is reported as a slot error, not as a bad key', async () => {
    await issue(SPACE, makeKeyRing(12));
    const names = recoveryStorageKeyNames(SPACE);
    const original = storeMock.getItemAsync;
    storeMock.getItemAsync = async (key) =>
      key === names.slot ? 'MFZREC01|1|broken' : original(key);
    track(() => {
      storeMock.getItemAsync = original;
    });

    const error = await rejection(recoverKeyRingWithRecoveryKey(SPACE, 'A'.repeat(40)));
    expect(isRecoverySlotError(error)).toBe(true);
    expect(codeOf(error)).toBe('slot-malformed');
  });
});

/* ==================== 4) rotation and rollback ==================== */

describe('rotateRecoveryKey — atomic replace', () => {
  test('replaces the slot, keeps the same KeyRing, and retires the old paper', async () => {
    const keyRing = makeKeyRing(11);
    const first = await issue(SPACE, keyRing);
    const names = recoveryStorageKeyNames(SPACE);
    const beforeRaw = await storeMock.getItemAsync(names.slot);

    const rotated = await rotate(SPACE, keyRing);
    const afterRaw = await storeMock.getItemAsync(names.slot);

    expect(afterRaw).not.toBe(beforeRaw);
    expect(rotated.key).not.toBe(first.key);
    expect(rotated.slotVersion).toBe(RECOVERY_SLOT_VERSION);
    const metadata = await loadRecoverySlotMetadata(SPACE);
    expect(metadata?.lastVerifiedAt).toBe(rotated.lastVerifiedAt);
    expect(parseRecoverySlot(afterRaw as string).rotatedAt).not.toBeNull();

    expect(Array.from(await recoverKeyRingWithRecoveryKey(SPACE, rotated.formatted))).toEqual(
      Array.from(keyRing)
    );
    const retired = await rejection(recoverKeyRingWithRecoveryKey(SPACE, first.formatted));
    expect(isRecoverySlotError(retired)).toBe(true);
  });

  test('a failed new-slot write leaves the previous slot byte-identical', async () => {
    const keyRing = makeKeyRing(13);
    const first = await issue(SPACE, keyRing);
    const names = recoveryStorageKeyNames(SPACE);
    const beforeSlot = await storeMock.getItemAsync(names.slot);
    const beforeMeta = await storeMock.getItemAsync(names.meta);

    const injected = patchWrite((key) => key === names.slot, 'fail');
    const error = await rejection(rotate(SPACE, keyRing));

    expect(codeOf(error)).toBe('write-failed');
    expect(injected.hits).toEqual([names.slot]);
    expect(await storeMock.getItemAsync(names.slot)).toBe(beforeSlot);
    expect(await storeMock.getItemAsync(names.meta)).toBe(beforeMeta);
    expect(Array.from(await recoverKeyRingWithRecoveryKey(SPACE, first.formatted))).toEqual(
      Array.from(keyRing)
    );
  });

  test('a metadata failure after the slot write rolls the slot back', async () => {
    const keyRing = makeKeyRing(14);
    const first = await issue(SPACE, keyRing);
    const names = recoveryStorageKeyNames(SPACE);
    const beforeSlot = await storeMock.getItemAsync(names.slot);
    const beforeMeta = await storeMock.getItemAsync(names.meta);

    const injected = patchWrite((key) => key === names.meta, 'fail');
    const error = await rejection(rotate(SPACE, keyRing));

    expect(codeOf(error)).toBe('write-failed');
    expect(injected.hits).toEqual([names.meta]);
    // the new slot really was written, then rolled back to the old bytes
    expect(await storeMock.getItemAsync(names.slot)).toBe(beforeSlot);
    expect(await storeMock.getItemAsync(names.meta)).toBe(beforeMeta);
    expect(Array.from(await recoverKeyRingWithRecoveryKey(SPACE, first.formatted))).toEqual(
      Array.from(keyRing)
    );
  });

  test('a store that mangles the record is refused and rolled back', async () => {
    const keyRing = makeKeyRing(15);
    const first = await issue(SPACE, keyRing);
    const names = recoveryStorageKeyNames(SPACE);
    const beforeSlot = await storeMock.getItemAsync(names.slot);

    patchWrite((key) => key === names.slot, 'corrupt');
    const error = await rejection(rotate(SPACE, keyRing));

    expect(codeOf(error)).toBe('write-failed');
    expect(await storeMock.getItemAsync(names.slot)).toBe(beforeSlot);
    expect(Array.from(await recoverKeyRingWithRecoveryKey(SPACE, first.formatted))).toEqual(
      Array.from(keyRing)
    );
  });

  test('reports rollback-failed when even the restore cannot be written', async () => {
    const keyRing = makeKeyRing(16);
    const first = await issue(SPACE, keyRing);
    const names = recoveryStorageKeyNames(SPACE);
    const beforeSlot = await storeMock.getItemAsync(names.slot);

    // every write to the slot key fails: the new slot and the restore alike
    patchWrite((key) => key === names.slot, 'fail', { once: false });
    const error = await rejection(rotate(SPACE, keyRing));

    expect(codeOf(error)).toBe('rollback-failed');
    // the honest error: nothing was replaced, so the old slot is still there
    expect(await storeMock.getItemAsync(names.slot)).toBe(beforeSlot);
  });

  test('rotating a space that has no slot is refused', async () => {
    const error = await rejection(rotate(SPACE, makeKeyRing(17)));
    expect(codeOf(error)).toBe('slot-missing');
    expect(await storeMock.getItemAsync(recoveryStorageKeyNames(SPACE).slot)).toBeNull();
  });
});

/* ==================== 5) revoke ==================== */

describe('revokeRecoveryKey', () => {
  test('deletes the slot and the metadata, and the paper stops working', async () => {
    const provisioned = await issue(SPACE, makeKeyRing(18));
    const names = recoveryStorageKeyNames(SPACE);

    await revoke(SPACE);

    expect(await storeMock.getItemAsync(names.slot)).toBeNull();
    expect(await storeMock.getItemAsync(names.meta)).toBeNull();
    expect(await loadRecoverySlotMetadata(SPACE)).toBeNull();

    const error = await rejection(recoverKeyRingWithRecoveryKey(SPACE, provisioned.formatted));
    expect(codeOf(error)).toBe('slot-missing');

    // idempotent: revoking twice is a no-op
    await expect(revoke(SPACE)).resolves.toBeUndefined();
  });

  test('fails loudly when the store does not actually delete', async () => {
    await issue(SPACE, makeKeyRing(19));
    patchDeleteNoop();

    const error = await rejection(revoke(SPACE));
    expect(codeOf(error)).toBe('revoke-failed');
  });

  test('revoking one space never touches another', async () => {
    await issue(SPACE, makeKeyRing(20));
    const other = await issue(OTHER_SPACE, makeKeyRing(23));

    await revoke(SPACE);

    expect(await storeMock.getItemAsync(recoveryStorageKeyNames(SPACE).slot)).toBeNull();
    expect(await loadRecoverySlotMetadata(OTHER_SPACE)).not.toBeNull();
    expect(Array.from(await recoverKeyRingWithRecoveryKey(OTHER_SPACE, other.formatted))).toEqual(
      Array.from(makeKeyRing(23))
    );
  });
});

/* ==================== 6) zeroization ==================== */

describe('intermediate buffers', () => {
  test('provisioning and rotation zeroize every temporary buffer', async () => {
    const seen: number[] = [];
    __setZeroizeHookForTests((buffer, zeroed) => {
      expect(zeroed).toBe(true);
      seen.push(buffer.length);
    });

    const keyRing = makeKeyRing(24);
    const provisioned = await issue(SPACE, keyRing);
    __resetZeroizeHookForTests();

    // 20-byte entropy, 32-byte salt-derived material, 64-byte KEK / ring halves
    expect(seen).toContain(20);
    expect(seen).toContain(32);
    expect(seen).toContain(64);
    expect(seen.filter((length) => length === RECOVERY_KEY_RING_BYTES).length).toBeGreaterThan(0);

    const rotateSeen: number[] = [];
    __setZeroizeHookForTests((buffer, zeroed) => {
      expect(zeroed).toBe(true);
      rotateSeen.push(buffer.length);
    });
    await rotate(SPACE, keyRing);
    __resetZeroizeHookForTests();

    expect(rotateSeen).toContain(20);
    expect(rotateSeen).toContain(64);
    // the returned display value is the only unzeroized material by design
    expect(provisioned.key).toHaveLength(40);
  });
});
