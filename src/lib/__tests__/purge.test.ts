jest.mock('@react-native-async-storage/async-storage', () => {
  const mem = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: async (k: string) => mem.get(k) ?? null,
      setItem: async (k: string, v: string) => void mem.set(k, v),
      removeItem: async (k: string) => void mem.delete(k),
      multiSet: async (pairs: [string, string][]) => pairs.forEach(([k, v]) => mem.set(k, v)),
      getAllKeys: async () => [...mem.keys()],
      multiRemove: async (ks: string[]) => ks.forEach((k) => mem.delete(k)),
    },
  };
});

import AsyncStorage from '@react-native-async-storage/async-storage';
import { purgeAll, setProfileScope } from '../storage';
import { PROFILES_KEY } from '../profiles';

describe('purgeAll', () => {
  beforeEach(async () => {
    const all = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(all);
  });

  it('removes every mahfazati.* key across profiles, legacy and index', async () => {
    setProfileScope('p1');
    await AsyncStorage.multiSet([
      ['mahfazati.p1.db.v2', 'A'],
      ['mahfazati.p2.db.v2', 'B'],
      ['mahfazati.db.v1', 'legacy'],
      [PROFILES_KEY, 'idx'],
      ['mahfazati.profile.active.v1', 'p1'],
      ['mahfazati.crypt.mode.v1', 'local'],
    ]);
    await purgeAll();
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('mahfazati.'));
    expect(keys).toEqual([]);
  });

  it('removes the legacy recovery key even when enumeration is unavailable', async () => {
    setProfileScope(null);
    const key = 'mahfazati.db.recovery.v1';
    await AsyncStorage.setItem(key, 'legacy');
    const enumeration = jest.spyOn(AsyncStorage, 'getAllKeys').mockRejectedValue(new Error('offline'));
    try {
      await expect(purgeAll()).rejects.toMatchObject({ reason: 'unverifiable' });
      expect(await AsyncStorage.getItem(key)).toBeNull();
    } finally {
      enumeration.mockRestore();
    }
  });

  it('leaves foreign keys untouched', async () => {
    setProfileScope(null);
    await AsyncStorage.setItem('other.app.key', 'keep');
    await purgeAll();
    expect(await AsyncStorage.getItem('other.app.key')).toBe('keep');
  });
});
