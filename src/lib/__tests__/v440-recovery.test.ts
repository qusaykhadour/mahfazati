// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { pbkdf2Sync } from 'node:crypto';
import { __reset as resetStorage } from '../../__mocks__/async-storage';
import { __reset as resetSecure } from '../../__mocks__/expo-secure-store';
import { setPbkdf2EngineForTests } from '../../core/seams/pbkdf2Engine';
import { __resetCryptStateForTests } from '../crypt';
import { prepareUndo, recoverJournal, finishJournal, JOURNAL } from '../ledger-journal';
import { bootstrap } from '../boot';
import { ACTIVE_PROFILE_KEY, PROFILES_KEY, profileDataKey } from '../profiles';
import { ensureSpaceCryptoKeysGuarded } from '../key-read-guard';
import { setPin, changePin, resumePinChange, verifyPin } from '../pin-access';
import { nativePinRevision } from '../pin-derivation';
import {
  createMemoryEnvelopeStateStore, setEnvelopeStateStoreForTests,
  stageMigration, stagePinRotation, recoverPinRotation, unlockEnvelopeSession,
} from '../../security/migration/envelopeMigration';

beforeEach(() => {
  resetStorage();
  resetSecure();
  __resetCryptStateForTests();
  setPbkdf2EngineForTests(async (p,s,r,n) =>
    pbkdf2Sync(Buffer.from(p,'hex'),Buffer.from(s,'hex'),r,n,'sha256').toString('hex'));
});
afterEach(() => {
  jest.restoreAllMocks();
  setPbkdf2EngineForTests(null);
  setEnvelopeStateStoreForTests(null);
});

const first = profileDataKey('a','db.v2');
const second = profileDataKey('b','db.v2');
const backup = profileDataKey('a','recovery.v1');
const original = new Map<string,string|null>([[first,'old-a'],[second,null],[backup,'old-backup']]);
async function assertClean() {
  for (const key of [JOURNAL, JOURNAL + '.0']) expect(await AsyncStorage.getItem(key)).toBeNull();
}

test('restart during preparation only discards staged bytes', async () => {
  await AsyncStorage.setItem(first, 'unchanged');
  const write = AsyncStorage.setItem.bind(AsyncStorage);
  const interrupted = jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (key, value) => {
    await write(key, value);
    if (key === JOURNAL + '.0') throw Error('power-loss');
  });
  await expect(prepareUndo(original)).rejects.toThrow('power-loss');
  interrupted.mockRestore();
  expect(await recoverJournal()).toBe('preparing');
  expect(await AsyncStorage.getItem(first)).toBe('unchanged');
  await assertClean();
});

test('restart before profile selection reverses a partial restore and cleanup', async () => {
  await prepareUndo(new Map([...original, [PROFILES_KEY, null], [ACTIVE_PROFILE_KEY, null]]));
  await AsyncStorage.multiSet([[first,'new'],[second,'new'],[PROFILES_KEY,'[{"id":"b"}]'],[ACTIVE_PROFILE_KEY,'b']]);
  await bootstrap();
  for (const [k,v] of original) expect(await AsyncStorage.getItem(k)).toBe(v);
  expect(await AsyncStorage.getItem(ACTIVE_PROFILE_KEY)).toBeNull();
  await assertClean();
});

test('second restart after interrupted rollback restores both spaces and removes the journal', async () => {
  await prepareUndo(original);
  await AsyncStorage.multiSet([[first,'new'],[second,'new']]);
  jest.spyOn(AsyncStorage,'removeItem').mockRejectedValueOnce(Error('offline'));
  await expect(recoverJournal()).rejects.toThrow();
  expect(await recoverJournal()).toBe('undo');
  for (const [k,v] of original) expect(await AsyncStorage.getItem(k)).toBe(v);
  await assertClean();
});

test('interrupted cleanup cannot roll back an already committed payment', async () => {
  const count = await prepareUndo(original);
  await AsyncStorage.setItem(first,'paid');
  jest.spyOn(AsyncStorage,'removeItem').mockRejectedValueOnce(Error('offline'));
  await finishJournal(count);
  expect(await recoverJournal()).toBe('done');
  expect(await AsyncStorage.getItem(first)).toBe('paid');
  await assertClean();
});

test('a corrupt recovery record blocks bootstrap before a write', async () => {
  await AsyncStorage.setItem(JOURNAL,'{"phase":"done"}');
  const write = jest.spyOn(AsyncStorage,'setItem');
  await expect(bootstrap()).resolves.toMatchObject({ ok: false, error: 'snapshot-unavailable' });
  expect(await AsyncStorage.getItem(JOURNAL)).toBe('{"phase":"done"}');
  expect(write).not.toHaveBeenCalled();
});

async function protectedSpaces() {
  await setPin('123456');
  const store = createMemoryEnvelopeStateStore();
  setEnvelopeStateStoreForTests(store);
  for (const id of ['a','b']) {
    await ensureSpaceCryptoKeysGuarded(id);
    const row = await stageMigration(store,id,'123456',{rounds:8});
    await store.put({ ...row, state: 'S3_COMMITTED' });
  }
  return store;
}

test.each(['S1_STAGED','S2_VERIFIED'] as const)('crash at %s before verifier switch keeps old access', async phase => {
  const store = await protectedSpaces();
  const from = (await nativePinRevision())!;
  const put = store.put.bind(store);
  const spy = jest.spyOn(store,'put').mockImplementation(async row => {
    await put(row);
    if (row.rotation?.phase === phase) throw Error('interrupted');
  });
  await expect(stagePinRotation(store,'123456','654321',from,'fa'.repeat(16))).rejects.toThrow('interrupted');
  spy.mockRestore();
  await recoverPinRotation(store, nativePinRevision);
  expect((await store.get('a'))?.rotation).toBeUndefined();
  await expect(unlockEnvelopeSession(store,'a','123456')).resolves.toBeDefined();
});

test('restart after verifier switch finishes partial promotion without either raw PIN', async () => {
  const store = await protectedSpaces();
  const put = store.put.bind(store);
  const spy = jest.spyOn(store,'put').mockImplementation(async row => {
    if (!row.rotation && row.spaceId === 'b') throw Error('power-loss');
    await put(row);
  });
  await expect(changePin('123456','654321')).rejects.toThrow('pin-rotation-pending');
  spy.mockRestore();
  const restarted = createMemoryEnvelopeStateStore();
  for (const row of await store.list()) await restarted.put(JSON.parse(JSON.stringify(row)));
  setEnvelopeStateStoreForTests(restarted);
  await expect(recoverPinRotation(restarted,async()=>null)).rejects.toThrow('pin-revision-unavailable');
  expect((await restarted.get('b'))?.rotation?.phase).toBe('S2_VERIFIED');
  await resumePinChange();
  await resumePinChange();
  expect(await verifyPin('654321')).toBe(true);
  for (const id of ['a','b']) {
    expect((await restarted.get(id))?.rotation).toBeUndefined();
    await expect(unlockEnvelopeSession(restarted,id,'654321')).resolves.toBeDefined();
    await expect(unlockEnvelopeSession(restarted,id,'123456')).rejects.toThrow();
  }
}, 30000);
