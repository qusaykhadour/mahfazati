import * as LocalAuthentication from 'expo-local-authentication';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { decryptText, isEncryptedPayload } from './crypt';
import { userLockForSpace } from './user-lock';
import type { Settings } from './types';
import { profileDataKey } from './profiles';
import { t as translate } from './i18n/translate';

/** مدة الغياب قبل القفل التلقائي: ربع ساعة */
export const AUTO_LOCK_MS = 15 * 60 * 1000;

export interface BiometricStatus {
  available: boolean;
  enrolled: boolean;
  /** اسم الطريقة: بصمة/وجه — للنص بالمشروع */
  label: string;
}

export async function checkBiometric(): Promise<BiometricStatus> {
  try {
    const [hasHardware, enrolled, methods] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ]);
    const hasFace = methods.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
    const hasIris = methods.includes(LocalAuthentication.AuthenticationType.IRIS);
    const label = hasFace || hasIris ? translate('bio.face') : translate('bio.finger');
    return { available: hasHardware, enrolled, label };
  } catch {
    return { available: false, enrolled: false, label: translate('bio.finger') };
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

/** Only authentication failures are retried. Cancellation, timeout and missing hardware use the PIN. */
export async function biometricFirst(promptMessage:string, active:()=>boolean) {
  for (let attempt=0;attempt<3 && active();attempt++) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        LocalAuthentication.authenticateAsync({
          promptMessage, cancelLabel:translate('common.cancel'), disableDeviceFallback:true,
        }),
        new Promise<null>(resolve=>{timer=setTimeout(()=>resolve(null),20000);}),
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
