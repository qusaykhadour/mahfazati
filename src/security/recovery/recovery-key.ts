/**
 * Emergency Recovery Key — generation, formatting and verification — WS-G (v3.9.0)
 *
 * Shape (docs/09-recovery-key.md §3):
 *   20 random bytes (160 bits)  ->  32 Base32 Crockford data characters
 *   8 printed groups x 5 characters (4 data + 1 mod-37 check) = 40 characters
 *   `XXXXX XXXXX XXXXX XXXXX XXXXX XXXXX XXXXX XXXXX`
 *
 * The paper is the only source of truth after printing: the 40 typed characters
 * (after normalization) are what the KDF consumes, never the original 20 bytes.
 *
 * Honest limit: a check value of 32..36 has no Crockford symbol, so generation
 * redraws entropy until all eight checks are representable (~3.2 draws on
 * average). Accepted keys still carry ≈158.3 bits — never fewer than 158 — and
 * this is why `U` is never printed and is rejected on input.
 *
 * Pure computation only: no storage, no native crypto, no UI.
 */

import {
  RECOVERY_DATA_CHARS,
  RECOVERY_GROUPS,
  RECOVERY_GROUP_SIZE,
  RECOVERY_PRINTED_CHARS,
  encodeDataChars,
  decodeDataChars,
  crockfordValue,
  isExcludedU,
  normalizeRecoveryInput,
  normalizeToGroups,
} from './base32-crockford';
import { groupCheckValue, tryGroupChecks, verifyPrintedGroups, globalMod37 } from './mod37';
import { randomBytes as platformRandomBytes, type RandomBytesFn } from './random';
import { zeroize } from './bytes';

/** Entropy carried by one recovery key, in bytes (160 bits). */
export const RECOVERY_ENTROPY_BYTES = 20;
/** How many fresh entropy draws generation may burn before giving up. */
export const RECOVERY_GENERATION_MAX_ATTEMPTS = 64;

/** Why a typed recovery key was refused. */
export type RecoveryKeyErrorCode =
  | 'empty'
  | 'wrong-length'
  | 'invalid-character'
  | 'excluded-u'
  | 'check-failed';

/**
 * A refused recovery key. `groupIndex` is 1-based and present for every failure
 * that can be attributed to one printed group, so the UI can say
 * "group 3 is wrong" in the user's language.
 */
export class RecoveryKeyError extends Error {
  readonly code: RecoveryKeyErrorCode;
  readonly groupIndex: number | null;
  readonly detail: string;

  constructor(code: RecoveryKeyErrorCode, detail: string, groupIndex: number | null = null) {
    super(
      groupIndex === null
        ? `recovery-key:${code}: ${detail}`
        : `recovery-key:${code}: group ${groupIndex}: ${detail}`
    );
    this.name = 'RecoveryKeyError';
    this.code = code;
    this.groupIndex = groupIndex;
    this.detail = detail;
  }
}

/** Is this a `RecoveryKeyError`? */
export function isRecoveryKeyError(error: unknown): error is RecoveryKeyError {
  return error instanceof RecoveryKeyError;
}

/** A recovery key that passed every structural and mod-37 check. */
export interface ParsedRecoveryKey {
  /** The 40 significant characters, no separators, uppercase. */
  key: string;
  /** The same key split into the eight printed groups. */
  groups: string[];
  /** The slot-bound mod-37 value over all 40 characters (0..36). */
  checkMod37: number;
  /** The 20 bytes encoded by the 32 data characters. */
  bytes: Uint8Array;
}

export interface GeneratedRecoveryKey extends ParsedRecoveryKey {
  /** Human-facing single line, groups separated by one space. */
  formatted: string;
  /** Entropy draws burned before all eight check values were representable. */
  attempts: number;
}

/** `XXXXXXXXXX...` -> `XXXXX XXXXX ...` (display only; separators are not data). */
export function formatRecoveryKey(key: string): string {
  const groups = normalizeToGroups(key);
  return groups.join(' ');
}

/**
 * Validate and decode a key the user typed. Normalization happens first (digits,
 * separators, bidi marks), so Arabic-Indic input is accepted transparently.
 * Throws `RecoveryKeyError` naming the offending group.
 */
export function parseRecoveryKey(input: string): ParsedRecoveryKey {
  const normalized = normalizeRecoveryInput(input);
  if (normalized.length === 0) {
    throw new RecoveryKeyError('empty', 'no characters were entered');
  }
  if (normalized.length !== RECOVERY_PRINTED_CHARS) {
    throw new RecoveryKeyError(
      'wrong-length',
      `expected ${RECOVERY_PRINTED_CHARS} characters after normalization, got ${normalized.length}`
    );
  }

  // 1) alphabet — before any checksum or crypto work
  for (let i = 0; i < normalized.length; i++) {
    const char = normalized.charAt(i);
    const groupIndex = Math.floor(i / RECOVERY_GROUP_SIZE) + 1;
    if (isExcludedU(char)) {
      throw new RecoveryKeyError(
        'excluded-u',
        'the letter U is not part of the recovery alphabet — check the paper',
        groupIndex
      );
    }
    if (crockfordValue(char) === null) {
      throw new RecoveryKeyError(
        'invalid-character',
        `"${char}" is not a Base32 Crockford character`,
        groupIndex
      );
    }
  }

  // 2) per-group mod-37 check
  const groups = normalizeToGroups(normalized);
  const verification = verifyPrintedGroups(groups);
  if (!verification.ok) {
    throw new RecoveryKeyError(
      'check-failed',
      verification.reason === 'not-representable'
        ? 'this group cannot carry a check character — the paper was read wrong'
        : 'the check character does not match the four data characters',
      verification.badGroup
    );
  }

  // 3) data characters only
  const dataChars = groups.map((group) => group.slice(0, RECOVERY_GROUP_SIZE - 1)).join('');
  if (dataChars.length !== RECOVERY_DATA_CHARS) {
    throw new RecoveryKeyError('wrong-length', 'the data characters do not form 160 bits');
  }
  const bytes = decodeDataChars(dataChars);
  return {
    key: normalized,
    groups,
    checkMod37: globalMod37(normalized),
    bytes,
  };
}

/**
 * Draw a fresh key. Entropy comes from the injected source (the device CSPRNG by
 * default). Discarded draws are zeroized immediately.
 */
export async function generateRecoveryKey(
  options: { random?: RandomBytesFn } = {}
): Promise<GeneratedRecoveryKey> {
  const draw = options.random ?? platformRandomBytes;
  for (let attempt = 1; attempt <= RECOVERY_GENERATION_MAX_ATTEMPTS; attempt++) {
    const bytes = await draw(RECOVERY_ENTROPY_BYTES);
    if (!(bytes instanceof Uint8Array) || bytes.length !== RECOVERY_ENTROPY_BYTES) {
      zeroize(bytes);
      throw new Error('recovery-key: the randomness source returned the wrong number of bytes');
    }
    const dataChars = encodeDataChars(bytes);
    const checks = tryGroupChecks(dataChars);
    if (checks === null) {
      // A check value landed on 32..36: this draw cannot be printed. Start over.
      zeroize(bytes);
      continue;
    }
    const groups: string[] = [];
    for (let g = 0; g < RECOVERY_GROUPS; g++) {
      const dataSlice = dataChars.slice(g * 4, g * 4 + 4);
      groups.push(dataSlice + checks[g]);
    }
    const key = groups.join('');
    const parsed = parseRecoveryKey(key);
    return { ...parsed, formatted: groups.join(' '), attempts: attempt };
  }
  throw new Error(
    `recovery-key: no printable key after ${RECOVERY_GENERATION_MAX_ATTEMPTS} entropy draws`
  );
}

/**
 * Cheap structural validation for a field that is still being typed: no throw,
 * no crypto. `groupIndex` is the group whose check is already wrong (typing tail
 * only), or null when the input is still a valid prefix.
 */
export interface RecoveryKeyPrefixCheck {
  valid: boolean;
  /** 1-based first group that already fails its check (null when none). */
  badGroup: number | null;
  characters: number;
}

export function checkRecoveryKeyPrefix(input: string): RecoveryKeyPrefixCheck {
  const normalized = normalizeRecoveryInput(input);
  if (normalized.length === 0) return { valid: true, badGroup: null, characters: 0 };
  for (let i = 0; i < normalized.length; i++) {
    const char = normalized.charAt(i);
    const groupIndex = Math.floor(i / RECOVERY_GROUP_SIZE) + 1;
    if (isExcludedU(char) || crockfordValue(char) === null) {
      return { valid: false, badGroup: groupIndex, characters: normalized.length };
    }
  }
  const completeGroups = Math.floor(normalized.length / RECOVERY_GROUP_SIZE);
  for (let g = 0; g < completeGroups; g++) {
    const group = normalized.slice(g * RECOVERY_GROUP_SIZE, (g + 1) * RECOVERY_GROUP_SIZE);
    const expected = groupCheckValue(group.slice(0, 4), g + 1);
    const actual = crockfordValue(group.charAt(4));
    if (actual !== expected) {
      return { valid: false, badGroup: g + 1, characters: normalized.length };
    }
  }
  return { valid: true, badGroup: null, characters: normalized.length };
}
