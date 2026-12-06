import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset as resetAsync } from '../../__mocks__/async-storage';
import * as SecureStoreMock from '../../__mocks__/expo-secure-store';
import { __resetCryptStateForTests } from '../crypt';
import { getRecoveryStorageKey } from '../crypt';
import { loadBackups } from '../backups';

import { defaultDB, saveDB, loadDB, setProfileScope, LEGACY_KEY } from '../storage';
import {
  listProfiles,
  createProfile,
  setActiveProfileId,
  getActiveProfileId,
  deleteProfile,
  profileDataKey,
  PROFILES_KEY,
  ACTIVE_PROFILE_KEY,
} from '../profiles';

beforeEach(async () => {
  resetAsync();
  await SecureStoreMock.__reset();
  __resetCryptStateForTests();
});

describe('persistence after restart (force-close bug)', () => {
  it('saved DB round-trips through loadDB unchanged', async () => {
    const db = defaultDB();
    db.settings.welcomed = true;
    db.settings.userName = 'Ahmed';
    await saveDB(db);

    // محاكاة إعادة تشغيل كاملة: قراءة جديدة من القرص فقط
    const { db: loaded, ok } = await loadDB();
    expect(ok).toBe(true);
    expect(loaded.settings.welcomed).toBe(true);
    expect(loaded.settings.userName).toBe('Ahmed');
  });

  it('corrupt primary store falls back to daily backups, not to empty onboarding', async () => {
    const db = defaultDB();
    db.settings.welcomed = true;
    db.settings.userName = 'Sara';
    await saveDB(db);

    // إتلاف المخزون الأساسي بعد الحفظ
    await AsyncStorage.setItem(LEGACY_KEY, 'not-json-at-all');

    const { db: loaded, ok } = await loadDB();
    expect(ok).toBe(true);
    expect(loaded.settings.welcomed).toBe(true);
  });

  it('per-profile DB persists independently across restarts', async () => {
    setProfileScope(null);
    const legacy = defaultDB();
    legacy.settings.welcomed = true;
    await saveDB(legacy);

    // إنشاء شخصية وترحيل القديم إليها يحدث في store؛ هنا نتحقق من العزل فقط
    const profile = await createProfile('User 1');
    await setActiveProfileId(profile.id);
    setProfileScope(profile.id);

    const scoped = defaultDB();
    scoped.settings.welcomed = true;
    scoped.settings.userName = 'ProfileUser';
    await saveDB(scoped);

    // "إعادة تشغيل": نضبط النطاق من المعرف المحفوظ ثم نقرأ
    const activeId = await getActiveProfileId();
    expect(activeId).toBe(profile.id);
    setProfileScope(activeId);
    const { db: loaded, ok } = await loadDB();
    expect(ok).toBe(true);
    expect(loaded.settings.userName).toBe('ProfileUser');
    expect(loaded.settings.welcomed).toBe(true);
  });
});

describe('multi-profile isolation', () => {
  it('scopes recovery cards and daily backups to each profile', async () => {
    const a = await createProfile('Backup A');
    const b = await createProfile('Backup B');
    setProfileScope(a.id);
    await saveDB(defaultDB());
    const recoveryA = await AsyncStorage.getItem(getRecoveryStorageKey());
    const backupsA = await loadBackups();
    expect(recoveryA).toBeTruthy();
    expect(backupsA).toHaveLength(1);

    setProfileScope(b.id);
    expect(getRecoveryStorageKey()).toBe(profileDataKey(b.id, 'recovery.v1'));
    expect(await loadBackups()).toEqual([]);
    await saveDB(defaultDB());

    expect(await AsyncStorage.getItem(profileDataKey(a.id, 'db.backups.v1'))).toBeTruthy();
    expect(await AsyncStorage.getItem(profileDataKey(b.id, 'db.backups.v1'))).toBeTruthy();
    expect(await AsyncStorage.getItem(profileDataKey(a.id, 'recovery.v1'))).toBe(recoveryA);
  });

  it('two profiles have fully separate storage keys and data', async () => {
    const a = await createProfile('Ahmed');
    const b = await createProfile('Lina');
    expect(a.id).not.toBe(b.id);

    await setActiveProfileId(a.id);
    setProfileScope(a.id);
    const dbA = defaultDB();
    dbA.settings.userName = 'Ahmed-data';
    await saveDB(dbA);

    await setActiveProfileId(b.id);
    setProfileScope(b.id);
    const dbB = defaultDB();
    dbB.settings.userName = 'Lina-data';
    await saveDB(dbB);

    // قراءة A مرة أخرى: بيانات B لم تلمسها
    await setActiveProfileId(a.id);
    setProfileScope(a.id);
    const { db: loadedA } = await loadDB();
    expect(loadedA.settings.userName).toBe('Ahmed-data');

    // المفتاحان مختلفان فعلياً على القرص
    const rawA = await AsyncStorage.getItem(profileDataKey(a.id, 'db.v2'));
    const rawB = await AsyncStorage.getItem(profileDataKey(b.id, 'db.v2'));
    expect(rawA).toBeTruthy();
    expect(rawB).toBeTruthy();
    expect(rawA).not.toBe(rawB);
  });

  it('deleting a profile removes only its data and updates the index', async () => {
    const a = await createProfile('A');
    const b = await createProfile('B');
    await setActiveProfileId(a.id);
    setProfileScope(a.id);
    await saveDB(defaultDB());

    await deleteProfile(a.id, [profileDataKey(a.id, 'db.v2')]);
    const profiles = await listProfiles();
    expect(profiles.map((p) => p.id)).toEqual([b.id]);
    expect(await getActiveProfileId()).toBeNull();
    expect(await AsyncStorage.getItem(profileDataKey(a.id, 'db.v2'))).toBeNull();
    // بيانات B سليمة
    setProfileScope(b.id);
    const { ok } = await loadDB();
    expect(ok).toBe(true);
  });

  it('profiles index itself round-trips', async () => {
    await createProfile('One');
    await createProfile('Two');
    const profiles = await listProfiles();
    expect(profiles.map((p) => p.name).sort()).toEqual(['One', 'Two']);
    const raw = await AsyncStorage.getItem(PROFILES_KEY);
    expect(raw).toBeTruthy();
    expect(await AsyncStorage.getItem(ACTIVE_PROFILE_KEY)).toBeNull();
  });
});
