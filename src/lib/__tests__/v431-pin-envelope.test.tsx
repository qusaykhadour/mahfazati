// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { flags } from '../../core/flags';
import {
  changePinMigration,
  getDefaultEnvelopeStateStore,
  removePinMigration,
} from '../../security/migration/envelopeMigration';
import { verifyPin } from '../pin-access';
import {
  syncPinEnvelopeAfterChange,
  unwrapPinEnvelopeBeforeRemoval,
} from '../../components/PINSetupModal';

jest.mock('react-native', () => ({
  Keyboard: { dismiss: jest.fn() },
  Pressable: () => null,
  View: () => null,
  StyleSheet: { create: (styles: unknown) => styles },
}));
jest.mock('../../components/KeyboardScrollView', () => ({ KeyboardActions: () => null }));
jest.mock('../../components/AppIcon', () => ({ AppIcon: () => null }));
jest.mock('../../components/AppModal', () => ({ Modal: () => null }));
jest.mock('../../components/AppText', () => ({ Text: () => null }));
jest.mock('../../components/AppKeyboardContainer', () => ({ AppKeyboardContainer: () => null }));
jest.mock('../../components/ui', () => ({
  Btn: () => null,
  Field: () => null,
  useAppLayout: () => ({ rowStyle: {}, textStyle: {} }),
  useTheme: () => ({}),
}));
jest.mock('../i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
jest.mock('../app-state-close', () => ({ useCloseOnAppStateLoss: jest.fn() }));
jest.mock('../pin-access', () => ({
  PIN_MAX_LENGTH: 6,
  changePin: jest.fn(),
  clearPin: jest.fn(),
  removeVerifiedPin: jest.fn(),
  setPin: jest.fn(),
  validatePinFormat: () => true,
  verifyPin: jest.fn(),
}));
jest.mock('../../security/pin/normalizePin', () => ({
  NEW_PIN_MIN_LENGTH: 6,
  normalizeDigits: (value: string) => value,
}));
jest.mock('../../security/migration/envelopeMigration', () => ({
  changePinMigration: jest.fn(),
  getDefaultEnvelopeStateStore: jest.fn(),
  removePinMigration: jest.fn(),
}));
jest.mock('../storage', () => ({ getProfileScope: () => 'space' }));

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string =>
  readFileSync(join(ROOT, relativePath), 'utf8');

let store: { get: jest.Mock };

beforeEach(() => {
  jest.clearAllMocks();
  (flags as { keyEnvelopeV1: boolean }).keyEnvelopeV1 = true;
  store = { get: jest.fn() };
  (getDefaultEnvelopeStateStore as jest.Mock).mockReturnValue(store);
  (changePinMigration as jest.Mock).mockResolvedValue(undefined);
  (removePinMigration as jest.Mock).mockResolvedValue('S0_LEGACY');
  (verifyPin as jest.Mock).mockResolvedValue(true);
});

test('changing PIN re-wraps only a committed envelope with the old/new PIN pair', async () => {
  store.get.mockResolvedValue({ state: 'S3_COMMITTED' });
  await syncPinEnvelopeAfterChange('123456', '654321');
  expect(changePinMigration).toHaveBeenCalledWith(store, 'space', '123456', '654321');

  store.get.mockResolvedValue({ state: 'S0_LEGACY' });
  await syncPinEnvelopeAfterChange('123456', '654321');
  expect(changePinMigration).toHaveBeenCalledTimes(1);
});

test('a failed re-wrap propagates so the modal can offer immediate retry', async () => {
  store.get.mockResolvedValue({ state: 'S3_COMMITTED' });
  (changePinMigration as jest.Mock).mockRejectedValueOnce(new Error('envelope-failed'));
  await expect(syncPinEnvelopeAfterChange('123456', '654321')).rejects.toThrow(
    'envelope-failed'
  );

  store.get.mockRejectedValueOnce(new Error('store-failed'));
  await expect(syncPinEnvelopeAfterChange('123456', '654321')).rejects.toThrow('store-failed');
});

test('removing PIN unwraps S3 first, after a real PIN verification', async () => {
  store.get.mockResolvedValue({ state: 'S3_COMMITTED' });
  await expect(unwrapPinEnvelopeBeforeRemoval('123456')).resolves.toBe(true);
  expect(verifyPin).toHaveBeenCalledWith('123456');
  expect(removePinMigration).toHaveBeenCalledWith(store, 'space', '123456');
});

test('removing PIN never unwraps with a wrong PIN or on unwrap failure', async () => {
  store.get.mockResolvedValue({ state: 'S3_COMMITTED' });
  (verifyPin as jest.Mock).mockResolvedValueOnce(false);
  await expect(unwrapPinEnvelopeBeforeRemoval('000000')).rejects.toThrow('pin-wrong');
  expect(removePinMigration).not.toHaveBeenCalled();

  (verifyPin as jest.Mock).mockResolvedValue(true);
  (removePinMigration as jest.Mock).mockRejectedValueOnce(new Error('unwrap-failed'));
  await expect(unwrapPinEnvelopeBeforeRemoval('123456')).rejects.toThrow('unwrap-failed');
});

test('non-committed envelopes are left to the existing PIN-removal path', async () => {
  store.get.mockResolvedValue({ state: 'S1_STAGED' });
  await expect(unwrapPinEnvelopeBeforeRemoval('123456')).resolves.toBe(false);
  expect(verifyPin).not.toHaveBeenCalled();
  expect(removePinMigration).not.toHaveBeenCalled();

  const callsBeforeFlagsOff = store.get.mock.calls.length;
  (flags as { keyEnvelopeV1: boolean }).keyEnvelopeV1 = false;
  await expect(unwrapPinEnvelopeBeforeRemoval('123456')).resolves.toBe(false);
  expect(store.get).toHaveBeenCalledTimes(callsBeforeFlagsOff);
});

test('the modal exposes the dedicated envelope error and retry button', () => {
  const modal = readSource('src/components/PINSetupModal.tsx');
  expect(modal).toContain("t('security.pin.envelopeUpdateFailed')");
  expect(modal).toContain("t('security.pin.envelopeRetry')");
  expect(modal).toContain("t('security.pin.removeEnvelopeFailed')");
  expect(modal).toContain('retryEnvelope');
  expect(modal).toContain('unwrapPinEnvelopeBeforeRemoval');
  expect(modal.indexOf('await clearPin()')).toBeGreaterThan(
    modal.indexOf('unwrapPinEnvelopeBeforeRemoval(current)')
  );
});
