import * as LocalAuthentication from 'expo-local-authentication';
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
