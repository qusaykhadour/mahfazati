import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset as resetAsync } from '../../__mocks__/async-storage';
import * as SecureStoreMock from '../../__mocks__/expo-secure-store';
import { __resetCryptStateForTests } from '../crypt';

import { defaultDB, saveDB, LEGACY_KEY, setProfileScope } from '../storage';
import { createProfile, PROFILES_KEY, ACTIVE_PROFILE_KEY } from '../profiles';
import { bootstrap, bootTarget } from '../boot';

beforeEach(async () => {
  resetAsync();
  await SecureStoreMock.__reset();
  __resetCryptStateForTests();
  setProfileScope(null);
});

describe('cold boot path (splash never hangs)', () => {
  it('fresh install: ready resolves, target is onboarding', async () => {
    const res = await bootstrap();
    expect(res.ok).toBe(true);
    expect(res.profileCount).toBe(0);
    expect(bootTarget(res.db, res.profileCount)).toBe('/onboarding');
  });

  it('existing single-profile data: target is home, welcomed state survives', async () => {
    const db = defaultDB();
    db.settings.welcomed = true;
    db.settings.userName = 'أحمد';
    await saveDB(db);

    const res = await bootstrap();
    expect(res.ok).toBe(true);
    expect(res.db.settings.welcomed).toBe(true);
    expect(res.db.settings.userName).toBe('أحمد');
    expect(bootTarget(res.db, res.profileCount)).toBe('/');
  });

  it('legacy single-user data is migrated into first profile', async () => {
    const db = defaultDB();
    db.settings.welcomed = true;
    await saveDB(db);

    const res = await bootstrap();
    expect(res.profileCount).toBe(1);
    expect(res.db.settings.welcomed).toBe(true);
    expect(bootTarget(res.db, res.profileCount)).toBe('/');
  });

  it('two or more profiles: target is the profile selector', async () => {
    const db = defaultDB();
    db.settings.welcomed = true;
    await saveDB(db);
    await bootstrap();
    await createProfile('User 2');

    const res = await bootstrap();
    expect(res.profileCount).toBe(2);
    expect(bootTarget(res.db, res.profileCount)).toBe('/profiles');
  });

  it('bootstrap never throws even when storage fails: caller can always set ready', async () => {
    const spy = jest.spyOn(AsyncStorage, 'getItem').mockRejectedValue(new Error('storage dead'));
    await expect(bootstrap()).resolves.toBeTruthy();
    spy.mockRestore();
  });

  it('readiness invariants: bootTarget only ever returns known screens', async () => {
    for (const profileCount of [0, 1, 2, 5]) {
      for (const welcomed of [false, true]) {
        const db = defaultDB();
        db.settings.welcomed = welcomed;
        const target = bootTarget(db, profileCount);
        expect(['/onboarding', '/', '/profiles']).toContain(target);
      }
    }
  });

  it('profiles index keys exist in AsyncStorage after migration boot', async () => {
    await saveDB(defaultDB());
    await bootstrap();
    const rawProfiles = await AsyncStorage.getItem(PROFILES_KEY);
    const rawActive = await AsyncStorage.getItem(ACTIVE_PROFILE_KEY);
    expect(rawProfiles).toBeTruthy();
    expect(rawActive).toBeTruthy();
    expect(rawProfiles).not.toBeNull();
  });
});
