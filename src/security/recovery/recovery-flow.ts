/**
 * Recovery flow policy — the non-React half of the WS-H2 wiring (v3.9.0)
 *
 * `recovery-store.ts` owns the bytes; this module owns the two rules that must
 * hold in *every* caller, so they live in one place instead of being re-typed in
 * `settings.tsx` and `LockGate.tsx`:
 *
 *  1. **The PIN-only gate comes first (decision 4).** Provisioning, rotating and
 *     revoking a recovery slot are refused unless the current PIN is verified
 *     *before* the action runs. `runPinGatedRecoveryAction` is an ordered
 *     function: verify → `true` → run. There is no branch in which `run()` can
 *     execute without a prior confirmation, and a verifier that throws or
 *     answers anything but exactly `true` is a refusal, never a pass.
 *     Biometrics are deliberately absent: a fingerprint is a convenience layer,
 *     never the door to a paper key.
 *
 *  2. **The annual reminder is opt-in and honest (decision 2).** It is off by
 *     default, it never blocks anything, and it only fires when there is real
 *     evidence: a stored slot, the user's explicit opt-in, and a `lastVerifiedAt`
 *     older than 365 days. A missing or unreadable date is never promoted into
 *     "your key is stale" — no date, no claim.
 *
 * Nothing here touches the KeyRing, the pre-built paper key or the frozen crypto
 * files (`src/lib/crypt.ts`, `src/lib/pin-crypto.ts`, `src/db/sqlite-crypto.ts`);
 * only the PIN length bounds are read from the last one of them.
 */

import { PIN_MAX_LENGTH, PIN_MIN_LENGTH } from '../../lib/pin-crypto';

import { RECOVERY_GROUPS, normalizeRecoveryInput, normalizeToGroups } from './base32-crockford';
import { randomBytes } from './random';

/** Days a paper key may go untested before the in-app notice appears. */
export const RECOVERY_REMINDER_DAYS = 365;

/** The same window in milliseconds (no DST games: reminder copy is day-based). */
export const RECOVERY_REMINDER_MS = RECOVERY_REMINDER_DAYS * 24 * 60 * 60 * 1000;

/** Which slot operation the PIN gate is protecting. */
export type RecoveryGatedAction = 'provision' | 'rotate' | 'revoke';

export type RecoveryFlowErrorCode =
  /** The typed PIN is not 4–6 ASCII digits, so it is not even checkable. */
  | 'pin-invalid'
  /** The PIN was checkable but the verifier did not answer exactly `true`. */
  | 'pin-rejected'
  /** The verifier itself threw or was not a function. */
  | 'pin-unavailable';

/** A refused recovery action. Carries the reason only — never key material. */
export class RecoveryFlowError extends Error {
  readonly code: RecoveryFlowErrorCode;
  readonly action: RecoveryGatedAction;

  constructor(code: RecoveryFlowErrorCode, action: RecoveryGatedAction) {
    super(`recovery-flow:${code}:${action}`);
    this.name = 'RecoveryFlowError';
    this.code = code;
    this.action = action;
  }
}

export function isRecoveryFlowError(error: unknown): error is RecoveryFlowError {
  return error instanceof RecoveryFlowError;
}

/** PIN-only verifier: exactly `true` opens the gate (decision 4). */
export type RecoveryPinVerifier = (pin: string) => boolean | Promise<boolean>;

export interface PinGatedRecoveryAction<T> {
  /** Which slot operation is being protected (used by the error only). */
  action: RecoveryGatedAction;
  /** The PIN the user just typed; never stored by this module. */
  pin: string;
  /** Re-check of the current PIN — the app's `verifyPin`, injected by the host. */
  verifyPin: RecoveryPinVerifier;
  /** The real work; runs only after the gate confirms. */
  run: () => Promise<T>;
}

/**
 * Run one slot operation behind the PIN-only gate.
 *
 * Order is the contract: `run` is called at most once and only after the
 * verifier returned exactly `true`. Everything else throws a `RecoveryFlowError`
 * with the typed PIN still unexplained, so the UI can say "wrong PIN" without
 * leaking whether the PIN exists, how long it is, or how close it was.
 */
export async function runPinGatedRecoveryAction<T>({
  action,
  pin,
  verifyPin,
  run,
}: PinGatedRecoveryAction<T>): Promise<T> {
  if (typeof pin !== 'string' || !/^[0-9]+$/.test(pin) || pin.length < PIN_MIN_LENGTH || pin.length > PIN_MAX_LENGTH) {
    throw new RecoveryFlowError('pin-invalid', action);
  }
  if (typeof verifyPin !== 'function') {
    throw new RecoveryFlowError('pin-unavailable', action);
  }

  let verified: unknown;
  try {
    verified = await verifyPin(pin);
  } catch {
    // A crashing verifier must never read as "no PIN set" and must never fall through.
    throw new RecoveryFlowError('pin-unavailable', action);
  }
  if (verified !== true) {
    throw new RecoveryFlowError('pin-rejected', action);
  }
  return run();
}

/** The descriptive fields the reminder needs (structurally `RecoverySlotMetadata`). */
export interface RecoveryReminderMetadata {
  /** ISO-8601 creation stamp of the current slot. */
  createdAt: string;
  /** ISO-8601 of the last successful verification, or null. */
  lastVerifiedAt: string | null;
  /** Decision 2 — opt-in, off by default. */
  annualReminderEnabled: boolean;
}

export interface RecoveryReminderState {
  /** Is there a stored slot at all? */
  enabled: boolean;
  /** Did the user opt in to the annual reminder? */
  reminderEnabled: boolean;
  /** ISO of the last verification known to this device, or null. */
  lastVerifiedAt: string | null;
  /** Whole days since the last verification, or null when unknown. */
  daysSinceVerified: number | null;
  /** Whole days left before the notice fires (0 when it is due or unknown). */
  daysLeft: number;
  /** Should the gentle "test your paper key" notice be shown now? */
  due: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Parse an ISO stamp; NaN for anything unusable (never throws). */
function parseStamp(value: string | null | undefined): number | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Everything the settings card and the lock screen need to describe the slot.
 * Pure: a null/absent metadata record means "no key yet", never "due".
 */
export function recoveryReminderState(
  metadata: RecoveryReminderMetadata | null,
  now: number = Date.now()
): RecoveryReminderState {
  if (!metadata) {
    return {
      enabled: false,
      reminderEnabled: false,
      lastVerifiedAt: null,
      daysSinceVerified: null,
      daysLeft: 0,
      due: false,
    };
  }

  const lastVerifiedAt = typeof metadata.lastVerifiedAt === 'string' ? metadata.lastVerifiedAt : null;
  // `lastVerifiedAt` is the anchor; when it is gone we fall back to creation so a
  // slot that predates the stamp field still ages honestly.
  const anchor = parseStamp(lastVerifiedAt) ?? parseStamp(metadata.createdAt);
  const elapsed = anchor === null ? null : Math.max(0, now - anchor);
  const daysSinceVerified = elapsed === null ? null : Math.floor(elapsed / DAY_MS);
  const remaining = elapsed === null ? null : RECOVERY_REMINDER_MS - elapsed;
  const daysLeft = remaining === null ? 0 : Math.max(0, Math.ceil(remaining / DAY_MS));
  const reminderEnabled = metadata.annualReminderEnabled === true;
  const due = reminderEnabled && daysSinceVerified !== null && daysSinceVerified >= RECOVERY_REMINDER_DAYS;

  return {
    enabled: true,
    reminderEnabled,
    lastVerifiedAt,
    daysSinceVerified,
    daysLeft,
    due,
  };
}

/** `recoveryReminderState(...).due`, as its own question. */
export function recoveryReminderDue(
  metadata: RecoveryReminderMetadata | null,
  now: number = Date.now()
): boolean {
  return recoveryReminderState(metadata, now).due;
}

/* ==================== write-down challenge (WS-H2) ==================== */

/** How many groups the user must type back before the key counts as saved. */
export const RECOVERY_CHALLENGE_GROUP_COUNT = 3;

/**
 * Pick the group numbers to re-type, sorted ascending and without duplicates.
 *
 * This is a usability challenge, not a secret: the result only decides which three
 * of the eight paper groups the user is asked to copy back. Device entropy is used
 * when available (through the existing `randomBytes` seam, so tests can inject it),
 * and the Fisher–Yates fallback stays dependency-free.
 */
export async function pickRecoveryChallengeGroups(
  count: number = RECOVERY_CHALLENGE_GROUP_COUNT,
  entropy?: Uint8Array
): Promise<number[]> {
  const wanted = Math.max(0, Math.min(RECOVERY_GROUPS, Math.trunc(count)));
  if (wanted === 0) return [];
  const order = Array.from({ length: RECOVERY_GROUPS }, (_, index) => index);
  let draws: Uint8Array | null = entropy ?? null;
  if (draws === null) {
    try {
      draws = await randomBytes(RECOVERY_GROUPS);
    } catch {
      draws = null;
    }
  }
  for (let index = order.length - 1; index > 0; index -= 1) {
    const draw = draws !== null ? draws[index] : Math.floor(Math.random() * 256);
    const swapWith = draw % (index + 1);
    const current = order[index];
    order[index] = order[swapWith];
    order[swapWith] = current;
  }
  return order.slice(0, wanted).sort((a, b) => a - b);
}

export interface RecoveryChallengeResult {
  /** `true` only when every asked group was complete and matched the paper key. */
  ok: boolean;
  /** 1-based numbers of the groups that are still shorter than 5 characters. */
  incomplete: number[];
  /** 1-based numbers of the groups whose characters do not match the key. */
  wrong: number[];
}

/**
 * Check the three typed groups against the real paper key.
 *
 * `answers` is keyed by 0-based group index (exactly what the screen stores).
 * Incomplete input is reported separately from wrong input so the UI can say
 * "finish the groups" instead of accusing the user of a typo.
 */
export function verifyRecoveryChallenge(
  formattedKey: string,
  challenge: readonly number[],
  answers: Record<number, string>
): RecoveryChallengeResult {
  const expected = normalizeToGroups(formattedKey);
  const incomplete: number[] = [];
  const wrong: number[] = [];
  for (const index of challenge) {
    const typed = normalizeRecoveryInput(answers[index] ?? '');
    if (typed.length !== 5) {
      incomplete.push(index + 1);
      continue;
    }
    if (typed !== expected[index]) wrong.push(index + 1);
  }
  return { ok: incomplete.length === 0 && wrong.length === 0, incomplete, wrong };
}

/** Human-readable list for messages: `1, 4, 7` (kept locale-neutral). */
export function formatGroupNumbers(groups: readonly number[]): string {
  return groups.join(', ');
}

/** Printed character count of one group — re-exported for the challenge copy. */
export const RECOVERY_CHALLENGE_GROUP_SIZE = RECOVERY_GROUPS;
