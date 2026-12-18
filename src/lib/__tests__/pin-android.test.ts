import { pbkdf2Sync } from 'node:crypto';
import { requireOptionalNativeModule } from 'expo';
import { getItemAsync } from 'expo-secure-store';
import { __reset } from '../../__mocks__/expo-secure-store';
import { PIN_KDF_ROUNDS } from '../pin-crypto';
import { setPin, verifyPin } from '../pin-access';
import { setPbkdf2EngineForTests } from '../../core/seams/pbkdf2Engine';

jest.mock('react-native', () => ({ Platform: { OS: 'android', Version: 35 } }));
jest.mock('expo', () => ({ requireOptionalNativeModule: jest.fn() }));

const lookup = requireOptionalNativeModule as jest.Mock;
const key = 'mahfazati.pin.v1';

beforeEach(() => {
  __reset();
  lookup.mockReset();
});
afterEach(() => setPbkdf2EngineForTests(null));

test('Android worker record verifies with the portable engine after switching runtimes', async () => {
  const derive = jest.fn(async (pin: string, salt: string, rounds: number) =>
    pbkdf2Sync(pin, Buffer.from(salt, 'hex'), rounds, 32, 'sha256').toString('hex')
  );
  lookup.mockReturnValue({ derive });
  await setPin('732190');
  expect(lookup).toHaveBeenCalledWith('MahfazatiPin');
  expect(derive).toHaveBeenCalledWith('732190', expect.stringMatching(/^[0-9a-f]{32}$/), PIN_KDF_ROUNDS);
  lookup.mockReturnValue(null);
  setPbkdf2EngineForTests(async (p, s, r, n) =>
    pbkdf2Sync(Buffer.from(p, 'hex'), Buffer.from(s, 'hex'), r, n, 'sha256').toString('hex')
  );
  expect(await verifyPin('732191')).toBe(false);
  expect(await verifyPin('732190')).toBe(true);
});

test('native derivation errors and malformed output never create a verifier', async () => {
  const derive = jest.fn().mockRejectedValueOnce(Error('unavailable')).mockResolvedValueOnce('broken');
  lookup.mockReturnValue({ derive });
  await expect(setPin('732190')).rejects.toThrow('unavailable');
  await expect(setPin('732190')).rejects.toThrow('pin-derive-failed');
  expect(await getItemAsync(key)).toBeNull();
});
