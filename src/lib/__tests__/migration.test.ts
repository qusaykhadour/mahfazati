import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset } from '../../__mocks__/async-storage';

import {
  migrateCryptoV1ToV2,
  getMigrationStatus,
  getPreMigrationBackup,
  MIGRATION_KEY,
} from '../migration';
import { encryptText, decryptText } from '../crypt';
import { setProfileScope, LEGACY_KEY } from '../storage';
import { createProfile, profileDataKey, setActiveProfileId } from '../profiles';

const V1_PREFIX = 'mahfazati.enc.v1:';

beforeEach(() => {
  __reset();
  setProfileScope(null);
});

describe('migrateCryptoV1ToV2', () => {
  it('nothing: no stored blob → status done, nothing migrated', async () => {
    const r = await migrateCryptoV1ToV2();
    expect(r.status).toBe('nothing');
    expect(await getMigrationStatus()).toBe('done');
  });

  it('migrated: blob re-encrypted with identical plaintext, pre-migration backup kept, read-verify before success', async () => {
    const plain = JSON.stringify({ accounts: [1, 2], txs: [] });
    const v1 = (await encryptText(plain)).replace('mahfazati.enc.v2:', V1_PREFIX);
    await AsyncStorage.setItem(LEGACY_KEY, v1);

    const r = await migrateCryptoV1ToV2();
    expect(r.status).toBe('migrated');
    expect(await getMigrationStatus()).toBe('done');

    // النسخة الاحتياطية تحتوي الـ blob الأصلي قبل الترحيل
    expect(await getPreMigrationBackup()).toBe(v1);

    // المخزون بعد الترحيل يفك إلى نفس القيم
    const stored = await AsyncStorage.getItem(LEGACY_KEY);
    expect(stored).toBeTruthy();
    expect(stored?.startsWith('mahfazati.enc.v2:')).toBe(true);
    expect(await decryptText(stored as string)).toBe(plain);
  });

  it('failed: corrupted blob keeps v1 intact and reports failed', async () => {
    const corrupted = V1_PREFIX + 'aabbccddeeff'.repeat(4) + ':' + 'f'.repeat(64) + ':' + '00ff';
    await AsyncStorage.setItem(LEGACY_KEY, corrupted);
    const r = await migrateCryptoV1ToV2();
    expect(r.status).toBe('failed');
    expect(await getMigrationStatus()).toBe('failed');
    // v1 لم يُمس
    expect(await AsyncStorage.getItem(LEGACY_KEY)).toBe(corrupted);
  });

  it('idempotent: running migration twice still yields the same plaintext', async () => {
    const plain = '{"ok":true}';
    const v1 = (await encryptText(plain)).replace('mahfazati.enc.v2:', V1_PREFIX);
    await AsyncStorage.setItem(LEGACY_KEY, v1);
    await migrateCryptoV1ToV2();
    const first = await AsyncStorage.getItem(LEGACY_KEY);
    await migrateCryptoV1ToV2();
    expect(await decryptText((await AsyncStorage.getItem(LEGACY_KEY)) as string)).toBe(plain);
    expect(first).toBeTruthy();
  });

  it('migrates only the active profile data key', async () => {
    const profile = await createProfile('Scoped');
    await setActiveProfileId(profile.id);
    setProfileScope(profile.id);
    const plain = '{"profile":"scoped"}';
    const v1 = (await encryptText(plain)).replace('mahfazati.enc.v2:', V1_PREFIX);
    const key = profileDataKey(profile.id, 'db.v2');
    await AsyncStorage.setItem(key, v1);

    expect((await migrateCryptoV1ToV2()).status).toBe('migrated');
    expect(await decryptText((await AsyncStorage.getItem(key)) as string)).toBe(plain);
    expect(await AsyncStorage.getItem(LEGACY_KEY)).toBeNull();
    expect(await getPreMigrationBackup()).toBe(v1);
  });

  it('status key is the SPEC one', () => {
    expect(MIGRATION_KEY).toBe('mahfazati.migration.v2');
  });
});
