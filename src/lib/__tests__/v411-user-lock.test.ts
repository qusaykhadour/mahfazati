import { __reset as resetStorage } from '../../__mocks__/async-storage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { saveUserLock, userLockForSpace } from '../user-lock';
import { defaultDB, readSpaceDBSnapshot } from '../storage';

jest.mock('../profiles', () => ({
  listProfiles: async () => [
    {id:'first',userId:'alice'}, {id:'second',userId:'alice'}, {id:'other',userId:'bob'},
  ],
}));
jest.mock('../storage', () => ({
  defaultDB: () => ({settings:{lockEnabled:false,autoLockMode:'immediate'}}),
  readSpaceDBSnapshot: jest.fn(),
}));
jest.mock('../guarded-crypt', () => ({
  encryptText: async (value:string) => 'sealed:' + value,
  decryptText: async (value:string) => value.slice(7),
  isEncryptedPayload: (value:string) => value.startsWith('sealed:'),
}));

beforeEach(() => {
  resetStorage();
  jest.mocked(readSpaceDBSnapshot).mockReset();
});

it('migrates the stricter sibling and preserves user-level enable and disable decisions',async () => {
  const local = defaultDB().settings;
  const protectedDb = defaultDB();
  protectedDb.settings.lockEnabled = true;
  protectedDb.settings.autoLockMode = '30s';
  jest.mocked(readSpaceDBSnapshot).mockResolvedValue({ok:true,db:protectedDb});
  expect(await userLockForSpace('second',local)).toMatchObject({
    owner:'alice',policy:{lockEnabled:true,autoLockMode:'30s'},
  });
  const a = saveUserLock('alice',{lockEnabled:true,autoLockMode:'60s'});
  const b = saveUserLock('alice',{lockEnabled:false,autoLockMode:'immediate'});
  await Promise.all([a,b]);
  expect((await userLockForSpace('first',protectedDb.settings)).policy.lockEnabled).toBe(false);
  await saveUserLock('alice',{lockEnabled:true,autoLockMode:'immediate'});
  expect((await userLockForSpace('second',local)).policy.lockEnabled).toBe(true);
  expect((await userLockForSpace('other',local)).policy.lockEnabled).toBe(false);
});

it('fails closed for missing owners, corrupt storage or a foreign policy',async () => {
  const local = defaultDB().settings;
  expect((await userLockForSpace('missing',local)).policy.lockEnabled).toBe(true);
  for (const raw of ['plaintext','sealed:broken','sealed:{"owner":"bob","lockEnabled":false}']) {
    await AsyncStorage.setItem('mahfazati.user-lock.v1.alice',raw);
    expect((await userLockForSpace('first',local)).policy).toEqual({lockEnabled:true,autoLockMode:'immediate'});
  }
});
