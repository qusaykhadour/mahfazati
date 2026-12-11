/**
 * mod-37 group check — WS-G (v3.9.0)
 *
 * docs/09-recovery-key.md §3.2 defines the weighted sum
 * `C = (Σ v(c_i) × (i + 1)) mod 37` and stores one check value in the slot.
 * The printed key in v3.9.0 carries ONE check character per group on top of the
 * four data characters (4 + 1 = 5), so a mistyped paper key is refused before any
 * KDF runs and the error can name the exact group.
 *
 * Per-group formula (positions inside the group, 0-based):
 *     C_g = ( Σ_{i=0..3} v(c_i) × (i + 1) + g ) mod 37      with g = 1..8
 *
 * Why the `+ g` term: it binds each group to its position, so swapping two whole
 * groups is caught even though every single group is internally consistent.
 *
 * Why 37 and not 32: 37 is prime, so for a single-character error the change is
 * `Δv × w` with 1 ≤ w ≤ 4 and |Δv| ≤ 31 — never a multiple of 37, hence always
 * detected. Adjacent transpositions are detected too, because the four weights
 * are distinct modulo 37.
 *
 * Representability: a check value may land on 32..36, which has no Crockford
 * symbol. Generation therefore draws fresh entropy until all eight values are
 * 0..31 (probability (32/37)^8 ≈ 31.6% per draw, ~3.2 draws on average). The
 * accepted keys still carry == 158.3 bits of entropy, far above any practical
 * attack, and `U` never has to be printed or accepted. Verification is exact:
 * the stored check character must equal the recomputed value.
 *
 * Pure functions only.
 */

import {
  CROCKFORD_ALPHABET,
  RECOVERY_DATA_CHARS,
  RECOVERY_GROUPS,
  RECOVERY_GROUP_SIZE,
  RECOVERY_PRINTED_CHARS,
  crockfordValue,
} from './base32-crockford';

/** Modulus of the paper-key check. */
export const MOD37 = 37;
/** Data characters in one printed group. */
export const GROUP_DATA_CHARS = 4;
/** Check characters in one printed group. */
export const GROUP_CHECK_CHARS = 1;
/** Largest check value that has a Crockford symbol (0..31). */
export const MAX_REPRESENTABLE_CHECK = CROCKFORD_ALPHABET.length - 1;

/** Weighted sum of one group's four data characters, bound to its 1-based number. */
export function groupCheckValue(dataChars: string, groupNumber: number): number {
  if (typeof dataChars !== 'string' || dataChars.length !== GROUP_DATA_CHARS) {
    throw new RangeError(`recovery-mod37: expected ${GROUP_DATA_CHARS} data characters`);
  }
  if (!Number.isInteger(groupNumber) || groupNumber < 1 || groupNumber > RECOVERY_GROUPS) {
    throw new RangeError(`recovery-mod37: group number must be 1..${RECOVERY_GROUPS}`);
  }
  let sum = groupNumber;
  for (let i = 0; i < GROUP_DATA_CHARS; i++) {
    const value = crockfordValue(dataChars.charAt(i));
    if (value === null) {
      throw new RangeError(`recovery-mod37: character ${i + 1} is outside the Crockford alphabet`);
    }
    sum += value * (i + 1);
  }
  return ((sum % MOD37) + MOD37) % MOD37;
}

/** Check character for one group, or null when the value has no symbol (32..36). */
export function groupCheckChar(dataChars: string, groupNumber: number): string | null {
  const value = groupCheckValue(dataChars, groupNumber);
  if (value > MAX_REPRESENTABLE_CHECK) return null;
  return CROCKFORD_ALPHABET.charAt(value);
}

/**
 * Check characters for all eight groups of a 32-character data string, or null
 * when at least one value is not representable (caller must draw new entropy).
 */
export function tryGroupChecks(dataChars: string): string[] | null {
  if (typeof dataChars !== 'string' || dataChars.length !== RECOVERY_DATA_CHARS) {
    throw new RangeError(`recovery-mod37: expected ${RECOVERY_DATA_CHARS} data characters`);
  }
  const checks: string[] = [];
  for (let g = 0; g < RECOVERY_GROUPS; g++) {
    const slice = dataChars.slice(g * GROUP_DATA_CHARS, (g + 1) * GROUP_DATA_CHARS);
    const check = groupCheckChar(slice, g + 1);
    if (check === null) return null;
    checks.push(check);
  }
  return checks;
}

/** Result of verifying the eight printed groups of a key. */
export interface GroupVerification {
  ok: boolean;
  /** 1-based number of the first failing group (null when ok). */
  badGroup: number | null;
  /** Why it failed: a check mismatch, or a value with no symbol. */
  reason: 'check-mismatch' | 'not-representable' | null;
}

/**
 * Verify the check character of every printed group against its four data
 * characters. The caller has already validated the alphabet and the length.
 */
export function verifyPrintedGroups(groups: readonly string[]): GroupVerification {
  if (!Array.isArray(groups) || groups.length !== RECOVERY_GROUPS) {
    throw new RangeError(`recovery-mod37: expected ${RECOVERY_GROUPS} groups`);
  }
  for (let g = 0; g < RECOVERY_GROUPS; g++) {
    const group = groups[g];
    if (typeof group !== 'string' || group.length !== RECOVERY_GROUP_SIZE) {
      throw new RangeError(`recovery-mod37: group ${g + 1} is not ${RECOVERY_GROUP_SIZE} characters`);
    }
    const expected = groupCheckValue(group.slice(0, GROUP_DATA_CHARS), g + 1);
    const actual = crockfordValue(group.charAt(GROUP_DATA_CHARS));
    if (expected > MAX_REPRESENTABLE_CHECK) {
      return { ok: false, badGroup: g + 1, reason: 'not-representable' };
    }
    if (actual === null || actual !== expected) {
      return { ok: false, badGroup: g + 1, reason: 'check-mismatch' };
    }
  }
  return { ok: true, badGroup: null, reason: null };
}

/**
 * The single value stored in the recovery slot (docs/09 §3.2/§4.3): the same
 * weighted sum over all 40 printed characters, 0..36. It is a cheap pre-filter —
 * a key that computes a different value than the slot is refused before any
 * expensive KDF work.
 */
export function globalMod37(printedChars: string): number {
  if (typeof printedChars !== 'string' || printedChars.length !== RECOVERY_PRINTED_CHARS) {
    throw new RangeError(`recovery-mod37: expected ${RECOVERY_PRINTED_CHARS} printed characters`);
  }
  let sum = 0;
  for (let i = 0; i < printedChars.length; i++) {
    const value = crockfordValue(printedChars.charAt(i));
    if (value === null) {
      throw new RangeError(`recovery-mod37: character ${i + 1} is outside the Crockford alphabet`);
    }
    sum += value * (i + 1);
  }
  return ((sum % MOD37) + MOD37) % MOD37;
}
