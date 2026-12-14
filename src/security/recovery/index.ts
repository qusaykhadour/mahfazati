/**
 * Public surface of `src/security/recovery` — WS-G (v3.9.0)
 *
 * The only module the rest of the app may import. Everything here works offline,
 * has no new dependency, and never touches the three frozen crypto files
 * (`src/lib/crypt.ts`, `src/lib/pin-crypto.ts`, `src/db/sqlite-crypto.ts`).
 *
 * Deliberate non-goals (docs/09-recovery-key.md §6/§7): no QR and no camera
 * (decision 3), no biometric gate inside these functions (decision 4 lives in the
 * UI/PIN layer), no server, no sync, no developer recovery.
 */

/* Paper key: encoding, normalization, checks */
export {
  CROCKFORD_ALPHABET,
  RECOVERY_DATA_CHARS,
  RECOVERY_GROUPS,
  RECOVERY_GROUP_SIZE,
  RECOVERY_PRINTED_CHARS,
  crockfordChar,
  crockfordValue,
  decodeDataChars,
  encodeDataChars,
  isExcludedU,
  normalizeRecoveryInput,
  normalizeToGroups,
} from './base32-crockford';

export {
  GROUP_CHECK_CHARS,
  GROUP_DATA_CHARS,
  MAX_REPRESENTABLE_CHECK,
  MOD37,
  globalMod37,
  groupCheckChar,
  groupCheckValue,
  tryGroupChecks,
  verifyPrintedGroups,
  type GroupVerification,
} from './mod37';

export {
  RECOVERY_ENTROPY_BYTES,
  RECOVERY_GENERATION_MAX_ATTEMPTS,
  RecoveryKeyError,
  checkRecoveryKeyPrefix,
  formatRecoveryKey,
  generateRecoveryKey,
  isRecoveryKeyError,
  parseRecoveryKey,
  type GeneratedRecoveryKey,
  type ParsedRecoveryKey,
  type RecoveryKeyErrorCode,
  type RecoveryKeyPrefixCheck,
} from './recovery-key';

export {
  RECOVERY_HKDF_INFO,
  RECOVERY_KEY_ID_BYTES,
  RECOVERY_KEY_RING_BYTES,
  RECOVERY_KEK_BYTES,
  RECOVERY_NONCE_BYTES,
  RECOVERY_PBKDF2_ROUNDS,
  RECOVERY_SALT_BYTES,
  RECOVERY_SEALED_BYTES,
  RECOVERY_SLOT_AAD,
  RECOVERY_SLOT_MAGIC,
  RECOVERY_SLOT_VERSION,
  RECOVERY_TAG_BYTES,
  RecoverySlotError,
  assertRecoverySlotShape,
  deriveRecoveryKeyMaterial,
  isRecoverySlotError,
  openRecoveryKey,
  parseRecoverySlot,
  recoverySlotKeyId,
  sealRecoveryKey,
  serializeRecoverySlot,
  type RecoveryKeyMaterial,
  type RecoverySlot,
  type RecoverySlotErrorCode,
  type SealRecoveryKeyInput,
} from './recovery-slot';

/* Atomic per-space storage of the slot (expo-secure-store) — WS-G2 */
export {
  RECOVERY_META_KEY_SUFFIX,
  RECOVERY_SLOT_KEY_SUFFIX,
  RecoveryStoreError,
  isRecoveryStoreError,
  loadRecoverySlotMetadata,
  provisionRecoveryKey,
  recoverKeyRingWithRecoveryKey,
  recoveryStorageKeyNames,
  revokeRecoveryKey,
  rotateRecoveryKey,
  setAnnualReminderEnabled,
  hasRecoveryKey,
  type PinVerifier,
  type ProvisionedRecoveryKey,
  type RecoverySlotMetadata,
  type RecoveryStorageKeyNames,
  type RecoveryStoreErrorCode,
} from './recovery-store';

/* Byte helpers are exported because the UI layer needs base64/hex for the slot record */
export {
  concatBytes,
  fromBase64,
  fromHex,
  timingSafeEqualBytes,
  toBase64,
  toHex,
  zeroize,
} from './bytes';

export {
  __resetRandomBytesForTests,
  __setRandomBytesForTests,
  randomBytes,
  type RandomBytesFn,
} from './random';

/* Flow policy: the PIN-only gate and the opt-in annual reminder - WS-H2 */
export {
  RECOVERY_CHALLENGE_GROUP_COUNT,
  RECOVERY_CHALLENGE_GROUP_SIZE,
  RECOVERY_REMINDER_DAYS,
  RECOVERY_REMINDER_MS,
  RecoveryFlowError,
  formatGroupNumbers,
  isRecoveryFlowError,
  pickRecoveryChallengeGroups,
  recoveryReminderDue,
  recoveryReminderState,
  runPinGatedRecoveryAction,
  verifyRecoveryChallenge,
  type PinGatedRecoveryAction,
  type RecoveryChallengeResult,
  type RecoveryFlowErrorCode,
  type RecoveryGatedAction,
  type RecoveryPinVerifier,
  type RecoveryReminderMetadata,
  type RecoveryReminderState,
} from './recovery-flow';

/* Host glue: the live Space KeyRing and the new-PIN hand-off - WS-H2 */
export {
  RecoveryHostError,
  applyRecoveredSpaceKeyAndPin,
  ensureSpaceKeyRing,
  hasRecoveryGatePin,
  isRecoveryHostError,
  loadSpaceKeyRing,
  type RecoveryHostErrorCode,
} from './recovery-host';
