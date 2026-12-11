/**
 * Recovery Slot — wrapping the 64-byte KeyRing for the printed key — WS-G (v3.9.0)
 *
 * Frozen spec: docs/09-recovery-key.md §4. This module never touches
 * `src/lib/crypt.ts`, `src/lib/pin-crypto.ts` or `src/db/sqlite-crypto.ts`; it
 * only consumes primitives that already exist.
 *
 * Derivation chain — independent from `K_dev` on purpose (spec §4.2):
 *   IKM        = UTF-8 of the 40 normalized characters (the paper is the secret)
 *   PRK        = PBKDF2-HMAC-SHA256(IKM, salt[32], 100_000 rounds, 32 bytes)
 *   KEK(64)    = HKDF-SHA256(PRK, salt[32], info="mahfazati recovery slot v1")
 *   encKey     = KEK[0..32)      macKey = KEK[32..64)
 *
 * Sealed form `MFZREC01` (spec §4.3):
 *   sealed  = ASCII "MFZREC01" (8 bytes) || AES-256-CTR(encKey, nonce[12], KeyRing[64])
 *             -> exactly 72 bytes, the "72B ciphertext" of the frozen layout
 *   keyId   = first 8 bytes of SHA-256(sealed), hex — computed BEFORE the MAC so
 *             the MAC also covers the identifier
 *   tag     = HMAC-SHA256(macKey, AAD || sealed || keyIdBytes)
 *   AAD     = ASCII "mahfazati|recovery|v1"
 *
 * Fail-closed: a wrong key, a tampered slot or a forged tag never yields partial
 * plaintext, and every derived buffer is zeroized in a `finally` block.
 *
 * Storing the slot (SQLite, atomic replace on rotation) is a later phase; this
 * module produces and consumes the sealed value plus its metadata.
 */

import aesjs from 'aes-js';

import { hmacSha256Reference } from '../../core/crypto-reference/pbkdf2';
import { sha256Reference } from '../../core/crypto-reference/sha256';
import { getPbkdf2Engine } from '../../core/seams/pbkdf2Engine';
import type { Pbkdf2EngineOptions } from '../../core/seams/pbkdf2Engine';

import { parseRecoveryKey, isRecoveryKeyError, type ParsedRecoveryKey } from './recovery-key';
import { randomBytes } from './random';
import {
  concatBytes,
  fromBase64,
  fromHex,
  toBase64,
  toHex,
  timingSafeEqualBytes,
  zeroize,
} from './bytes';

/* ==================== constants of the frozen layout ==================== */

/** Magic of the sealed value: 8 ASCII bytes, also the "MFZREC01" format name. */
export const RECOVERY_SLOT_MAGIC = 'MFZREC01';
/** Slot format version written into the serialized record. */
export const RECOVERY_SLOT_VERSION = 1;
/** PBKDF2 rounds — the same 100,000 documented in SECURITY.md §v3.8.0. */
export const RECOVERY_PBKDF2_ROUNDS = 100_000;
/** Fixed HKDF info string (spec §4.1) — never per-space, never per-device. */
export const RECOVERY_HKDF_INFO = 'mahfazati recovery slot v1';
/** Associated data authenticated by the tag. */
export const RECOVERY_SLOT_AAD = 'mahfazati|recovery|v1';

/** Salt length stored in the slot in clear (a salt is not a secret). */
export const RECOVERY_SALT_BYTES = 32;
/** AES-256-CTR nonce length; the 4 remaining counter bytes start at 1. */
export const RECOVERY_NONCE_BYTES = 12;
/** Magic length inside the sealed value. */
export const RECOVERY_MAGIC_BYTES = 8;
/** KeyRing length: 32 bytes enc + 32 bytes mac, wrapped verbatim. */
export const RECOVERY_KEY_RING_BYTES = 64;
/** Sealed length: 8 magic + 64 ciphertext = the frozen "72B". */
export const RECOVERY_SEALED_BYTES = 72;
/** HMAC-SHA256 tag length. */
export const RECOVERY_TAG_BYTES = 32;
/** keyId length: 8 bytes => 16 lowercase hex characters. */
export const RECOVERY_KEY_ID_BYTES = 8;
/** KEK length produced by HKDF (enc half + mac half). */
export const RECOVERY_KEK_BYTES = 64;

const MAGIC_BYTES = (() => {
  const out = new Uint8Array(RECOVERY_MAGIC_BYTES);
  for (let i = 0; i < RECOVERY_MAGIC_BYTES; i++) out[i] = RECOVERY_SLOT_MAGIC.charCodeAt(i);
  return out;
})();

const AAD_BYTES = new TextEncoder().encode(RECOVERY_SLOT_AAD);

/* ==================== errors ==================== */

export type RecoverySlotErrorCode =
  | 'slot-malformed'
  | 'key-ring-invalid'
  | 'slot-key-mismatch'
  | 'key-id-mismatch'
  | 'mac-failed'
  | 'plaintext-invalid'
  | 'kdf-failed';

/** A refused slot: never carries plaintext, never distinguishes wrong key from forgery. */
export class RecoverySlotError extends Error {
  readonly code: RecoverySlotErrorCode;

  constructor(code: RecoverySlotErrorCode, detail?: string) {
    super(`recovery-slot:${code}${detail ? `:${detail}` : ''}`);
    this.name = 'RecoverySlotError';
    this.code = code;
  }
}

export function isRecoverySlotError(error: unknown): error is RecoverySlotError {
  return error instanceof RecoverySlotError;
}

/* ==================== slot shape ==================== */

export interface RecoverySlot {
  version: number;
  magic: string;
  /** 32 bytes, stored in clear (spec §4.3). */
  salt: Uint8Array;
  /** 12 bytes AES-256-CTR nonce. */
  nonce: Uint8Array;
  /** 72 bytes: "MFZREC01" || ciphertext(64). */
  sealed: Uint8Array;
  /** 16 lowercase hex characters, derived from `sealed` before the tag. */
  keyId: string;
  /** 32 bytes HMAC-SHA256 over AAD || sealed || keyId. */
  tag: Uint8Array;
  /** Single mod-37 value over the 40 printed characters (spec §3.2/§4.3). */
  checkMod37: number;
  /** ISO-8601 creation stamp. */
  createdAt: string;
  /** ISO-8601 rotation stamp, or null. */
  rotatedAt: string | null;
  /** Decision 2: annual check reminder is opt-in and off by default. */
  reminderOptIn: boolean;
}

/** Input for sealing; every optional field has a production default. */
export interface SealRecoveryKeyInput {
  /** The printed key (normalized inside); its mod-37 checks must all pass. */
  key: string;
  /** The existing KeyRing, 64 bytes, wrapped verbatim and NOT modified. */
  keyRing: Uint8Array;
  salt?: Uint8Array;
  nonce?: Uint8Array;
  /** Override for diagnostics/tests only — production must omit it (100,000). */
  rounds?: number;
  kdfOptions?: Pbkdf2EngineOptions;
  createdAt?: string;
  rotatedAt?: string | null;
  reminderOptIn?: boolean;
}

/** Derived material; the caller owns zeroization when using this directly. */
export interface RecoveryKeyMaterial {
  prk: Uint8Array;
  kek: Uint8Array;
  encKey: Uint8Array;
  macKey: Uint8Array;
}

/* ==================== HKDF-SHA256 (RFC 5869) ==================== */

async function hkdfSha256(
  ikm: Uint8Array,
  salt: Uint8Array,
  info: string,
  length: number
): Promise<Uint8Array> {
  if (!Number.isInteger(length) || length < 1 || length > 255 * 32) {
    throw new RecoverySlotError('kdf-failed', 'bad-hkdf-length');
  }
  // extract: PRK = HMAC-SHA256(salt, IKM)
  const prk = fromHex(await hmacSha256Reference(salt, ikm));
  try {
    // expand: T(i) = HMAC(PRK, T(i-1) || info || i)
    const infoBytes = new TextEncoder().encode(info);
    const okm = new Uint8Array(length);
    let offset = 0;
    let previous: Uint8Array = new Uint8Array(0);
    for (let i = 1; offset < length; i++) {
      const block = fromHex(
        await hmacSha256Reference(prk, concatBytes(previous, infoBytes, new Uint8Array([i])))
      );
      const take = Math.min(block.length, length - offset);
      okm.set(block.subarray(0, take), offset);
      offset += take;
      zeroize(previous);
      previous = block;
    }
    zeroize(previous);
    return okm;
  } finally {
    zeroize(prk);
  }
}

/* ==================== AES-256-CTR with a 12-byte nonce ==================== */

function counterBlock(nonce: Uint8Array): Uint8Array {
  if (!(nonce instanceof Uint8Array) || nonce.length !== RECOVERY_NONCE_BYTES) {
    throw new RecoverySlotError('slot-malformed', 'bad-nonce');
  }
  // 12-byte nonce || 32-bit big-endian block counter starting at 1
  const counter = new Uint8Array(16);
  counter.set(nonce, 0);
  counter[15] = 1;
  return counter;
}

function aesCtr(key: Uint8Array, nonce: Uint8Array, data: Uint8Array): Uint8Array {
  const ctr = new aesjs.ModeOfOperation.ctr(key, new aesjs.Counter(Array.from(counterBlock(nonce))));
  return new Uint8Array(ctr.encrypt(data));
}

/* ==================== key derivation ==================== */

/**
 * PRK -> KEK(64) split into (encKey, macKey). The caller must zeroize the result.
 * `rounds` defaults to the frozen 100,000; overriding it is a tests/diagnostics
 * affordance and is rejected for non-integers.
 */
export async function deriveRecoveryKeyMaterial(
  key: string,
  salt: Uint8Array,
  rounds: number = RECOVERY_PBKDF2_ROUNDS,
  kdfOptions?: Pbkdf2EngineOptions
): Promise<RecoveryKeyMaterial & { parsed: ParsedRecoveryKey }> {
  if (!(salt instanceof Uint8Array) || salt.length !== RECOVERY_SALT_BYTES) {
    throw new RecoverySlotError('slot-malformed', 'bad-salt');
  }
  if (!Number.isInteger(rounds) || rounds < 1) {
    throw new RecoverySlotError('kdf-failed', 'bad-rounds');
  }
  // Parsing first refuses a mistyped paper key before any KDF work (spec §3.2.3)
  const parsed = parseRecoveryKey(key);

  // The 40 characters are the IKM — never the original 20 bytes (spec §4.1).
  const ikm = new TextEncoder().encode(parsed.key);
  let prkHex: string;
  try {
    prkHex = await getPbkdf2Engine()(toHex(ikm), toHex(salt), rounds, 32, kdfOptions);
  } catch (error) {
    throw new RecoverySlotError('kdf-failed', error instanceof Error ? error.message : 'pbkdf2');
  } finally {
    zeroize(ikm);
  }
  const prk = fromHex(prkHex);
  if (prk.length !== 32) throw new RecoverySlotError('kdf-failed', 'bad-prk');

  const kek = await hkdfSha256(prk, salt, RECOVERY_HKDF_INFO, RECOVERY_KEK_BYTES);
  return {
    prk,
    kek,
    encKey: kek.slice(0, 32),
    macKey: kek.slice(32, 64),
    parsed,
  };
}

/* ==================== keyId + tag ==================== */

/** `keyId` of a sealed value: first 8 bytes of SHA-256(sealed), 16 hex characters. */
export async function recoverySlotKeyId(sealed: Uint8Array): Promise<string> {
  if (!(sealed instanceof Uint8Array)) throw new RecoverySlotError('slot-malformed', 'bad-sealed');
  const digest = fromHex(await sha256Reference(sealed));
  return toHex(digest.subarray(0, RECOVERY_KEY_ID_BYTES));
}

async function recoverySlotTag(
  macKey: Uint8Array,
  sealed: Uint8Array,
  keyId: string
): Promise<Uint8Array> {
  const keyIdBytes = fromHex(keyId);
  return fromHex(
    await hmacSha256Reference(macKey, concatBytes(AAD_BYTES, sealed, keyIdBytes))
  );
}

/* ==================== seal / open ==================== */

/**
 * Wrap the existing KeyRing into a recovery slot. The KeyRing is copied first and
 * the copy is zeroized, so the caller's material is never modified.
 */
export async function sealRecoveryKey(input: SealRecoveryKeyInput): Promise<RecoverySlot> {
  const keyRing = input.keyRing;
  if (!(keyRing instanceof Uint8Array) || keyRing.length !== RECOVERY_KEY_RING_BYTES) {
    throw new RecoverySlotError('key-ring-invalid', `expected ${RECOVERY_KEY_RING_BYTES} bytes`);
  }
  const salt = input.salt ?? (await randomBytes(RECOVERY_SALT_BYTES));
  if (!(salt instanceof Uint8Array) || salt.length !== RECOVERY_SALT_BYTES) {
    throw new RecoverySlotError('slot-malformed', 'bad-salt');
  }
  const nonce = input.nonce ?? (await randomBytes(RECOVERY_NONCE_BYTES));
  if (!(nonce instanceof Uint8Array) || nonce.length !== RECOVERY_NONCE_BYTES) {
    throw new RecoverySlotError('slot-malformed', 'bad-nonce');
  }

  const material = await deriveRecoveryKeyMaterial(
    input.key,
    salt,
    input.rounds ?? RECOVERY_PBKDF2_ROUNDS,
    input.kdfOptions
  );
  const plain = new Uint8Array(keyRing);
  try {
    const ciphertext = aesCtr(material.encKey, nonce, plain);
    if (ciphertext.length !== RECOVERY_KEY_RING_BYTES) {
      throw new RecoverySlotError('slot-malformed', 'bad-ciphertext-length');
    }
    const sealed = concatBytes(MAGIC_BYTES, ciphertext);
    const keyId = await recoverySlotKeyId(sealed); // before the MAC, by design
    const tag = await recoverySlotTag(material.macKey, sealed, keyId);
    return {
      version: RECOVERY_SLOT_VERSION,
      magic: RECOVERY_SLOT_MAGIC,
      salt: new Uint8Array(salt),
      nonce: new Uint8Array(nonce),
      sealed,
      keyId,
      tag,
      checkMod37: material.parsed.checkMod37,
      createdAt: input.createdAt ?? new Date().toISOString(),
      rotatedAt: input.rotatedAt ?? null,
      reminderOptIn: input.reminderOptIn ?? false,
    };
  } finally {
    zeroize(plain, material.prk, material.kek, material.encKey, material.macKey);
  }
}

/** Structural validation that never decrypts anything. */
export function assertRecoverySlotShape(slot: RecoverySlot): void {
  if (!slot || typeof slot !== 'object') throw new RecoverySlotError('slot-malformed', 'not-an-object');
  if (slot.version !== RECOVERY_SLOT_VERSION) {
    throw new RecoverySlotError('slot-malformed', `unsupported-version:${String(slot.version)}`);
  }
  if (slot.magic !== RECOVERY_SLOT_MAGIC) {
    throw new RecoverySlotError('slot-malformed', 'bad-magic-field');
  }
  if (!(slot.salt instanceof Uint8Array) || slot.salt.length !== RECOVERY_SALT_BYTES) {
    throw new RecoverySlotError('slot-malformed', 'bad-salt');
  }
  if (!(slot.nonce instanceof Uint8Array) || slot.nonce.length !== RECOVERY_NONCE_BYTES) {
    throw new RecoverySlotError('slot-malformed', 'bad-nonce');
  }
  if (!(slot.sealed instanceof Uint8Array) || slot.sealed.length !== RECOVERY_SEALED_BYTES) {
    throw new RecoverySlotError('slot-malformed', 'bad-sealed');
  }
  for (let i = 0; i < RECOVERY_MAGIC_BYTES; i++) {
    if (slot.sealed[i] !== MAGIC_BYTES[i]) {
      throw new RecoverySlotError('slot-malformed', 'bad-sealed-magic');
    }
  }
  if (typeof slot.keyId !== 'string' || !/^[0-9a-f]{16}$/.test(slot.keyId)) {
    throw new RecoverySlotError('slot-malformed', 'bad-key-id');
  }
  if (!(slot.tag instanceof Uint8Array) || slot.tag.length !== RECOVERY_TAG_BYTES) {
    throw new RecoverySlotError('slot-malformed', 'bad-tag');
  }
  if (!Number.isInteger(slot.checkMod37) || slot.checkMod37 < 0 || slot.checkMod37 > 36) {
    throw new RecoverySlotError('slot-malformed', 'bad-check');
  }
  if (typeof slot.createdAt !== 'string' || slot.createdAt.length === 0) {
    throw new RecoverySlotError('slot-malformed', 'bad-created-date');
  }
  if (slot.rotatedAt !== null && typeof slot.rotatedAt !== 'string') {
    throw new RecoverySlotError('slot-malformed', 'bad-rotated-date');
  }
  if (typeof slot.reminderOptIn !== 'boolean') {
    throw new RecoverySlotError('slot-malformed', 'bad-reminder-flag');
  }
}

/**
 * Unwrap the KeyRing from a slot. Order matters and is part of the contract:
 *   1. shape          2. key normalization + mod-37 checks (no crypto yet)
 *   3. keyId match (detects a tampered sealed value before any KDF)
 *   4. slot.checkMod37 pre-filter (refuses a key that belongs to another slot)
 *   5. KDF -> tag (constant-time) -> decrypt
 * Any failure throws; nothing partial is ever returned.
 */
export async function openRecoveryKey(
  slot: RecoverySlot,
  key: string,
  options: { rounds?: number; kdfOptions?: Pbkdf2EngineOptions } = {}
): Promise<Uint8Array> {
  assertRecoverySlotShape(slot);
  // parseRecoveryKey throws a RecoveryKeyError naming the bad group
  const parsed = parseRecoveryKey(key);

  const expectedKeyId = await recoverySlotKeyId(slot.sealed);
  const keyIdBytes = fromHex(slot.keyId);
  const expectedKeyIdBytes = fromHex(expectedKeyId);
  try {
    if (!timingSafeEqualBytes(keyIdBytes, expectedKeyIdBytes)) {
      throw new RecoverySlotError('key-id-mismatch');
    }
  } finally {
    zeroize(keyIdBytes, expectedKeyIdBytes);
  }

  if (parsed.checkMod37 !== slot.checkMod37) {
    throw new RecoverySlotError('slot-key-mismatch', 'this key does not belong to this slot');
  }

  const material = await deriveRecoveryKeyMaterial(
    key,
    slot.salt,
    options.rounds ?? RECOVERY_PBKDF2_ROUNDS,
    options.kdfOptions
  );
  let plain: Uint8Array | null = null;
  try {
    const expectedTag = await recoverySlotTag(material.macKey, slot.sealed, slot.keyId);
    try {
      if (!timingSafeEqualBytes(expectedTag, slot.tag)) {
        throw new RecoverySlotError('mac-failed');
      }
    } finally {
      zeroize(expectedTag);
    }
    const ciphertext = slot.sealed.subarray(RECOVERY_MAGIC_BYTES);
    plain = aesCtr(material.encKey, slot.nonce, ciphertext);
    if (plain.length !== RECOVERY_KEY_RING_BYTES) {
      throw new RecoverySlotError('plaintext-invalid', 'bad-length');
    }
    const result = new Uint8Array(plain);
    return result;
  } catch (error) {
    if (error instanceof RecoverySlotError) throw error;
    throw new RecoverySlotError('plaintext-invalid', error instanceof Error ? error.message : 'decrypt');
  } finally {
    zeroize(plain, material.prk, material.kek, material.encKey, material.macKey);
  }
}

/* ==================== serialization ==================== */

const SLOT_SEPARATOR = '|';

/**
 * One-line record for storage:
 * `MFZREC01|1|<b64 salt>|<b64 nonce>|<b64 sealed>|<keyId>|<b64 tag>|<check>|<createdAt>|<rotatedAt|->|<0|1>`
 */
export function serializeRecoverySlot(slot: RecoverySlot): string {
  assertRecoverySlotShape(slot);
  return [
    RECOVERY_SLOT_MAGIC,
    String(slot.version),
    toBase64(slot.salt),
    toBase64(slot.nonce),
    toBase64(slot.sealed),
    slot.keyId,
    toBase64(slot.tag),
    String(slot.checkMod37),
    slot.createdAt,
    slot.rotatedAt ?? '-',
    slot.reminderOptIn ? '1' : '0',
  ].join(SLOT_SEPARATOR);
}

/** Parse the one-line record; throws `RecoverySlotError` on anything malformed. */
export function parseRecoverySlot(text: string): RecoverySlot {
  if (typeof text !== 'string' || text.length === 0) {
    throw new RecoverySlotError('slot-malformed', 'empty');
  }
  const parts = text.split(SLOT_SEPARATOR);
  if (parts.length !== 11) {
    throw new RecoverySlotError('slot-malformed', `expected 11 fields, got ${parts.length}`);
  }
  const [magic, version, saltB64, nonceB64, sealedB64, keyId, tagB64, check, createdAt, rotatedAt, flag] =
    parts;
  if (magic !== RECOVERY_SLOT_MAGIC) throw new RecoverySlotError('slot-malformed', 'bad-magic');
  if (version !== String(RECOVERY_SLOT_VERSION)) {
    throw new RecoverySlotError('slot-malformed', `unsupported-version:${version}`);
  }
  const parseBase64 = (label: string, value: string): Uint8Array => {
    try {
      return fromBase64(value);
    } catch {
      throw new RecoverySlotError('slot-malformed', `bad-${label}`);
    }
  };
  const slot: RecoverySlot = {
    magic: RECOVERY_SLOT_MAGIC,
    version: RECOVERY_SLOT_VERSION,
    salt: parseBase64('salt', saltB64),
    nonce: parseBase64('nonce', nonceB64),
    sealed: parseBase64('sealed', sealedB64),
    keyId,
    tag: parseBase64('tag', tagB64),
    checkMod37: Number(check),
    createdAt,
    rotatedAt: rotatedAt === '-' ? null : rotatedAt,
    reminderOptIn: flag === '1',
  };
  if (flag !== '0' && flag !== '1') throw new RecoverySlotError('slot-malformed', 'bad-reminder-flag');
  assertRecoverySlotShape(slot); // lengths, magic bytes, hex keyId, check range, dates
  if (Number.isNaN(Date.parse(slot.createdAt))) {
    throw new RecoverySlotError('slot-malformed', 'bad-created-date');
  }
  if (slot.rotatedAt !== null && Number.isNaN(Date.parse(slot.rotatedAt))) {
    throw new RecoverySlotError('slot-malformed', 'bad-rotated-date');
  }
  return slot;
}

/** Re-export so callers can catch a bad paper key from a slot operation. */
export { isRecoveryKeyError };
