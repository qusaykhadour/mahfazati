/**
 * Recovery Slot storage — one slot per space, SecureStore, atomic replace — WS-G2 (v3.9.0)
 *
 * docs/09-recovery-key.md §4.3 requires exactly one active slot per space, replaced
 * atomically on every new generation or rotation. This module owns that single
 * record. It never invents crypto of its own: sealing/unsealing stays in
 * ./recovery-slot.ts, the paper key stays in ./recovery-key.ts, and none of the
 * three frozen files (`src/lib/crypt.ts`, `src/lib/pin-crypto.ts`,
 * `src/db/sqlite-crypto.ts`) is modified — the space-key prefix is only read.
 *
 * Storage layout (one namespace per space, the same prefix the space keys of
 * `src/db/sqlite-crypto.ts` §7.1 use):
 *   mahfazati.profile.<spaceId>.recovery.slot.v1  -> one MFZREC01 record (the slot)
 *   mahfazati.profile.<spaceId>.recovery.meta.v1  -> JSON metadata, no secrets
 *
 * What is stored, and what never is:
 *  - the slot record is `serializeRecoverySlot()`: magic, version, base64
 *    salt/nonce/sealed/tag, keyId, checkMod37, dates and the reminder flag;
 *  - the sealed payload is `MFZREC01` + AES-256-CTR(KeyRing), so the 64-byte
 *    KeyRing is never on disk in clear;
 *  - the 40 printed characters are NEVER written anywhere: the paper is their
 *    only copy (spec §1, honest limit), and they are only used as the KDF input
 *    while a slot is opened;
 *  - metadata is descriptive only (createdAt / slotVersion / lastVerifiedAt /
 *    annualReminderEnabled), so it can be read for the settings screen without
 *    ever unwrapping the slot.
 *
 * Why the write is deliberately paranoid (spec §4.3 "فتحة واحدة فقط نشطة"):
 *   1. build the new slot and prove it unwraps back to the same 64-byte KeyRing,
 *      byte for byte, BEFORE anything touches the device store;
 *   2. write it, read it back, and require the exact same text — a store that
 *      truncates or rewrites the record is refused;
 *   3. re-parse what the store really returned (structure only, no KDF) so a
 *      mangled record can never be left behind;
 *   4. on any failure at any step, restore the previous snapshot (slot and
 *      metadata) and verify the restore. If the restore itself fails, the error
 *      is `rollback-failed` instead of a comforting lie — the old slot may then
 *      be gone, and the caller must say so.
 *
 * The PIN gate is the caller's job (decision 4 — PIN only, never biometrics):
 * `provisionRecoveryKey` takes a `pinVerifier` and refuses to run unless it
 * resolves exactly `true`. Nothing in this module reads biometrics, opens a
 * camera or requests a QR scan (decisions 3 and 4).
 */

import { SPACE_KEY_PREFIX } from '../../db/sqlite-crypto';

import { timingSafeEqualBytes, zeroize } from './bytes';
import { generateRecoveryKey, type GeneratedRecoveryKey } from './recovery-key';
import {
  RECOVERY_KEY_RING_BYTES,
  RECOVERY_SLOT_VERSION,
  openRecoveryKey,
  parseRecoverySlot,
  sealRecoveryKey,
  serializeRecoverySlot,
} from './recovery-slot';

/* ==================== storage keys ==================== */

/** Suffix of the slot record inside the per-space SecureStore namespace. */
export const RECOVERY_SLOT_KEY_SUFFIX = 'recovery.slot.v1';
/** Suffix of the metadata record inside the per-space SecureStore namespace. */
export const RECOVERY_META_KEY_SUFFIX = 'recovery.meta.v1';

/**
 * Space ids end up inside a SecureStore key, and expo-secure-store accepts only
 * letters, digits, `.`, `-` and `_`. Anything else is refused instead of being
 * silently written under a key the OS store cannot address.
 */
const SPACE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export interface RecoveryStorageKeyNames {
  /** Where the MFZREC01 record lives. */
  slot: string;
  /** Where the descriptive metadata lives. */
  meta: string;
}

/**
 * The two SecureStore keys of one space. The slot key is the frozen contract of
 * this phase: `mahfazati.profile.<spaceId>.recovery.slot.v1`.
 */
export function recoveryStorageKeyNames(spaceId: string): RecoveryStorageKeyNames {
  assertSpaceId(spaceId);
  return {
    slot: `${SPACE_KEY_PREFIX}${spaceId}.${RECOVERY_SLOT_KEY_SUFFIX}`,
    meta: `${SPACE_KEY_PREFIX}${spaceId}.${RECOVERY_META_KEY_SUFFIX}`,
  };
}

/* ==================== error surface ==================== */

export type RecoveryStoreErrorCode =
  | 'invalid-space-id'
  | 'invalid-pin-verifier'
  | 'pin-required'
  | 'key-ring-invalid'
  | 'storage-unavailable'
  | 'slot-missing'
  | 'verification-failed'
  | 'write-failed'
  | 'rollback-failed'
  | 'revoke-failed'
  | 'metadata-malformed';

/** A refused store operation. It never carries key material, only its reason. */
export class RecoveryStoreError extends Error {
  readonly code: RecoveryStoreErrorCode;
  readonly detail: string;

  constructor(code: RecoveryStoreErrorCode, detail = '') {
    super(detail ? `recovery-store:${code}:${detail}` : `recovery-store:${code}`);
    this.name = 'RecoveryStoreError';
    this.code = code;
    this.detail = detail;
  }
}

export function isRecoveryStoreError(error: unknown): error is RecoveryStoreError {
  return error instanceof RecoveryStoreError;
}

/* ==================== metadata ==================== */

/**
 * Non-sensitive description of the active slot (spec §4.3 + §5.4). It is stored
 * beside the slot so the settings screen can show status and the opt-in annual
 * reminder without unwrapping anything (decision 2: reminder off by default).
 */
export interface RecoverySlotMetadata {
  spaceId: string;
  /** ISO-8601 creation stamp of the current slot. */
  createdAt: string;
  /** Format version of the slot this metadata describes (1 today). */
  slotVersion: number;
  /** ISO-8601 of the last successful end-to-end verification, or null. */
  lastVerifiedAt: string | null;
  /** Decision 2 — the annual check reminder is opt-in and OFF by default. */
  annualReminderEnabled: boolean;
}

/** Metadata of a freshly provisioned/rotated slot. */
export interface ProvisionedRecoveryKey {
  spaceId: string;
  /** The 40 significant characters (no separators) — display once, never store. */
  key: string;
  /** Human form: 8 groups of 5 characters, one space between groups. */
  formatted: string;
  /** `keyId` of the sealed payload, 16 lowercase hex characters. */
  keyId: string;
  createdAt: string;
  lastVerifiedAt: string;
  slotVersion: number;
  /** Entropy draws burned by generation (≥1); diagnostics only. */
  attempts: number;
}

function serializeMetadata(metadata: RecoverySlotMetadata): string {
  return JSON.stringify({
    spaceId: metadata.spaceId,
    createdAt: metadata.createdAt,
    slotVersion: metadata.slotVersion,
    lastVerifiedAt: metadata.lastVerifiedAt,
    annualReminderEnabled: metadata.annualReminderEnabled,
  });
}

function parseMetadata(raw: string, spaceId: string): RecoverySlotMetadata {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new RecoveryStoreError('metadata-malformed', 'not-json');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new RecoveryStoreError('metadata-malformed', 'not-an-object');
  }
  const value = parsed as Partial<RecoverySlotMetadata>;
  if (value.spaceId !== spaceId) {
    throw new RecoveryStoreError('metadata-malformed', 'space-mismatch');
  }
  if (typeof value.createdAt !== 'string' || Number.isNaN(Date.parse(value.createdAt))) {
    throw new RecoveryStoreError('metadata-malformed', 'bad-created-date');
  }
  if (value.slotVersion !== RECOVERY_SLOT_VERSION) {
    throw new RecoveryStoreError('metadata-malformed', `bad-slot-version:${String(value.slotVersion)}`);
  }
  if (
    value.lastVerifiedAt !== null &&
    (typeof value.lastVerifiedAt !== 'string' || Number.isNaN(Date.parse(value.lastVerifiedAt)))
  ) {
    throw new RecoveryStoreError('metadata-malformed', 'bad-verified-date');
  }
  if (typeof value.annualReminderEnabled !== 'boolean') {
    throw new RecoveryStoreError('metadata-malformed', 'bad-reminder-flag');
  }
  return {
    spaceId,
    createdAt: value.createdAt,
    slotVersion: RECOVERY_SLOT_VERSION,
    lastVerifiedAt: value.lastVerifiedAt,
    annualReminderEnabled: value.annualReminderEnabled,
  };
}

/**
 * The reminder preference survives a rotation: re-provisioning a paper key must
 * not silently switch an opted-in reminder off. Unreadable metadata is treated as
 * "off" (decision 2 — the safe default), never as an excuse to fail the rotation.
 */
function readReminderPreference(rawMeta: string | null, spaceId: string): boolean {
  if (rawMeta === null) return false;
  try {
    return parseMetadata(rawMeta, spaceId).annualReminderEnabled === true;
  } catch {
    return false;
  }
}

/* ==================== SecureStore access ==================== */

interface SecureStoreLike {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

let storeModule: Promise<SecureStoreLike> | null = null;

/**
 * Loaded on demand (same pattern as `src/db/sqlite-crypto.ts`) so the module can
 * be imported in Jest without the native store, and so a missing native module
 * surfaces as a store error instead of an import-time crash.
 */
function loadSecureStore(): Promise<SecureStoreLike> {
  if (!storeModule) {
    storeModule = import('expo-secure-store') as unknown as Promise<SecureStoreLike>;
  }
  return storeModule;
}

function describeFailure(error: unknown, context: string): string {
  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : 'unknown-error';
  return `${context}:${message}`.slice(0, 200);
}

async function readRaw(key: string): Promise<string | null> {
  const store = await loadSecureStore();
  try {
    const value = await store.getItemAsync(key);
    return typeof value === 'string' ? value : null;
  } catch (error) {
    throw new RecoveryStoreError('storage-unavailable', describeFailure(error, key));
  }
}

async function writeRaw(key: string, value: string): Promise<void> {
  const store = await loadSecureStore();
  try {
    await store.setItemAsync(key, value);
  } catch (error) {
    throw new RecoveryStoreError('write-failed', describeFailure(error, key));
  }
}

interface StoreSnapshot {
  slotRaw: string | null;
  metaRaw: string | null;
}

async function readSnapshot(spaceId: string): Promise<StoreSnapshot> {
  const names = recoveryStorageKeyNames(spaceId);
  return { slotRaw: await readRaw(names.slot), metaRaw: await readRaw(names.meta) };
}

/**
 * Put the previous snapshot back and prove it. Returns `true` only when the store
 * hands back exactly the bytes that were there before the failed replace.
 */
async function restoreSnapshot(spaceId: string, previous: StoreSnapshot): Promise<boolean> {
  const names = recoveryStorageKeyNames(spaceId);
  const store = await loadSecureStore();
  const normalize = (value: string | null | undefined): string | null =>
    typeof value === 'string' ? value : null;
  try {
    if (previous.slotRaw === null) await store.deleteItemAsync(names.slot);
    else await store.setItemAsync(names.slot, previous.slotRaw);
    if (previous.metaRaw === null) await store.deleteItemAsync(names.meta);
    else await store.setItemAsync(names.meta, previous.metaRaw);
    const slotNow = await store.getItemAsync(names.slot);
    const metaNow = await store.getItemAsync(names.meta);
    return normalize(slotNow) === previous.slotRaw && normalize(metaNow) === previous.metaRaw;
  } catch {
    return false;
  }
}

/**
 * Replace slot + metadata as one unit. Every failure path restores `previous`
 * first; if that restore cannot be verified, the thrown error is
 * `rollback-failed` and the caller must treat the slot as possibly lost.
 */
async function replaceSnapshotAtomically(
  spaceId: string,
  previous: StoreSnapshot,
  nextSlotRaw: string,
  nextMetaRaw: string
): Promise<void> {
  const names = recoveryStorageKeyNames(spaceId);
  try {
    // 1) the slot record
    await writeRaw(names.slot, nextSlotRaw);
    const slotBack = await readRaw(names.slot);
    if (slotBack !== nextSlotRaw) {
      throw new RecoveryStoreError('write-failed', 'slot-read-back-mismatch');
    }
    // 2) what the store returned must still be a well-formed slot (no KDF here:
    //    the pre-save unwrap already proved the record opens to the KeyRing)
    try {
      parseRecoverySlot(slotBack);
    } catch {
      throw new RecoveryStoreError('verification-failed', 'stored-slot-malformed');
    }
    // 3) the descriptive metadata
    await writeRaw(names.meta, nextMetaRaw);
    const metaBack = await readRaw(names.meta);
    if (metaBack !== nextMetaRaw) {
      throw new RecoveryStoreError('write-failed', 'metadata-read-back-mismatch');
    }
  } catch (error) {
    const restored = await restoreSnapshot(spaceId, previous);
    if (!restored) {
      throw new RecoveryStoreError(
        'rollback-failed',
        'the previous slot could not be restored after a failed write'
      );
    }
    throw error instanceof RecoveryStoreError
      ? error
      : new RecoveryStoreError('write-failed', describeFailure(error, names.slot));
  }
}

/* ==================== guards ==================== */

function assertSpaceId(spaceId: string): void {
  if (typeof spaceId !== 'string' || !SPACE_ID_PATTERN.test(spaceId)) {
    throw new RecoveryStoreError('invalid-space-id');
  }
}

function assertKeyRing(keyRing: Uint8Array): void {
  if (!(keyRing instanceof Uint8Array) || keyRing.length !== RECOVERY_KEY_RING_BYTES) {
    throw new RecoveryStoreError('key-ring-invalid', `expected ${RECOVERY_KEY_RING_BYTES} bytes`);
  }
}

/** The PIN-only gate of decisions 4/5: exactly `true`, or nothing happens. */
export type PinVerifier = () => boolean | Promise<boolean>;

async function requirePinVerified(pinVerifier: PinVerifier): Promise<void> {
  if (typeof pinVerifier !== 'function') {
    throw new RecoveryStoreError('invalid-pin-verifier', 'pinVerifier must be a function');
  }
  let verified: unknown;
  try {
    verified = await pinVerifier();
  } catch (error) {
    throw new RecoveryStoreError('pin-required', describeFailure(error, 'verifier'));
  }
  if (verified !== true) {
    throw new RecoveryStoreError('pin-required', 'the PIN gate did not confirm');
  }
}

/* ==================== generation / rotation core ==================== */

type ReplaceMode = 'provision' | 'rotate';

/**
 * Build a new slot, prove it before writing it, then replace the active one
 * atomically. Every intermediate buffer is zeroized in the `finally` block; the
 * returned strings are the one-time display value the UI hands to the user.
 */
async function writeNewRecoveryKey(
  spaceId: string,
  keyRing: Uint8Array,
  mode: ReplaceMode
): Promise<ProvisionedRecoveryKey> {
  const previous = await readSnapshot(spaceId);
  if (mode === 'rotate' && previous.slotRaw === null) {
    throw new RecoveryStoreError('slot-missing', 'there is no recovery slot to rotate');
  }
  // Decision 2: the opt-in flag belongs to the user, not to the rotation - keep it.
  const reminderOptIn = readReminderPreference(previous.metaRaw, spaceId);

  const generated: GeneratedRecoveryKey = await generateRecoveryKey();
  let verifiedRing: Uint8Array | null = null;
  try {
    const now = new Date().toISOString();
    const slot = await sealRecoveryKey({
      key: generated.formatted,
      keyRing,
      createdAt: now,
      rotatedAt: mode === 'rotate' ? now : null,
      reminderOptIn,
    });

    // Spec §4.3 + task contract: unwrap and compare byte for byte BEFORE saving.
    verifiedRing = await openRecoveryKey(slot, generated.formatted);
    if (!timingSafeEqualBytes(verifiedRing, keyRing)) {
      throw new RecoveryStoreError('verification-failed', 'key-ring-mismatch');
    }

    const metadata: RecoverySlotMetadata = {
      spaceId,
      createdAt: now,
      slotVersion: slot.version,
      lastVerifiedAt: now,
      annualReminderEnabled: reminderOptIn,
    };

    await replaceSnapshotAtomically(
      spaceId,
      previous,
      serializeRecoverySlot(slot),
      serializeMetadata(metadata)
    );

    return {
      spaceId,
      key: generated.key,
      formatted: generated.formatted,
      keyId: slot.keyId,
      createdAt: now,
      lastVerifiedAt: now,
      slotVersion: slot.version,
      attempts: generated.attempts,
    };
  } finally {
    zeroize(generated.bytes, verifiedRing);
  }
}

/* ==================== public API ==================== */

/**
 * Create the recovery key of `spaceId` and store its slot.
 *
 * `keyRing` is the 64-byte Space KeyRing that already encrypts the space; it is
 * wrapped verbatim and never modified. `pinVerifier` is the PIN-only gate of the
 * settings screen: it must resolve exactly `true`, otherwise nothing is generated
 * and nothing is written.
 *
 * Resolution replaces an existing slot atomically (spec §4.3), exactly like
 * `rotateRecoveryKey`; the previous paper stops working the moment the new slot
 * is stored.
 */
export async function provisionRecoveryKey(
  spaceId: string,
  keyRing: Uint8Array,
  pinVerifier: PinVerifier
): Promise<ProvisionedRecoveryKey> {
  assertSpaceId(spaceId);
  assertKeyRing(keyRing);
  await requirePinVerified(pinVerifier);
  return writeNewRecoveryKey(spaceId, keyRing, 'provision');
}

/**
 * Replace the active slot with a brand-new paper key for the same KeyRing.
 *
 * The new slot is built and verified before the old one is touched, and the old
 * snapshot is restored byte for byte if the write or the read-back check fails.
 * The old paper is worthless as soon as the new slot is stored — the caller must
 * say that out loud before calling this (spec §5.3).
 */
export async function rotateRecoveryKey(
  spaceId: string,
  keyRing: Uint8Array
): Promise<ProvisionedRecoveryKey> {
  assertSpaceId(spaceId);
  assertKeyRing(keyRing);
  return writeNewRecoveryKey(spaceId, keyRing, 'rotate');
}

/**
 * The recovery path: read the slot, normalize what the user typed, verify mod-37,
 * unwrap, and return the 64-byte KeyRing for an immediate PIN re-set followed by
 * a rotation (spec §5.2).
 *
 * Failures are never swallowed: a mistyped paper key throws `RecoveryKeyError`
 * carrying `groupIndex` 1..8, and a foreign or tampered slot throws
 * `RecoverySlotError`. Nothing partial is ever returned.
 *
 * On success `lastVerifiedAt` is stamped (best effort) — metadata can never turn
 * a successful unwrap into a failure.
 */
export async function recoverKeyRingWithRecoveryKey(
  spaceId: string,
  rawUserInput: string
): Promise<Uint8Array> {
  assertSpaceId(spaceId);
  const names = recoveryStorageKeyNames(spaceId);
  const raw = await readRaw(names.slot);
  if (raw === null) {
    throw new RecoveryStoreError('slot-missing', 'this space has no recovery slot');
  }
  // Structural failure of the stored record is a RecoverySlotError, not a bad key.
  const slot = parseRecoverySlot(raw);
  const keyRing = await openRecoveryKey(slot, rawUserInput);
  await stampLastVerified(spaceId);
  return keyRing;
}

/** Best-effort refresh of the descriptive `lastVerifiedAt`; never throws. */
async function stampLastVerified(spaceId: string): Promise<void> {
  const names = recoveryStorageKeyNames(spaceId);
  try {
    const raw = await readRaw(names.meta);
    if (raw === null) return;
    const metadata = parseMetadata(raw, spaceId);
    const next = serializeMetadata({ ...metadata, lastVerifiedAt: new Date().toISOString() });
    if (next === raw) return;
    await writeRaw(names.meta, next);
  } catch {
    // Descriptive metadata only: a failed stamp must not invalidate a good unwrap.
  }
}

/**
 * Delete the slot and its metadata. The deletion is verified: if the store still
 * returns either record the call fails with `revoke-failed` instead of reporting
 * a revocation that did not happen. Revoking twice is a no-op, not an error.
 */
export async function revokeRecoveryKey(spaceId: string): Promise<void> {
  assertSpaceId(spaceId);
  const names = recoveryStorageKeyNames(spaceId);
  const store = await loadSecureStore();
  try {
    await store.deleteItemAsync(names.slot);
    await store.deleteItemAsync(names.meta);
  } catch (error) {
    throw new RecoveryStoreError('revoke-failed', describeFailure(error, names.slot));
  }
  const slotNow = await readRaw(names.slot);
  const metaNow = await readRaw(names.meta);
  if (slotNow !== null || metaNow !== null) {
    throw new RecoveryStoreError('revoke-failed', 'a record is still present after delete');
  }
}

/**
 * Read the descriptive metadata (settings screen). Returns `null` when the space
 * has no metadata, and throws `metadata-malformed` when a record exists but is
 * not what this version wrote.
 */
export async function loadRecoverySlotMetadata(
  spaceId: string
): Promise<RecoverySlotMetadata | null> {
  assertSpaceId(spaceId);
  const names = recoveryStorageKeyNames(spaceId);
  const raw = await readRaw(names.meta);
  if (raw === null) return null;
  return parseMetadata(raw, spaceId);
}

/**
 * Does this space have a stored recovery slot?
 *
 * Cheap and KDF-free: it asks the store for the slot record and stops there, so
 * the lock screen can offer "forgot your PIN?" without unwrapping anything. A
 * malformed record still counts as present - the answer is about existence, and
 * `recoverKeyRingWithRecoveryKey` reports the damage with a real error code.
 */
export async function hasRecoveryKey(spaceId: string): Promise<boolean> {
  assertSpaceId(spaceId);
  const names = recoveryStorageKeyNames(spaceId);
  return (await readRaw(names.slot)) !== null;
}

/**
 * Switch the opt-in annual reminder on or off (decision 2 - default off).
 *
 * Only the descriptive metadata changes: the sealed slot, the KeyRing and the
 * printed paper are untouched, so no KDF runs and nothing can be lost. The write
 * is verified by reading the record back; a store that answers with different
 * text has the previous value restored and the call fails with `write-failed`
 * instead of pretending the preference was saved.
 */
export async function setAnnualReminderEnabled(
  spaceId: string,
  enabled: boolean
): Promise<RecoverySlotMetadata> {
  assertSpaceId(spaceId);
  if (typeof enabled !== 'boolean') {
    throw new RecoveryStoreError('metadata-malformed', 'bad-reminder-flag');
  }
  const names = recoveryStorageKeyNames(spaceId);
  const raw = await readRaw(names.meta);
  if (raw === null) {
    throw new RecoveryStoreError('slot-missing', 'there is no recovery slot to configure');
  }
  const metadata = parseMetadata(raw, spaceId);
  const next = serializeMetadata({ ...metadata, annualReminderEnabled: enabled });
  if (next === raw) return { ...metadata, annualReminderEnabled: enabled };

  await writeRaw(names.meta, next);
  const back = await readRaw(names.meta);
  if (back !== next) {
    try {
      await writeRaw(names.meta, raw);
    } catch {
      // Best effort: the original text may then be gone, and the error below says so.
    }
    throw new RecoveryStoreError('write-failed', 'reminder-read-back-mismatch');
  }
  return { ...metadata, annualReminderEnabled: enabled };
}
