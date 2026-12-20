import { NEW_PIN_MIN_LENGTH } from '../pin/normalizePin';
/**
 * Recovery host glue — the only place the app hands a KeyRing to the paper-key UI
 * (WS-H2, v3.9.0)
 *
 * Two modules must agree before the recovery screens can be useful:
 *
 *  - the UI needs the *live* 64-byte Space KeyRing to wrap it (`spaceKeyRing`);
 *  - the forgot-PIN path gets a KeyRing back and must turn it into a working PIN.
 *
 * Both live here so neither screen, nor `settings.tsx`, nor `LockGate.tsx` ever
 * assembles key material itself. Rules enforced below:
 *
 *  1. **Never write keys.** `loadSpaceKeyRing` only reads `enc` + `mac` through the
 *     frozen `loadSpaceCryptoKeys` and concatenates them (enc ‖ mac = 64 bytes).
 *     Nothing here generates, rotates or persists a space key — the three frozen
 *     files stay untouched and are consumed through their public interfaces only.
 *
 *  2. **Fail closed on a foreign KeyRing.** `applyRecoveredSpaceKeyAndPin` compares
 *     the recovered ring with the one this device really stores. A mismatch (a
 *     paper key from another space, or a wiped store) throws `space-mismatch` and
 *     writes *nothing*: overwriting live keys would silently orphan every
 *     encrypted record. The PIN is only re-set after that comparison passes.
 *
 *  3. **The old PIN is not needed to replace it — that is the whole point.** When
 *     recovery succeeds the previous PIN is unknown by definition, so the record
 *     is cleared and re-written with the new PIN, keeping `pin-crypto`'s own
 *     write-then-read-back verification. No PIN, no KeyRing and no paper key is
 *     logged or returned by this module.
 */

import { loadSpaceCryptoKeys } from '../../db/sqlite-crypto';
import { ensureSpaceCryptoKeysGuarded } from '../../lib/key-read-guard';
import { committedEnvelope } from '../migration/envelopeMigration';
import { getCachedUnlockedKeys } from '../envelope/keyEnvelope';
import { clearPin, hasPinSet, setPin, validatePinFormat } from '../../lib/pin-access';

import { timingSafeEqualBytes } from './bytes';
import { RECOVERY_KEY_RING_BYTES } from './recovery-slot';

/** Half of a KeyRing: the AES-256 encryption key. */
const SPACE_KEY_BYTES = 32;

export type RecoveryHostErrorCode =
  /** The recovered ring is not 64 bytes. */
  | 'key-ring-invalid'
  /** The new PIN is not 4–6 digits. */
  | 'pin-invalid'
  /** This device has no space keys at all (SecureStore empty / unreadable). */
  | 'space-keys-unavailable'
  /** The recovered ring is valid but belongs to a different space — nothing written. */
  | 'space-mismatch'
  /** Writing the new PIN failed; the store refused it or did not read it back. */
  | 'pin-write-failed';

/** A refused host operation. Carries the reason only. */
export class RecoveryHostError extends Error {
  readonly code: RecoveryHostErrorCode;

  constructor(code: RecoveryHostErrorCode, detail = '') {
    super(detail ? `recovery-host:${code}:${detail}` : `recovery-host:${code}`);
    this.name = 'RecoveryHostError';
    this.code = code;
  }
}

export function isRecoveryHostError(error: unknown): error is RecoveryHostError {
  return error instanceof RecoveryHostError;
}

/**
 * The 64-byte Space KeyRing of `spaceId`: `enc` (32) ‖ `mac` (32).
 *
 * Read-only. Throws `space-keys-unavailable` when this device cannot produce the
 * keys, and never invents a replacement (fail closed, per the project rules).
 */
export async function loadSpaceKeyRing(spaceId: string): Promise<Uint8Array> {
  let keys;
  try {
    keys = await loadSpaceCryptoKeys(spaceId);
  } catch {
    throw new RecoveryHostError('space-keys-unavailable', spaceId);
  }
  if (
    !(keys.enc instanceof Uint8Array) ||
    !(keys.mac instanceof Uint8Array) ||
    keys.enc.length !== SPACE_KEY_BYTES ||
    keys.mac.length !== SPACE_KEY_BYTES
  ) {
    throw new RecoveryHostError('space-keys-unavailable', 'unexpected-key-size');
  }
  const ring = new Uint8Array(RECOVERY_KEY_RING_BYTES);
  ring.set(keys.enc, 0);
  ring.set(keys.mac, SPACE_KEY_BYTES);
  return ring;
}

/**
 * 🔒 v3.9.3 — الـ`KeyRing` الجاهز لإنشاء مفتاح طوارئ، مع **تهيئة** مفاتيح المساحة
 * إن لم تكن موجودة بعد.
 *
 * العطل الميداني: على تثبيت جديد (بلا أي حركة تُنشئ التشفير) لم تكن مفاتيح المساحة
 * قد وُلّدت بعد، فـ`loadSpaceKeyRing` يرمي `space-keys-unavailable` وتظهر الرسالة
 * «تعذّر قراءة مفتاح المساحة من مخزن الجهاز» قبل أي بوابة PIN — فلا يمكن إنشاء
 * مفتاح طوارئ أبداً على جهاز جديد (رصدته ٣ شخصيات: ar-tablet-light، ar-phone-dark،
 * en-phone-dark).
 *
 * التهيئة تستعمل `ensureSpaceCryptoKeysGuarded` بعد التحقق من حالة المغلّف.
 * تعيد المفاتيح الموجودة وتمنع الإنشاء إذا كانت القراءة ناقصة أو متعذرة.
 *
 * تبقى `loadSpaceKeyRing` كما هي (قراءة صارمة تفشل بصمت) للمسارات التي يجب ألا
 * تولّد شيئاً — مقارنة مفتاح مستعاد، واختبار الورقة.
 */
export async function ensureSpaceKeyRing(spaceId: string): Promise<Uint8Array> {
  if (typeof spaceId !== 'string' || !spaceId.trim()) {
    throw new RecoveryHostError('space-keys-unavailable', 'empty-space-id');
  }
  let keys;
  try {
    const committed = await committedEnvelope(spaceId);
    if (committed) {
      keys = getCachedUnlockedKeys(spaceId);
      if (!keys || keys.keyId !== committed.envelope?.kid) throw Error('envelope-locked');
    } else {
      keys = await ensureSpaceCryptoKeysGuarded(spaceId);
    }
  } catch {
    throw new RecoveryHostError('space-keys-unavailable', spaceId);
  }
  if (
    !(keys.enc instanceof Uint8Array) ||
    !(keys.mac instanceof Uint8Array) ||
    keys.enc.length !== SPACE_KEY_BYTES ||
    keys.mac.length !== SPACE_KEY_BYTES
  ) {
    throw new RecoveryHostError('space-keys-unavailable', 'unexpected-key-size');
  }
  const ring = new Uint8Array(RECOVERY_KEY_RING_BYTES);
  ring.set(keys.enc, 0);
  ring.set(keys.mac, SPACE_KEY_BYTES);
  return ring;
}

/**
 * Turn a recovered KeyRing plus a chosen PIN into a usable lock.
 *
 * Steps, in this order and with no shortcuts:
 *  1. the ring must be exactly 64 bytes and the PIN must match the frozen format;
 *  2. the ring must equal this device's stored space keys (else `space-mismatch`,
 *     nothing written);
 *  3. the previous PIN record is cleared and the new PIN is written through
 *     `pin-crypto`, which verifies its own write by reading it back.
 *
 * `keyRing` is the caller's buffer: it is compared byte-wise and deliberately not
 * zeroized here, because the host may keep it as the active space key.
 */
export async function applyRecoveredSpaceKeyAndPin(
  spaceId: string,
  keyRing: Uint8Array,
  newPin: string
): Promise<void> {
  if (!(keyRing instanceof Uint8Array) || keyRing.length !== RECOVERY_KEY_RING_BYTES) {
    throw new RecoveryHostError('key-ring-invalid', `expected ${RECOVERY_KEY_RING_BYTES} bytes`);
  }
  if (newPin.length < NEW_PIN_MIN_LENGTH || !validatePinFormat(newPin)) {
    throw new RecoveryHostError('pin-invalid');
  }

  const stored = await loadSpaceKeyRing(spaceId);
  if (!timingSafeEqualBytes(stored, keyRing)) {
    // The paper belongs to another space or the store was wiped: refuse, write nothing.
    throw new RecoveryHostError('space-mismatch', spaceId);
  }

  try {
    if (await hasPinSet()) await clearPin();
    await setPin(newPin);
  } catch {
    throw new RecoveryHostError('pin-write-failed');
  }
}

/** Does this device already carry a PIN we can gate recovery actions with? */
export async function hasRecoveryGatePin(): Promise<boolean> {
  try {
    return await hasPinSet();
  } catch {
    return false;
  }
}
