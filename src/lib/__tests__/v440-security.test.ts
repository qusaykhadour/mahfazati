// Copyright © 2026 Qusay Khadour. All Rights Reserved.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { setPbkdf2EngineForTests } from '../../core/seams/pbkdf2Engine';
import { encryptBackupToMfzFast, decryptBackupFromMfzFast } from '../backup-fast';
import { defaultDB, parseExternalLedger } from '../storage';
import { encryptText } from '../guarded-crypt';
import { MfzFormatError } from '../pin-crypto';

afterEach(() => {
  jest.restoreAllMocks();
  setPbkdf2EngineForTests(null);
});

test('unknown storage mode never enters key initialization', async () => {
  jest.spyOn(AsyncStorage,'getItem').mockResolvedValueOnce('unknown');
  const write = jest.spyOn(AsyncStorage,'setItem');
  await expect(encryptText('private')).rejects.toThrow('key-read-error');
  expect(write).not.toHaveBeenCalled();
});

test('external import refuses duplicate accounts, unsafe settings and invalid rates', () => {
  const db = defaultDB();
  const parse = (patch: object) => parseExternalLedger(JSON.stringify({ ...db, ...patch }));
  expect(parse({}).accounts).toEqual(db.accounts);
  expect(() => parse({ accounts: [...db.accounts, db.accounts[0]] })).toThrow();
  expect(() => parse({ settings: { lockEnabled: 'false' } })).toThrow();
  expect(() => parse({ settings: { rates: { USD: { official: { buy: -1, sell: 1 } } } } })).toThrow();
  expect(() => parseExternalLedger('{"private":')).toThrow('invalid-ledger');
});

const seal = () => encryptBackupToMfzFast('{"v":1}', '123456', { profileId: 'a', profileName: 'A' });
test('malformed backup headers and truncated data fail before derivation', async () => {
  const derive = jest.fn(async () => 'ab'.repeat(32));
  setPbkdf2EngineForTests(derive);
  const file = JSON.parse(await seal());
  derive.mockClear();
  for (const patch of [
    { version: String(file.version) }, { rounds: String(file.rounds) },
    { profileName: 'x'.repeat(257) }, { kdfIterations: file.rounds + 1 },
    { data: file.data.slice(1) },
  ]) {
    await expect(decryptBackupFromMfzFast(JSON.stringify({ ...file, ...patch }), '123456'))
      .rejects.toBeInstanceOf(MfzFormatError);
  }
  expect(derive).not.toHaveBeenCalled();
});

test('backup failure redacts provider errors and releases the watchdog', async () => {
  jest.useFakeTimers();
  try {
    setPbkdf2EngineForTests(async () => { throw Error('private data'); });
    await expect(seal()).rejects.toThrow('mfz-operation-failed');
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    jest.useRealTimers();
  }
});
