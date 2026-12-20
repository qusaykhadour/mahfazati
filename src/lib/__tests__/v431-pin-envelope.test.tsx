// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { flags } from '../../core/flags';
import {
  getDefaultEnvelopeStateStore,
  removePinMigration,
} from '../../security/migration/envelopeMigration';
import { verifyPin } from '../pin-access';
import {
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
  resumePinChange: jest.fn(),
  ensurePinReady: jest.fn(),
  registerPinFailure: jest.fn(),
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
  getDefaultEnvelopeStateStore: jest.fn(),
  removePinMigration: jest.fn(),
}));
jest.mock('../storage', () => ({ getProfileScope: () => 'space' }));

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string =>
  readFileSync(join(ROOT, relativePath), 'utf8');

let store: { list: jest.Mock };

beforeEach(() => {
  jest.clearAllMocks();
  (flags as { keyEnvelopeV1: boolean }).keyEnvelopeV1 = true;
  store = { list: jest.fn() };
  (getDefaultEnvelopeStateStore as jest.Mock).mockReturnValue(store);
  (removePinMigration as jest.Mock).mockResolvedValue('S0_LEGACY');
  (verifyPin as jest.Mock).mockResolvedValue(true);
});

test('the modal submits a single coordinated change and never stores a raw PIN pair for retry', () => {
  const modal = readSource('src/components/PINSetupModal.tsx');
  expect(modal).toContain('await changePin(current, next)');
  expect(modal).not.toContain('pendingEnvelopeRef');
  expect(modal).not.toContain('changePinMigration(');
});

test('retry promotes staged envelopes without writing the verifier again', () => {
  const modal = readSource('src/components/PINSetupModal.tsx');
  const retry = modal.slice(modal.indexOf('const retryEnvelope'), modal.indexOf('if (!visible)'));
  expect(retry).toContain('await resumePinChange()');
  expect(retry).not.toContain('changePin(');
});

test('removing PIN unwraps S3 first, after a real PIN verification', async () => {
  store.list.mockResolvedValue([{ spaceId: 'space', state: 'S3_COMMITTED' }, { spaceId: 'second', state: 'S3_COMMITTED' }]);
  await expect(unwrapPinEnvelopeBeforeRemoval('123456')).resolves.toBe(true);
  expect(verifyPin).toHaveBeenCalledWith('123456');
  expect(removePinMigration).toHaveBeenCalledWith(store, 'space', '123456');
  expect(removePinMigration).toHaveBeenCalledWith(store, 'second', '123456');
});

test('removing PIN never unwraps with a wrong PIN or on unwrap failure', async () => {
  store.list.mockResolvedValue([{ spaceId: 'space', state: 'S3_COMMITTED' }]);
  (verifyPin as jest.Mock).mockResolvedValueOnce(false);
  await expect(unwrapPinEnvelopeBeforeRemoval('000000')).rejects.toThrow('pin-wrong');
  expect(removePinMigration).not.toHaveBeenCalled();

  (verifyPin as jest.Mock).mockResolvedValue(true);
  (removePinMigration as jest.Mock).mockRejectedValueOnce(new Error('unwrap-failed'));
  await expect(unwrapPinEnvelopeBeforeRemoval('123456')).rejects.toThrow('unwrap-failed');
});

test('non-committed envelopes are left to the existing PIN-removal path', async () => {
  store.list.mockResolvedValue([{ spaceId: 'space', state: 'S1_STAGED' }]);
  await expect(unwrapPinEnvelopeBeforeRemoval('123456')).resolves.toBe(false);
  expect(verifyPin).not.toHaveBeenCalled();
  expect(removePinMigration).not.toHaveBeenCalled();

  const callsBeforeFlagsOff = store.list.mock.calls.length;
  (flags as { keyEnvelopeV1: boolean }).keyEnvelopeV1 = false;
  await expect(unwrapPinEnvelopeBeforeRemoval('123456')).resolves.toBe(false);
  expect(store.list).toHaveBeenCalledTimes(callsBeforeFlagsOff);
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
