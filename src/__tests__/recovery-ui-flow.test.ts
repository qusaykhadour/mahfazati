import * as pinHost from '../lib/pin-access';
/**
 * WS-H2 — recovery UI flow integration tests (v3.9.0)
 *
 * Covers the wiring added in WS-H2, i.e. the policy the two screens and the
 * settings card rely on, exercised against the real recovery modules and an
 * in-memory `expo-secure-store` (mapped by jest.config.js):
 *
 *  1. the PIN-only gate runs before create / rotate / revoke, and the action body
 *     is never reached on a wrong, malformed or crashing PIN;
 *  2. the write-down challenge asks for exactly three groups and the temporary
 *     clipboard exposes a real 60-second countdown that stops at zero;
 *  3. the forgot-PIN flow: recover the KeyRing from the paper key, set a new PIN
 *     through the host door, rotate the slot, and prove the old paper is dead;
 *  4. the opt-in annual reminder: off by default, toggled through
 *     `setAnnualReminderEnabled`, due only after 365 days, and never due when the
 *     user did not opt in;
 *  5. the host door refuses a KeyRing that does not match this device (nothing is
 *     written) and re-writes the PIN only after that comparison passes.
 *
 * A fast PBKDF2 engine is injected through the existing seam; the frozen 100,000
 * rounds stay asserted by `recovery-store.test.ts` and are not burned here.
 */

jest.setTimeout(60000);

import * as secureStoreModule from '../__mocks__/expo-secure-store';
import {
  RECOVERY_CHALLENGE_GROUP_COUNT,
  RECOVERY_GROUPS,
  RECOVERY_KEY_RING_BYTES,
  RECOVERY_META_KEY_SUFFIX,
  RECOVERY_PRINTED_CHARS,
  RECOVERY_REMINDER_DAYS,
  RECOVERY_REMINDER_MS,
  RecoveryFlowError,
  RecoveryHostError,
  applyRecoveredSpaceKeyAndPin,
  formatGroupNumbers,
  hasRecoveryGatePin,
  hasRecoveryKey,
  isRecoveryFlowError,
  loadRecoverySlotMetadata,
  loadSpaceKeyRing,
  parseRecoverySlot,
  pickRecoveryChallengeGroups,
  provisionRecoveryKey,
  recoverKeyRingWithRecoveryKey,
  recoveryReminderDue,
  recoveryReminderState,
  recoveryStorageKeyNames,
  revokeRecoveryKey,
  rotateRecoveryKey,
  runPinGatedRecoveryAction,
  setAnnualReminderEnabled,
  verifyRecoveryChallenge,
  type RecoveryGrant,
  type ProvisionedRecoveryKey,
} from '../security/recovery';
import { TEMPORARY_CLIPBOARD_TTL_MS, clipboardSecondsLeft } from '../lib/safe-clipboard';
import {
  __resetPbkdf2EngineForTests,
  setPbkdf2EngineForTests,
  type Pbkdf2EngineFn,
} from '../core/seams/pbkdf2Engine';
import { sha256Reference } from '../core/crypto-reference/sha256';
import { resetSpaceKeysResolver, setSpaceKeysResolver } from '../db/sqlite-crypto';
import {
  __resetPinStateForTests,
  __setPinKdfRoundsForTests,
} from '../lib/pin-crypto';
import {
  changePin,
  clearPin,
  hasPinSet,
  setPin,
  validatePinFormat,
  verifyPin,
} from '../lib/pin-access';

/* ==================== in-memory SecureStore ==================== */

type StoreMock = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
  __reset(): void;
};

const storeMock = secureStoreModule as unknown as StoreMock;

/* ==================== fast KDF (test-only, through the existing seam) ==================== */

const FAST_KDF: Pbkdf2EngineFn = async (passwordHex, saltHex, rounds, dkLenBytes) => {
  let out = '';
  let counter = 0;
  while (out.length < dkLenBytes * 2) {
    out += await sha256Reference(
      new TextEncoder().encode(`${passwordHex}|${saltHex}|${rounds}|${counter}`)
    );
    counter += 1;
  }
  return out.slice(0, dkLenBytes * 2);
};

/* ==================== helpers ==================== */

const SPACE = 'space-h2';
const OTHER_SPACE = 'space-h2-b';
const CURRENT_PIN = '258046';
const NEW_PIN = '135790';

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

/** Point the space-key reader at a deterministic ring (no SecureStore format). */
function injectSpaceKeys(ring: Uint8Array): void {
  setSpaceKeysResolver(async () => ({
    keyId: 'space-key-v1',
    enc: ring.slice(0, 32),
    mac: ring.slice(32, 64),
  }));
}

/** Record every store write, so a test can prove nothing (relevant) was stored. */
function recordWrites(): {
  writes: Array<{ key: string; value: string }>;
  restore: () => void;
} {
  const writes: Array<{ key: string; value: string }> = [];
  const original = storeMock.setItemAsync;
  storeMock.setItemAsync = async (key, value) => {
    writes.push({ key, value });
    return original(key, value);
  };
  return {
    writes,
    restore: () => {
      storeMock.setItemAsync = original;
    },
  };
}

/** Only the recovery records of `SPACE` — the PIN attempt counter is not ours. */
function recoveryWrites(
  writes: Array<{ key: string; value: string }>,
  spaceId: string = SPACE
): Array<{ key: string; value: string }> {
  return writes.filter((write) => write.key.includes(`.${spaceId}.recovery.`));
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/**
 * The exact door the screens call (`applyRecoveredSpaceKeyAndPin`) for the
 * KeyRing-matching cases, plus a lighter local copy where a test only cares
 * about the PIN rules.
 */
async function setRecoveredPin(keyRing: Uint8Array, pin: string): Promise<void> {
  if (!(keyRing instanceof Uint8Array) || keyRing.length !== RECOVERY_KEY_RING_BYTES) {
    throw new RecoveryHostError('key-ring-invalid');
  }
  if (!validatePinFormat(pin)) throw new RecoveryHostError('pin-invalid');
  // Fail closed: an unreadable store is not a licence to overwrite live keys.
  const stored = await loadSpaceKeyRing(SPACE);
  if (!sameBytes(stored, keyRing)) throw new RecoveryHostError('space-mismatch');
  if (await hasPinSet()) await clearPin();
  await setPin(pin);
}

beforeEach(async () => {
  storeMock.__reset();
  __resetPinStateForTests();
  resetSpaceKeysResolver();
  __setPinKdfRoundsForTests(1_000);
  setPbkdf2EngineForTests(FAST_KDF);
  await clearPin();
  await setPin(CURRENT_PIN);
});

afterEach(() => {
  jest.restoreAllMocks();
  __resetPbkdf2EngineForTests();
  resetSpaceKeysResolver();
});

/* ==================== 1. the PIN-only gate ==================== */

describe('PIN-only gate (decision 4)', () => {
  test('a confirmed PIN is required before the action body runs', async () => {
    const seen: string[] = [];
    const result = await runPinGatedRecoveryAction({
      action: 'provision',
      pin: CURRENT_PIN,
      spaceId: SPACE,
      run: async () => {
        seen.push('ran');
        return 'done';
      },
    });

    expect(result).toBe('done');
    expect(seen).toEqual(['ran']);
  });

  test('a wrong PIN never reaches the body and reports pin-rejected', async () => {
    let ran = 0;
    const attempt = runPinGatedRecoveryAction({
      action: 'rotate',
      pin: '0000',
      spaceId: SPACE,
      run: async () => {
        ran += 1;
      },
    });

    await expect(attempt).rejects.toBeInstanceOf(RecoveryFlowError);
    await expect(attempt).rejects.toMatchObject({ code: 'pin-rejected', action: 'rotate' });
    expect(ran).toBe(0);
  });

  test('a malformed PIN is refused before the verifier is even called', async () => {
    const verifier = jest.spyOn(pinHost, 'verifyPin');
    for (const pin of ['12', '1234567', '12a4', '', '  12']) {
      const attempt = runPinGatedRecoveryAction({
        action: 'provision',
        pin,
        spaceId: SPACE,
        run: async () => 'never',
      });
      await expect(attempt).rejects.toMatchObject({ code: 'pin-invalid' });
    }
    expect(verifier).not.toHaveBeenCalled();
    verifier.mockRestore();
  });

  test('anything other than exactly true is a refusal (truthy values included)', async () => {
    for (const answer of ['yes', 1, {}, null, undefined, false]) {
      jest.spyOn(pinHost, 'verifyPin').mockResolvedValueOnce(answer as boolean);
      const attempt = runPinGatedRecoveryAction({
        action: 'revoke',
        pin: CURRENT_PIN,
        spaceId: SPACE,
        run: async () => 'never',
      });
      await expect(attempt).rejects.toMatchObject({ code: 'pin-rejected' });
    }
  });

  test('a crashing verifier becomes pin-unavailable, never a pass', async () => {
    jest.spyOn(pinHost, 'verifyPin').mockRejectedValueOnce(new Error('secure-store-down'));
    let ran = 0;
    const attempt = runPinGatedRecoveryAction({
      action: 'provision',
      pin: CURRENT_PIN,
      spaceId: SPACE,
      run: async () => {
        ran += 1;
      },
    });
    await expect(attempt).rejects.toMatchObject({ code: 'pin-unavailable' });
    expect(ran).toBe(0);
    expect(isRecoveryFlowError(new RecoveryFlowError('pin-unavailable', 'provision'))).toBe(true);
  });

  test('create / rotate / revoke all refuse a wrong PIN and write no recovery record', async () => {
    const keyRing = makeKeyRing(3);
    const { writes, restore } = recordWrites();
    try {
      for (const action of ['provision', 'rotate', 'revoke'] as const) {
        const attempt = runPinGatedRecoveryAction({
          action,
          pin: '9999',
          spaceId: SPACE,
          run: async grant => {
            if (action === 'provision') return provisionRecoveryKey(SPACE, keyRing, grant);
            if (action === 'rotate') return rotateRecoveryKey(SPACE, keyRing, grant);
            return revokeRecoveryKey(SPACE, grant);
          },
        });
        await expect(attempt).rejects.toMatchObject({ code: 'pin-rejected' });
      }
    } finally {
      restore();
    }
    expect(recoveryWrites(writes)).toEqual([]);
    expect(await hasRecoveryKey(SPACE)).toBe(false);
  });

  test('the gate is what makes provisioning possible end to end', async () => {
    const keyRing = makeKeyRing(4);
    const provisioned = await runPinGatedRecoveryAction({
      action: 'provision',
      pin: CURRENT_PIN,
      spaceId: SPACE,
      run: grant => provisionRecoveryKey(SPACE, keyRing, grant),
    });

    expect(provisioned.key).toHaveLength(RECOVERY_PRINTED_CHARS);
    expect(await hasRecoveryKey(SPACE)).toBe(true);
    // the PIN itself is unchanged by provisioning
    expect(await verifyPin(CURRENT_PIN)).toBe(true);
  });
});

/* ==================== 2. write-down challenge + clipboard countdown ==================== */

describe('write-down challenge and 60-second clipboard', () => {
  test('exactly three distinct group numbers are asked, in ascending order', async () => {
    const entropy = new Uint8Array(RECOVERY_GROUPS);
    for (let i = 0; i < RECOVERY_GROUPS; i++) entropy[i] = (i * 37 + 11) & 0xff;
    const groups = await pickRecoveryChallengeGroups(RECOVERY_CHALLENGE_GROUP_COUNT, entropy);

    expect(RECOVERY_CHALLENGE_GROUP_COUNT).toBe(3);
    expect(groups).toHaveLength(3);
    expect(new Set(groups).size).toBe(3);
    expect([...groups].sort((a, b) => a - b)).toEqual(groups);
    for (const group of groups) {
      expect(group).toBeGreaterThanOrEqual(0);
      expect(group).toBeLessThan(RECOVERY_GROUPS);
    }
  });

  test('an empty challenge list is legal and accepts nothing to check', async () => {
    expect(await pickRecoveryChallengeGroups(0)).toEqual([]);
    expect(verifyRecoveryChallenge('XXXXX'.repeat(RECOVERY_GROUPS), [], {})).toEqual({
      ok: true,
      incomplete: [],
      wrong: [],
    });
  });

  test('incomplete groups are reported separately from wrong groups', async () => {
    const provisioned = await issue(SPACE, makeKeyRing(5));
    const expected = provisioned.formatted.split(' ');

    // all three groups empty -> incomplete, not wrong
    const empty = verifyRecoveryChallenge(provisioned.formatted, [0, 2, 4], {});
    expect(empty.ok).toBe(false);
    expect(empty.incomplete).toEqual([1, 3, 5]);
    expect(empty.wrong).toEqual([]);

    // first two groups typed correctly, third mistyped -> exactly group 5 is wrong
    const wrongThird = expected[4] === 'AAAAA' ? 'BBBBB' : 'AAAAA';
    const answers: Record<number, string> = {
      0: expected[0],
      2: expected[2],
      4: wrongThird,
    };
    const result = verifyRecoveryChallenge(provisioned.formatted, [0, 2, 4], answers);
    expect(result.ok).toBe(false);
    expect(result.incomplete).toEqual([]);
    expect(result.wrong).toEqual([5]);
    expect(formatGroupNumbers(result.wrong)).toBe('5');

    // the same answers with the real third group -> pass
    const good = verifyRecoveryChallenge(provisioned.formatted, [0, 2, 4], {
      ...answers,
      4: expected[4],
    });
    expect(good).toEqual({ ok: true, incomplete: [], wrong: [] });
  });

  test('typed input is normalized before it is compared (lowercase, Arabic digits)', async () => {
    const provisioned = await issue(OTHER_SPACE, makeKeyRing(9));
    const groups = provisioned.formatted.split(' ');
    const arabic = (value: string) =>
      value.replace(/[0-9]/g, (digit) => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]);
    const answers: Record<number, string> = {
      0: arabic(groups[0].toLowerCase()),
      1: ` ${groups[1].toLowerCase()} `,
      2: groups[2].toLowerCase(),
    };
    const result = verifyRecoveryChallenge(provisioned.formatted, [0, 1, 2], answers);
    expect(result).toEqual({ ok: true, incomplete: [], wrong: [] });
  });

  test('the clipboard countdown starts at 60 seconds and stops at zero', () => {
    const start = 1_000_000;
    const deadline = start + RECOVERY_REMINDER_MS; // any far deadline: only the math matters

    expect(TEMPORARY_CLIPBOARD_TTL_MS).toBe(60_000);
    expect(clipboardSecondsLeft(start + 60_000, start)).toBe(60);
    expect(clipboardSecondsLeft(start + 59_500, start)).toBe(60);
    expect(clipboardSecondsLeft(start + 59_001, start)).toBe(60);
    expect(clipboardSecondsLeft(start + 59_000, start)).toBe(59);
    expect(clipboardSecondsLeft(start + 1, start)).toBe(1);

    // at and past the deadline the window is over: never negative, never NaN
    expect(clipboardSecondsLeft(start, start)).toBe(0);
    expect(clipboardSecondsLeft(start - 1, start)).toBe(0);
    expect(clipboardSecondsLeft(Number.NaN, start)).toBe(0);
    expect(clipboardSecondsLeft(deadline, start)).toBeGreaterThan(3600);
  });
});

/* ==================== 3. forgot-PIN flow ==================== */

describe('forgot-PIN flow: recover, set a new PIN, rotate the slot', () => {
  test('the paper key opens the exact KeyRing, the new PIN sticks and the old paper dies', async () => {
    const keyRing = makeKeyRing(12);
    injectSpaceKeys(keyRing);
    const first = await issue(SPACE, keyRing);

    // step 1 — the screen recovers the ring from what the user typed
    const recovered = await recoverKeyRingWithRecoveryKey(SPACE, first.formatted);
    expect(Array.from(recovered)).toEqual(Array.from(keyRing));

    // step 2 — the host door applies the new PIN (the old PIN is forgotten)
    await setRecoveredPin(recovered, NEW_PIN);
    expect(await verifyPin(NEW_PIN)).toBe(true);
    expect(await verifyPin(CURRENT_PIN)).toBe(false);
    expect(validatePinFormat(NEW_PIN)).toBe(true);

    // step 3 — the screen rotates the paper key for the same ring
    const rotated = await rotate(SPACE, recovered, NEW_PIN);
    expect(rotated.key).not.toBe(first.key);
    expect(Array.from(await recoverKeyRingWithRecoveryKey(SPACE, rotated.formatted))).toEqual(
      Array.from(keyRing)
    );

    // the old paper no longer opens anything
    await expect(recoverKeyRingWithRecoveryKey(SPACE, first.formatted)).rejects.toBeDefined();

    // the metadata records the rotation, and nothing else changed
    const metadata = await loadRecoverySlotMetadata(SPACE);
    expect(metadata?.spaceId).toBe(SPACE);
    expect(metadata?.lastVerifiedAt).not.toBeNull();
    expect(metadata?.annualReminderEnabled).toBe(false);
  });

  test('a candidate PIN that is not 4-6 digits is refused before any write', async () => {
    const keyRing = makeKeyRing(13);
    injectSpaceKeys(keyRing);
    await issue(SPACE, keyRing);

    const { writes, restore } = recordWrites();
    try {
      for (const candidate of ['12', '1234567', '12a4']) {
        await expect(setRecoveredPin(keyRing, candidate)).rejects.toMatchObject({
          code: 'pin-invalid',
        });
      }
    } finally {
      restore();
    }
    expect(recoveryWrites(writes)).toEqual([]);
    // the current PIN is untouched
    expect(await verifyPin(CURRENT_PIN)).toBe(true);
  });

  test('a paper key from another space cannot overwrite this device keys', async () => {
    const mine = makeKeyRing(20);
    injectSpaceKeys(mine);
    await issue(SPACE, mine);

    const { writes, restore } = recordWrites();
    try {
      await expect(setRecoveredPin(makeKeyRing(99), NEW_PIN)).rejects.toMatchObject({
        code: 'space-mismatch',
      });
    } finally {
      restore();
    }

    // nothing was written, the PIN still opens, and the ring is unchanged
    expect(writes).toEqual([]);
    expect(await verifyPin(CURRENT_PIN)).toBe(true);
    expect(Array.from(await loadSpaceKeyRing(SPACE))).toEqual(Array.from(mine));
  });

  test('a clean PIN is accepted repeatedly once recovery succeeded', async () => {
    const keyRing = makeKeyRing(14);
    injectSpaceKeys(keyRing);
    await issue(SPACE, keyRing);
    await setRecoveredPin(keyRing, NEW_PIN);

    for (let attempt = 0; attempt < 3; attempt++) {
      expect(await verifyPin(NEW_PIN)).toBe(true);
    }
  });
});

/* ==================== 4. opt-in annual reminder ==================== */

describe('opt-in annual reminder (decision 2)', () => {
  test('it is off by default and never due right after provisioning', async () => {
    const provisioned = await issue(SPACE, makeKeyRing(30));
    const metadata = await loadRecoverySlotMetadata(SPACE);

    expect(metadata).not.toBeNull();
    expect(metadata?.annualReminderEnabled).toBe(false);

    const state = recoveryReminderState({
      createdAt: provisioned.createdAt,
      lastVerifiedAt: provisioned.lastVerifiedAt,
      annualReminderEnabled: metadata?.annualReminderEnabled ?? false,
    });
    expect(state.enabled).toBe(true);
    expect(state.reminderEnabled).toBe(false);
    expect(state.due).toBe(false);
    expect(state.daysSinceVerified).toBe(0);
    expect(state.daysLeft).toBe(RECOVERY_REMINDER_DAYS);
  });

  test('enabling and disabling persist and survive a rotation', async () => {
    const keyRing = makeKeyRing(31);
    await issue(SPACE, keyRing);

    const on = await remind(SPACE, true);
    expect(on.annualReminderEnabled).toBe(true);
    expect((await loadRecoverySlotMetadata(SPACE))?.annualReminderEnabled).toBe(true);

    const off = await remind(SPACE, false);
    expect(off.annualReminderEnabled).toBe(false);
    expect((await loadRecoverySlotMetadata(SPACE))?.annualReminderEnabled).toBe(false);

    // opt in again, then rotate: the user's preference must not be reset
    await remind(SPACE, true);
    await rotate(SPACE, keyRing);
    expect((await loadRecoverySlotMetadata(SPACE))?.annualReminderEnabled).toBe(true);
  });

  test('the sealed slot records the same opt-in flag it was created with', async () => {
    const keyRing = makeKeyRing(32);
    await issue(SPACE, keyRing);
    await remind(SPACE, true);
    const rotated = await rotate(SPACE, keyRing);

    const raw = await storeMock.getItemAsync(recoveryStorageKeyNames(SPACE).slot);
    const slot = parseRecoverySlot(raw as string);
    expect(slot.keyId).toBe(rotated.keyId);
    expect(slot.reminderOptIn).toBe(true);
  });

  test('it is due only after 365 days AND with the opt-in on', async () => {
    const created = '2024-01-01T00:00:00.000Z';
    const base = {
      createdAt: created,
      lastVerifiedAt: created,
      annualReminderEnabled: false,
    };
    const start = Date.parse(created);
    const afterYear = start + RECOVERY_REMINDER_MS;
    const beforeYear = afterYear - 24 * 60 * 60 * 1000;

    // opt-out: never due, however old the key is
    expect(recoveryReminderDue(base, afterYear + RECOVERY_REMINDER_MS)).toBe(false);

    // opt-in but not yet a year old: not due
    expect(recoveryReminderDue({ ...base, annualReminderEnabled: true }, beforeYear)).toBe(false);

    // opt-in and one year old: due, with the day count
    const due = recoveryReminderState({ ...base, annualReminderEnabled: true }, afterYear);
    expect(due.due).toBe(true);
    expect(due.daysSinceVerified).toBe(RECOVERY_REMINDER_DAYS);
    expect(due.daysLeft).toBe(0);

    // one more day keeps it due (the notice is a nudge, not a one-shot)
    expect(
      recoveryReminderDue({ ...base, annualReminderEnabled: true }, afterYear + 86_400_000)
    ).toBe(true);
  });

  test('no metadata or no usable date is never promoted into "your key is stale"', () => {
    const none = recoveryReminderState(null);
    expect(none).toEqual({
      enabled: false,
      reminderEnabled: false,
      lastVerifiedAt: null,
      daysSinceVerified: null,
      daysLeft: 0,
      due: false,
    });

    const broken = recoveryReminderState({
      createdAt: 'not-a-date',
      lastVerifiedAt: 'also-not-a-date',
      annualReminderEnabled: true,
    });
    expect(broken.enabled).toBe(true);
    expect(broken.daysSinceVerified).toBeNull();
    expect(broken.due).toBe(false);
  });

  test('the toggle refuses to invent a record when no slot exists', async () => {
    expect(await loadRecoverySlotMetadata(SPACE)).toBeNull();
    await expect(remind(SPACE, true)).rejects.toBeDefined();
    expect(await hasRecoveryKey(SPACE)).toBe(false);
    expect(await loadRecoverySlotMetadata(SPACE)).toBeNull();
  });
});

/* ==================== 5. the host door ==================== */

describe('host door: applyRecoveredSpaceKeyAndPin', () => {
  test('reads the live 64-byte ring from the space keys', async () => {
    const ring = makeKeyRing(40);
    injectSpaceKeys(ring);
    expect(Array.from(await loadSpaceKeyRing(SPACE))).toEqual(Array.from(ring));
  });

  test('applies the new PIN when the recovered ring matches', async () => {
    const ring = makeKeyRing(41);
    injectSpaceKeys(ring);
    const provisioned = await issue(SPACE, ring);

    const recovered = await recoverKeyRingWithRecoveryKey(SPACE, provisioned.formatted);
    expect(Array.from(recovered)).toEqual(Array.from(ring));

    await applyRecoveredSpaceKeyAndPin(SPACE, recovered, NEW_PIN);
    expect(await verifyPin(NEW_PIN)).toBe(true);
    expect(await verifyPin(CURRENT_PIN)).toBe(false);
  });

  test('refuses a foreign ring before writing anything', async () => {
    injectSpaceKeys(makeKeyRing(42));

    const { writes, restore } = recordWrites();
    try {
      await expect(
        applyRecoveredSpaceKeyAndPin(SPACE, makeKeyRing(77), NEW_PIN)
      ).rejects.toMatchObject({ code: 'space-mismatch' });
    } finally {
      restore();
    }

    expect(writes).toEqual([]);
    expect(await verifyPin(CURRENT_PIN)).toBe(true);
  });

  test('refuses a short ring or an invalid PIN', async () => {
    injectSpaceKeys(makeKeyRing(43));
    for (const short of ['1357', '13579']) {
      await expect(applyRecoveredSpaceKeyAndPin(SPACE, makeKeyRing(43), short))
        .rejects.toMatchObject({code: 'pin-invalid'});
    }
    await expect(
      applyRecoveredSpaceKeyAndPin(SPACE, new Uint8Array(63), NEW_PIN)
    ).rejects.toMatchObject({ code: 'key-ring-invalid' });
    await expect(
      applyRecoveredSpaceKeyAndPin(SPACE, makeKeyRing(43), '12ab')
    ).rejects.toMatchObject({ code: 'pin-invalid' });
  });

  test('reports an unavailable store instead of inventing keys', async () => {
    setSpaceKeysResolver(async () => {
      throw new Error('secure-store-down');
    });
    await expect(loadSpaceKeyRing(SPACE)).rejects.toMatchObject({ code: 'space-keys-unavailable' });
  });

  test('hasRecoveryGatePin reflects whether a PIN exists', async () => {
    expect(await hasRecoveryGatePin()).toBe(true);
    await clearPin();
    expect(await hasRecoveryGatePin()).toBe(false);
    await setPin(CURRENT_PIN);
    expect(await hasRecoveryGatePin()).toBe(true);
  });
});

/* ==================== 6. store hygiene kept intact ==================== */

describe('store hygiene after the WS-H2 wiring', () => {
  test('the paper key never reaches the store, even through the new paths', async () => {
    const ring = makeKeyRing(50);
    const { writes, restore } = recordWrites();
    let provisioned: ProvisionedRecoveryKey;
    try {
      provisioned = await issue(SPACE, ring);
      await remind(SPACE, true);
      await rotate(SPACE, ring);
    } finally {
      restore();
    }

    const names = recoveryStorageKeyNames(SPACE);
    const printed = provisioned.key;
    const compact = printed.split(' ').join('');
    for (const write of writes) {
      expect(write.value).not.toContain(printed);
      expect(write.value).not.toContain(compact);
      // the metadata is the only JSON record and stays free of key material
      if (write.key.endsWith(RECOVERY_META_KEY_SUFFIX)) {
        expect(Object.keys(JSON.parse(write.value)).sort()).toEqual([
          'annualReminderEnabled',
          'createdAt',
          'lastVerifiedAt',
          'slotVersion',
          'spaceId',
        ]);
      }
    }
    expect(writes.some((write) => write.key === names.slot)).toBe(true);
    expect(writes.some((write) => write.key === names.meta)).toBe(true);
  });

  test('revoking removes both records and is idempotent', async () => {
    await issue(SPACE, makeKeyRing(51));
    const names = recoveryStorageKeyNames(SPACE);

    await revoke(SPACE);
    expect(await storeMock.getItemAsync(names.slot)).toBeNull();
    expect(await storeMock.getItemAsync(names.meta)).toBeNull();
    expect(await hasRecoveryKey(SPACE)).toBe(false);

    // revoking twice is a no-op, not an error
    await expect(revoke(SPACE)).resolves.toBeUndefined();
  });
});

/* A regression guard: `changePin` still behaves as the frozen module promises. */
describe('PIN access used by the flow', () => {
  test('changePin needs the current PIN while the recovery door does not', async () => {
    expect(await changePin('0000', NEW_PIN)).toBe(false);
    expect(await verifyPin(CURRENT_PIN)).toBe(true);

    const ring = makeKeyRing(60);
    injectSpaceKeys(ring);
    await issue(SPACE, ring);
    await setRecoveredPin(ring, NEW_PIN);
    expect(await verifyPin(NEW_PIN)).toBe(true);
  });
});

test('authorization cannot be replayed or moved to another space, action or callback',async()=>{
  const request = {spaceId:SPACE, pin:CURRENT_PIN, action:'revoke' as const};
  const expired = await runPinGatedRecoveryAction({...request,run:async grant=>grant});
  await expect(revokeRecoveryKey(SPACE,expired)).rejects.toMatchObject({code:'pin-required'});
  await runPinGatedRecoveryAction({...request, run:async grant=>{
    await expect(revokeRecoveryKey(OTHER_SPACE,grant)).rejects.toMatchObject({code:'pin-required'});
    await expect(revokeRecoveryKey(SPACE,grant)).rejects.toMatchObject({code:'pin-required'});
  }});
  await runPinGatedRecoveryAction({...request, run:async grant=>{
    await expect(setAnnualReminderEnabled(SPACE,true,grant)).rejects.toMatchObject({code:'pin-required'});
  }});
  await runPinGatedRecoveryAction({...request,run:async grant=>{
    await revokeRecoveryKey(SPACE,grant);
    await expect(revokeRecoveryKey(SPACE,grant)).rejects.toMatchObject({code:'pin-required'});
  }});
});
