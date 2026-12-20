// Copyright © 2026 Qusay Khadour. All Rights Reserved.

/**
 * Pure biometric capability and preference helpers.
 *
 * Kept free of Expo/React Native imports so settings migration, lock logic and
 * unit tests can share the same honest classification (numeric SecurityLevel
 * values included) without loading a native module.
 */

export type BiometricLevel = 'NONE' | 'SECRET' | 'BIOMETRIC_WEAK' | 'BIOMETRIC_STRONG';

/** The two authentication types this app can offer a preference for. */
export type BiometricMethod = 'FINGERPRINT' | 'FACIAL_RECOGNITION';

export type BiometricPreference = 'auto' | 'fingerprint' | 'face';

export interface BiometricStatus {
  available: boolean;
  enrolled: boolean;
  /** Localized name used by the lock screen, e.g. «وجهك» or «بصمة إصبعك». */
  label: string;
  level: BiometricLevel;
  /**
   * Raw `AuthenticationType` values returned by expo-local-authentication:
   * 1 = FINGERPRINT, 2 = FACIAL_RECOGNITION. The pure helpers below accept
   * both these numbers and their names so persisted/legacy callers stay safe.
   */
  supportedTypes: number[];
}

export const BIOMETRIC_PREFERENCES: readonly BiometricPreference[] = [
  'auto',
  'fingerprint',
  'face',
];

/** Unknown/corrupt values fail closed to the system-driven preference. */
export function normalizeBiometricPreference(value: unknown): BiometricPreference {
  return value === 'fingerprint' || value === 'face' ? value : 'auto';
}

/**
 * `expo-local-authentication` returns numeric `SecurityLevel` values:
 * 0 = NONE, 1 = SECRET, 2 = BIOMETRIC_WEAK, 3 = BIOMETRIC_STRONG.
 * Older builds also accepted named values; both spellings are understood here.
 */
export function parseBiometricLevel(value: unknown): BiometricLevel {
  if (value === 3 || value === '3') return 'BIOMETRIC_STRONG';
  if (value === 2 || value === '2') return 'BIOMETRIC_WEAK';
  if (value === 1 || value === '1') return 'SECRET';
  if (typeof value === 'string') {
    const normalized = value.trim().toUpperCase();
    if (normalized === 'BIOMETRIC_STRONG' || normalized === 'STRONG') return 'BIOMETRIC_STRONG';
    if (normalized === 'BIOMETRIC_WEAK' || normalized === 'WEAK' || normalized === 'BIOMETRIC') {
      return 'BIOMETRIC_WEAK';
    }
    if (normalized === 'SECRET') return 'SECRET';
  }
  return 'NONE';
}

/** Normalize `AuthenticationType[]` (1 = fingerprint, 2 = face) without duplicates. */
export function normalizeSupportedTypes(
  values: readonly unknown[] | null | undefined
): BiometricMethod[] {
  const result: BiometricMethod[] = [];
  for (const value of values ?? []) {
    const name = typeof value === 'string' ? value.trim().toUpperCase() : '';
    const isFingerprint = value === 1 || value === '1' || name === 'FINGERPRINT';
    const isFace = value === 2 || value === '2' || name === 'FACIAL_RECOGNITION';
    if (isFingerprint && !result.includes('FINGERPRINT')) result.push('FINGERPRINT');
    if (isFace && !result.includes('FACIAL_RECOGNITION')) result.push('FACIAL_RECOGNITION');
  }
  return result;
}

export function biometricPrefersFace(
  status: { supportedTypes: readonly unknown[] }
): boolean {
  return normalizeSupportedTypes(status.supportedTypes).includes('FACIAL_RECOGNITION');
}

export function biometricPrefersFingerprint(
  status: { supportedTypes: readonly unknown[] }
): boolean {
  return normalizeSupportedTypes(status.supportedTypes).includes('FINGERPRINT');
}

/**
 * A saved preference is only honored while that modality is actually supported.
 * A face preference on a sensor that later lost face enrollment therefore falls
 * back to the system-driven default instead of pretending the method exists.
 */
export function effectiveBiometricPreference(
  status: { supportedTypes: readonly unknown[] },
  preference: unknown
): BiometricPreference {
  const normalized = normalizeBiometricPreference(preference);
  if (normalized === 'face' && biometricPrefersFace(status)) return 'face';
  if (normalized === 'fingerprint' && biometricPrefersFingerprint(status)) return 'fingerprint';
  return 'auto';
}

/** Translation key for the name shown on lock buttons and waiting/failure copy. */
export function biometricLabelKey(
  status: { supportedTypes: readonly unknown[] },
  preference: unknown
): string {
  const effective = effectiveBiometricPreference(status, preference);
  if (effective === 'face') return 'bio.face';
  if (effective === 'fingerprint') return 'bio.finger';
  const face = biometricPrefersFace(status);
  const fingerprint = biometricPrefersFingerprint(status);
  if (face && fingerprint) return 'bio.either';
  return face ? 'bio.face' : 'bio.finger';
}

/** Icon name matching the chosen modality (lock UI uses the face icon for face-only devices). */
export function biometricIconName(
  status: { supportedTypes: readonly unknown[] },
  preference: unknown
): 'fingerprint' | 'scan-face' {
  const effective = effectiveBiometricPreference(status, preference);
  if (effective === 'face') return 'scan-face';
  if (
    effective === 'auto' &&
    biometricPrefersFace(status) &&
    !biometricPrefersFingerprint(status)
  ) {
    return 'scan-face';
  }
  return 'fingerprint';
}

/**
 * Android BiometricPrompt security class:
 * - weak is required for BIOMETRIC_WEAK (e.g. Redmi Pad 2 2D face) and when
 *   the effective preference is face after checking the currently supported
 *   modalities (Android classes face as weak on many devices, even when a
 *   strong fingerprint is also enrolled). A stale `face` preference must not
 *   force weak when face enrollment was removed from system settings;
 * - otherwise request the strong class.
 */
export function biometricSecurityLevel(
  status: Pick<BiometricStatus, 'level'> & { supportedTypes: readonly unknown[] },
  preference: unknown
): 'weak' | 'strong' {
  return effectiveBiometricPreference(status, preference) === 'face' ||
    status.level === 'BIOMETRIC_WEAK'
    ? 'weak'
    : 'strong';
}
