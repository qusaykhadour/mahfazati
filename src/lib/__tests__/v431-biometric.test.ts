// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import * as LocalAuthentication from 'expo-local-authentication';
import {
  biometricFirst,
  biometricSecurityLevel,
  checkBiometric,
  effectiveBiometricPreference,
  normalizeSupportedTypes,
  parseBiometricLevel,
} from '../security';

jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn(),
  isEnrolledAsync: jest.fn(),
  getEnrolledLevelAsync: jest.fn(),
  supportedAuthenticationTypesAsync: jest.fn(),
  authenticateAsync: jest.fn(),
  AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2, IRIS: 3 },
}));
jest.mock('../i18n/translate', () => ({ t: (key: string) => key }));
jest.mock('../crypt', () => ({}));
jest.mock('../profiles', () => ({}));
jest.mock('../user-lock', () => ({}));

const auth = LocalAuthentication as jest.Mocked<typeof LocalAuthentication>;

beforeEach(() => {
  jest.clearAllMocks();
  auth.hasHardwareAsync.mockResolvedValue(true);
  auth.isEnrolledAsync.mockResolvedValue(true);
  auth.getEnrolledLevelAsync.mockResolvedValue(3);
  auth.supportedAuthenticationTypesAsync.mockResolvedValue([
    LocalAuthentication.AuthenticationType.FINGERPRINT,
  ]);
  auth.authenticateAsync.mockResolvedValue({ success: true });
});

test('numeric Android SecurityLevel values are preserved (not stringified to NONE)', async () => {
  const cases: Array<[number, string]> = [
    [0, 'NONE'],
    [1, 'SECRET'],
    [2, 'BIOMETRIC_WEAK'],
    [3, 'BIOMETRIC_STRONG'],
  ];
  for (const [numeric, expected] of cases) {
    auth.getEnrolledLevelAsync.mockResolvedValueOnce(numeric);
    const status = await checkBiometric();
    expect(status.level).toBe(expected);
  }
  // Legacy named values and missing values also parse deterministically.
  expect(parseBiometricLevel('BIOMETRIC_WEAK')).toBe('BIOMETRIC_WEAK');
  expect(parseBiometricLevel('BIOMETRIC_STRONG')).toBe('BIOMETRIC_STRONG');
  expect(parseBiometricLevel('SECRET')).toBe('SECRET');
  expect(parseBiometricLevel(undefined)).toBe('NONE');
});

test('supportedTypes distinguishes FINGERPRINT and FACIAL_RECOGNITION', async () => {
  auth.supportedAuthenticationTypesAsync.mockResolvedValueOnce([
    LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION,
    LocalAuthentication.AuthenticationType.FINGERPRINT,
    LocalAuthentication.AuthenticationType.FINGERPRINT,
  ]);
  const status = await checkBiometric();
  expect(status.supportedTypes).toEqual([2, 1]);
  expect(normalizeSupportedTypes([1, 2, 2, 1])).toEqual(['FINGERPRINT', 'FACIAL_RECOGNITION']);
  expect(normalizeSupportedTypes(undefined)).toEqual([]);
});

test('labels, effective preference and icons follow the real modalities', async () => {
  auth.supportedAuthenticationTypesAsync.mockResolvedValue([
    LocalAuthentication.AuthenticationType.FINGERPRINT,
    LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION,
  ]);
  expect((await checkBiometric('face')).label).toBe('bio.face');
  expect((await checkBiometric('fingerprint')).label).toBe('bio.finger');
  expect((await checkBiometric('auto')).label).toBe('bio.either');

  const onlyFace = { supportedTypes: [2] };
  expect(effectiveBiometricPreference(onlyFace, 'fingerprint')).toBe('auto');
  expect(effectiveBiometricPreference(onlyFace, 'face')).toBe('face');
  expect(effectiveBiometricPreference({ supportedTypes: [] }, 'face')).toBe('auto');

  // A stale `face` preference must not force weak after face enrollment is removed.
  expect(
    biometricSecurityLevel({ level: 'BIOMETRIC_STRONG', supportedTypes: [1] }, 'face')
  ).toBe('strong');
  expect(
    biometricSecurityLevel({ level: 'BIOMETRIC_STRONG', supportedTypes: [1, 2] }, 'face')
  ).toBe('weak');
  await biometricFirst('unlock', () => true, 'BIOMETRIC_STRONG', 'face', [1]);
  expect(auth.authenticateAsync).toHaveBeenLastCalledWith(
    expect.objectContaining({ biometricsSecurityLevel: 'strong' })
  );
});

test.each([
  ['BIOMETRIC_STRONG' as const, 'auto' as const, 'strong', [1]],
  ['BIOMETRIC_STRONG' as const, 'fingerprint' as const, 'strong', [1]],
  ['BIOMETRIC_STRONG' as const, 'face' as const, 'weak', [1, 2]],
  ['BIOMETRIC_WEAK' as const, 'auto' as const, 'weak', [1]],
  ['BIOMETRIC_WEAK' as const, 'fingerprint' as const, 'weak', [1]],
])(
  'BiometricPrompt gets real class for level=%s preference=%s',
  async (level, preference, expectedSecurityLevel, supportedTypes) => {
    expect(
      await biometricFirst('unlock', () => true, level, preference, supportedTypes)
    ).toBe(true);
    expect(auth.authenticateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        disableDeviceFallback: true,
        biometricsSecurityLevel: expectedSecurityLevel,
      })
    );
  }
);

test('authentication failures retry only three times and pass the same prompt options', async () => {
  auth.authenticateAsync.mockResolvedValue({ success: false, error: 'authentication_failed' });
  expect(await biometricFirst('unlock', () => true, 'BIOMETRIC_WEAK', 'auto')).toBe(false);
  expect(auth.authenticateAsync).toHaveBeenCalledTimes(3);
  for (const [options] of auth.authenticateAsync.mock.calls) {
    expect(options).toMatchObject({
      promptMessage: 'unlock',
      disableDeviceFallback: true,
      biometricsSecurityLevel: 'weak',
    });
  }
});
