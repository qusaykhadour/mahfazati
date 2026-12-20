// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset } from '../../__mocks__/async-storage';
import { __resetCryptStateForTests } from '../crypt';
import {
  ACTIVE_PROFILE_KEY, PROFILES_KEY, USERS_KEY, profileDataKey, importUserBundle, parseUserBundle,
  type UserBundle,
} from '../profiles';
import { defaultDB, setProfileScope } from '../storage';
import { isLedgerLocked } from '../ledger-commit';

const bundle = (count = 2): UserBundle => ({
  kind: 'mahfazati-user', version: 1, user: { id: 'user', name: 'New' }, exportedAt: '2026-12-19',
  spaces: Array.from({ length: count }, (_, n) => ({ id: 's' + n, name: 'Space', db: defaultDB() })),
});
const keys = ['s0', 's1'].flatMap(id =>
  ['db.v2', 'recovery.v1', 'db.backups.v1', 'db.rescue.v1', 'db.pre-restore.v1'].map(k => profileDataKey(id, k)));
const snapshot = () => Promise.all([...keys, ACTIVE_PROFILE_KEY, USERS_KEY, PROFILES_KEY].map(k => AsyncStorage.getItem(k)));

beforeEach(async () => {
  __reset();
  __resetCryptStateForTests();
  setProfileScope(null);
  await AsyncStorage.setItem(ACTIVE_PROFILE_KEY, 's1');
  await AsyncStorage.setItem(USERS_KEY, JSON.stringify([{ id: 'user', name: 'Old' }]));
  await AsyncStorage.setItem(PROFILES_KEY, JSON.stringify(['s0','s1'].map(id => ({ id, name: id, userId: 'user' }))));
  for (const k of keys) await AsyncStorage.setItem(k, 'original-' + k);
});
afterEach(() => { jest.restoreAllMocks(); });

it('rejects 51 spaces without truncation, including direct imports', async () => {
  expect(parseUserBundle(JSON.stringify(bundle(50)))?.spaces).toHaveLength(50);
  expect(() => parseUserBundle(JSON.stringify(bundle(51)))).toThrow('too-many-spaces');
  await expect(importUserBundle(bundle(51))).rejects.toThrow('too-many-spaces');
});
it('rejects missing arrays and malformed rows before any ledger writes', async () => {
  const b = bundle();
  b.spaces[1].db = { accounts: [] };
  expect(() => parseUserBundle(JSON.stringify(b))).toThrow('invalid-ledger');
  const write = jest.spyOn(AsyncStorage, 'multiSet');
  b.spaces[1].db = { ...defaultDB(), txs: [{}] };
  await expect(importUserBundle(b)).rejects.toThrow('invalid-ledger');
  expect(write).not.toHaveBeenCalled();
});
it('restores original bytes when space two fails and never begins cleanup', async () => {
  const before = await snapshot();
  const remove = jest.spyOn(AsyncStorage, 'removeItem');
  jest.spyOn(AsyncStorage, 'multiSet').mockImplementationOnce(async entries => {
    await AsyncStorage.setItem(...entries[0]);
    expect(entries[1][0]).toBe(profileDataKey('s1', 'db.v2'));
    throw Error('space-two');
  });
  await expect(importUserBundle(bundle())).rejects.toThrow('space-two');
  expect(await snapshot()).toEqual(before);
  for (const key of keys) expect(remove).not.toHaveBeenCalledWith(key);
});
it('reverts indexes and already removed recovery records on cleanup failure', async () => {
  const before = await snapshot();
  const remove = AsyncStorage.removeItem.bind(AsyncStorage);
  jest.spyOn(AsyncStorage, 'removeItem').mockImplementationOnce(remove).mockRejectedValueOnce(Error('cleanup'));
  await expect(importUserBundle(bundle())).rejects.toThrow('cleanup');
  expect(await snapshot()).toEqual(before);
});
it('cleans superseded recoveries only on complete restore', async () => {
  await expect(importUserBundle(bundle())).resolves.toMatchObject({ spaces: 2, firstSpaceId: 's0' });
  for (const k of keys.filter(k => !k.endsWith('db.v2'))) expect(await AsyncStorage.getItem(k)).toBeNull();
});

it('locks all affected spaces if storage also refuses rollback', async () => {
  const set = AsyncStorage.setItem.bind(AsyncStorage);
  jest.spyOn(AsyncStorage, 'multiSet').mockImplementationOnce(async entries => {
    await set(...entries[0]);
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(Error('storage offline'));
    throw Error('interrupted');
  });
  await expect(importUserBundle(bundle())).rejects.toThrow('ledger-rollback-failed');
  expect(isLedgerLocked('s0')).toBe(true);
  expect(isLedgerLocked('s1')).toBe(true);
});
