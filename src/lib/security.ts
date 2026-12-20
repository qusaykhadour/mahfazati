import * as LocalAuthentication from 'expo-local-authentication';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { decryptText, isEncryptedPayload } from './crypt';
import { userLockForSpace } from './user-lock';
import type { Settings } from './types';
import { profileDataKey } from './profiles';
import { t as translate } from './i18n/translate';
import {
  biometricLabelKey,
  biometricSecurityLevel,
  parseBiometricLevel,
  type BiometricPreference,
  type BiometricStatus,
} from './biometric';

export * from './biometric';

/** مدة الغياب قبل القفل التلقائي: ربع ساعة */
export const AUTO_LOCK_MS = 15 * 60 * 1000;

/**
 * Probe the device's real biometric capability.
 *
 * `getEnrolledLevelAsync()` returns the numeric Android `SecurityLevel`
 * (0=NONE, 1=SECRET, 2=BIOMETRIC_WEAK, 3=BIOMETRIC_STRONG); treating it as a
 * string silently downgraded every enrolled device to NONE. The pure parser
 * accepts both numeric and legacy named values.
 */
export async function checkBiometric(
  preference: BiometricPreference = 'auto'
): Promise<BiometricStatus> {
  try {
    const levelPromise =
      typeof LocalAuthentication.getEnrolledLevelAsync === 'function'
        ? LocalAuthentication.getEnrolledLevelAsync().catch(() => 0)
        : Promise.resolve(0);
    const [hasHardware, enrolled, rawMethods, rawLevel] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
      levelPromise,
    ]);
    // Keep the raw AuthenticationType numbers (1=fingerprint, 2=face); the
    // pure helpers accept both numbers and names and never confuse the two.
    const supportedTypes = Array.from(
      new Set(
        (Array.isArray(rawMethods) ? rawMethods : []).filter(
          (type) => type === 1 || type === 2
        )
      )
    );
    const level = parseBiometricLevel(rawLevel);
    const label = translate(biometricLabelKey({ supportedTypes }, preference));
    return { available: hasHardware === true, enrolled: enrolled === true, label, level, supportedTypes };
  } catch {
    return {
      available: false,
      enrolled: false,
      label: translate('bio.finger'),
      level: 'NONE',
      supportedTypes: [],
    };
  }
}

/**
 * هل القفل مفعّل على شخصية معيّنة؟ تُقرأ من مخزون الشخصية نفسها (وليس من الحالة الحالية).
 * تُستدعى قبل تبديل الشخصية: الشخصية الهدف قد تكون محمية بقفل حتى لو الحالية ليست كذلك.
 *
 * Fail-Safe إجباري: أي خطأ أو مخزون تالف أو حمولة مشفّرة لا يمكن فكها ⇒ true،
 * أي أن شخصية غير قابلة للقراءة لا تستطيع أبداً تجاوز القفل.
 */
export async function getProfileLockEnabled(profileId: string): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(profileDataKey(profileId, 'db.v2'));
    if (!raw) return true; // لا مخزون = لا نستطيع إثبات أن القفل مطفأ ⇒ نتحوّط
    const text = isEncryptedPayload(raw) ? await decryptText(raw) : raw;
    const parsed = JSON.parse(text) as { settings?: { lockEnabled?: unknown } } | null;
    return (await userLockForSpace(profileId,(parsed?.settings ?? {}) as Settings)).policy.lockEnabled;
  } catch {
    return true;
  }
}

export async function authenticate(promptLabel: string): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: promptLabel,
      cancelLabel: translate('common.cancel'),
      disableDeviceFallback: false,
    });
    return result.success;
  } catch {
    return false;
  }
}

/**
 * Only authentication failures are retried. Cancellation, timeout and missing
 * hardware use the app PIN.
 *
 * For `BIOMETRIC_WEAK` (e.g. Redmi Pad 2 2D face) or an explicit face
 * preference we allow Android's weak biometric class, but keep
 * `disableDeviceFallback: true`: the app's own PIN is the only fallback and the
 * device passcode can never bypass the app lock. Strong devices request the
 * strong class explicitly instead of relying on the platform default.
 */
export async function biometricFirst(
  promptMessage: string,
  active: () => boolean,
  level: BiometricStatus['level'] = 'BIOMETRIC_STRONG',
  preference: BiometricPreference = 'auto',
  supportedTypes: readonly unknown[] = []
) {
  for (let attempt = 0; attempt < 3 && active(); attempt++) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        LocalAuthentication.authenticateAsync({
          promptMessage,
          cancelLabel: translate('common.cancel'),
          disableDeviceFallback: true,
          biometricsSecurityLevel: biometricSecurityLevel({ level, supportedTypes }, preference),
        }),
        new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), 20000); }),
      ]);
      if (!result) {
        void LocalAuthentication.cancelAuthenticate().catch(()=>undefined);
        return false;
      }
      if (!active()) return false;
      if (result.success) return true;
      if (result.error !== 'authentication_failed') return false;
    } catch { return false; }
    finally { if (timer !== undefined) clearTimeout(timer); }
    if (attempt < 2) await new Promise<void>(resolve=>setTimeout(resolve,300));
  }
  return false;
}
