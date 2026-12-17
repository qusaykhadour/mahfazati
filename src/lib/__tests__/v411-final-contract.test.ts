import { Linking } from 'react-native';
import { isSafeWebUrl, openUpdatePage } from '../updater';
import { acceptsResponseURL } from '../response-origin';
import { fetchRatesSafe, setRateFetchImpl } from '../rates';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { defaultDB, hasBackupWarning, readSpaceDBSnapshot, saveDB, setProfileScope, writeSpaceDB } from '../storage';
import { __reset } from '../../__mocks__/async-storage';
import * as daily from '../backups';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

jest.mock('expo-constants',()=>({expoConfig:{version:'4.1.1'}}));
afterEach(()=>{ jest.restoreAllMocks(); setRateFetchImpl(null); setProfileScope(null); __reset(); });

test('only exact HTTPS hosts are allowed for updates, other input goes to official releases',async()=>{
  for (const bad of ['http://github.com/x','https://github.com.foreign.test','https://github.com@foreign.test',
    'https://fake.github.io','https://user@github.com','https://github.com:5555','https://github.com/x%2Eapk']) {
    expect(isSafeWebUrl(bad)).toBe(false);
  }
  expect(isSafeWebUrl('https://github.com/qusaykhadour/mahfazati/releases')).toBe(true);
  expect(isSafeWebUrl('https://github.io/')).toBe(true);
  jest.spyOn(Linking,'canOpenURL').mockResolvedValue(true);
  const open = jest.spyOn(Linking,'openURL').mockResolvedValue(undefined);
  await openUpdatePage({source:'github',url:'https://foreign.test/path',notes:'',version:'8'});
  expect(open).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenCalledWith('https://github.com/qusaykhadour/mahfazati/releases');
});

test('rejects missing and redirected rate responses before body parsing',async()=>{
  const read = jest.fn();
  for (const url of ['', 'https://sp-today.com.evil.test/', 'http://sp-today.com/', 'https://foreign.test']) {
    expect(acceptsResponseURL('https://sp-today.com/',url)).toBe(false);
    setRateFetchImpl(async()=>({ok:true,url,text:read}) as unknown as Response);
    expect((await fetchRatesSafe()).sourceUnavailable).toBe(true);
  }
  expect(read).not.toHaveBeenCalled();
  expect(acceptsResponseURL('http://localhost:8081/__mahfazati_rates','http://localhost:8081/else',true)).toBe(false);
});

test('foreign spaces cannot be read or changed, even if they exist',async()=>{
  await AsyncStorage.setItem('mahfazati.profiles.v1', JSON.stringify([
    {id:'a',name:'A',userId:'alice'}, {id:'b',name:'B',userId:'bob'}]));
  await AsyncStorage.setItem('mahfazati.profile.active.v1','a');
  setProfileScope('a');
  const write = jest.spyOn(AsyncStorage,'setItem');
  expect(await readSpaceDBSnapshot('b')).toMatchObject({ok:false,error:'space-forbidden'});
  await expect(writeSpaceDB('b',defaultDB())).rejects.toThrow('space-forbidden');
  expect(write).not.toHaveBeenCalled();
});

test('daily backup failure warns but keeps primary save, a successful retry clears it',async()=>{
  const fail = jest.spyOn(daily,'saveDailyBackup').mockRejectedValueOnce(Error('full'));
  await expect(saveDB(defaultDB())).resolves.toBeUndefined();
  expect(hasBackupWarning()).toBe(true);
  fail.mockRestore();
  await saveDB(defaultDB());
  expect(hasBackupWarning()).toBe(false);
});

test('legacy lock with no method keeps content covered through explicit setup',()=>{
  const gate = readFileSync(resolve(__dirname,'../../components/LockGate.tsx'),'utf8');
  expect(gate).not.toContain('FAIL_OPEN_NO_METHOD');
  expect(gate).toContain('const locked = lockRequested;');
  const repair = gate.split(') : noMethod ? (')[1].split(') : pinSet === null')[0];
  expect(repair).toContain('PIN_REPAIR_CONFIRMED');
  expect(repair).toContain('PINSetupModal');
  expect(repair).not.toMatch(/setLocked\(false\)|handleUnlocked/);
});
