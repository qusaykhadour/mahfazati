// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { __reset } from '../../__mocks__/expo-secure-store';
import { spaceCryptoKeyNames } from '../../db/sqlite-crypto';
import { ensureSpaceKeyRing } from '../../security/recovery/recovery-host';
import { DEVICE_KEY_NAME, loadOrCreateDeviceKey } from '../../security/envelope/keyEnvelope';
import { readStoredKey } from '../key-read-guard';
import { encryptText } from '../guarded-crypt';
import { __resetCryptStateForTests } from '../crypt';

beforeEach(() => {
  __reset();
  __resetCryptStateForTests();
});
afterEach(() => { jest.restoreAllMocks(); });

it('distinguishes confirmed absence, transient error and an existing record', async () => {
  expect(await readStoredKey('sample')).toEqual({ status: 'CONFIRMED_ABSENT' });
  jest.spyOn(SecureStore, 'getItemAsync').mockRejectedValueOnce(Error('busy'));
  expect(await readStoredKey('sample')).toEqual({ status: 'READ_ERROR' });
  await SecureStore.setItemAsync('sample', 'value');
  expect(await readStoredKey('sample')).toEqual({ status: 'FOUND', value: 'value' });
});

it.each(['ledger', 'device', 'enc', 'mac', 'keyId'] as const)('no generation or writes on %s read error', async target => {
  const name = target === 'ledger' ? 'mahfazati.db.key.v1' :
    target === 'device' ? DEVICE_KEY_NAME : spaceCryptoKeyNames('test')[target];
  const get = SecureStore.getItemAsync;
  jest.spyOn(SecureStore, 'getItemAsync').mockImplementation(key =>
    key === name ? Promise.reject(Error('temporarily unavailable')) : get(key));
  const random = jest.spyOn(Crypto, 'getRandomBytesAsync');
  const write = jest.spyOn(SecureStore, 'setItemAsync');
  const result = target === 'device' ? loadOrCreateDeviceKey() :
    target === 'ledger' ? encryptText('test') : ensureSpaceKeyRing('test');
  await expect(result).rejects.toThrow();
  expect(random).not.toHaveBeenCalled();
  expect(write).not.toHaveBeenCalled();
});

it('refuses partial pairs and never overwrites a surviving key', async () => {
  await SecureStore.setItemAsync(spaceCryptoKeyNames('test').mac, 'ab'.repeat(32));
  const random = jest.spyOn(Crypto, 'getRandomBytesAsync');
  await expect(ensureSpaceKeyRing('test')).rejects.toThrow();
  expect(random).not.toHaveBeenCalled();
});

it('serializes competing initializations on confirmed absence', async () => {
  const random = jest.spyOn(Crypto, 'getRandomBytesAsync');
  const [a, b] = await Promise.all([ensureSpaceKeyRing('test'), ensureSpaceKeyRing('test')]);
  const [c, d] = await Promise.all([loadOrCreateDeviceKey(), loadOrCreateDeviceKey()]);
  expect(a).toEqual(b);
  expect(c).toEqual(d);
  expect(random).toHaveBeenCalledTimes(3);
});
