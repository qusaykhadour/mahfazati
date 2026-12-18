import { getItemAsync, setItemAsync } from 'expo-secure-store';
import { __reset } from '../../__mocks__/expo-secure-store';
import { setPin, verifyPin, changePin, removeVerifiedPin, hasPinSet } from '../pin-access';
import { __setPinKdfRoundsForTests, setPin as legacySet, PIN_KDF_ROUNDS } from '../pin-crypto';
import { setPbkdf2EngineForTests } from '../../core/seams/pbkdf2Engine';
import { pbkdf2Sync } from 'node:crypto';

jest.setTimeout(60000);
const key='mahfazati.pin.v1';
beforeEach(()=>{__reset();setPbkdf2EngineForTests(null);});
afterEach(()=>{__setPinKdfRoundsForTests(0);setPbkdf2EngineForTests(null);});
test('new native verifier yields and matches a standard independent derivation',async()=>{
  let yielded=false;
  setTimeout(()=>{yielded=true;},0);
  await setPin('123456');
  expect(yielded).toBe(true);
  const rec=JSON.parse((await getItemAsync(key))!);
  expect(rec.rounds).toBe(PIN_KDF_ROUNDS);
  expect(rec.hash).toBe(pbkdf2Sync('123456',Buffer.from(rec.salt,'hex'),rec.rounds,32,'sha256').toString('hex'));
});
test('old four-digit verifier is upgraded only after a real match',async()=>{
  __setPinKdfRoundsForTests(4000);
  await legacySet('1432');
  const before=await getItemAsync(key);
  expect(await verifyPin('1433')).toBe(false);
  expect(await getItemAsync(key)).toBe(before);
  expect(await verifyPin('1432')).toBe(true);
  expect(JSON.parse((await getItemAsync(key))!)).toMatchObject({rounds:PIN_KDF_ROUNDS,kdf:'pbkdf2-sha256'});
  expect(await verifyPin('1432')).toBe(true);
});
test('exclusive writes, busy release on failure, verified change and removal',async()=>{
  await expect(setPin('1234')).rejects.toThrow();
  setPbkdf2EngineForTests(async()=>{throw Error('interrupted');});
  await expect(setPin('123456')).rejects.toThrow('interrupted');
  expect(await hasPinSet()).toBe(false);
  setPbkdf2EngineForTests(async(p,s,r,n)=>pbkdf2Sync(Buffer.from(p,'hex'),Buffer.from(s,'hex'),r,n,'sha256').toString('hex'));
  const saving=setPin('123456');
  await expect(setPin('000000')).rejects.toThrow('pin-busy');
  await saving;
  expect(await changePin('000000','654321')).toBe(false);
  expect(await changePin('123456','654321')).toBe(true);
  expect(await removeVerifiedPin('123456')).toBe(false);
  expect(await removeVerifiedPin('654321')).toBe(true);
  expect(await hasPinSet()).toBe(false);
});
test('damaged records never get replaced by setup',async()=>{
  await setItemAsync(key,'broken');
  await expect(setPin('567890')).rejects.toThrow('pin-exists');
  expect(await getItemAsync(key)).toBe('broken');
});
