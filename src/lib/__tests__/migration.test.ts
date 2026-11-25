import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset } from '../../__mocks__/async-storage';

import {
  migrateCryptoV1ToV2,
  getMigrationStatus,
  getPreMigrationBackup,
  MIGRATION_KEY,
} from '../migration';
import { encryptText, decryptText } from '../crypt';

const V1_PREFIX = 'mahfazati.enc.v1:';

beforeEach(() => {
  __reset();
});

describe('migrateCryptoV1ToV2', () => {
  it('nothing: no stored blob → status done, nothing migrated', async () => {
    const r = await migrateCryptoV1ToV2();
    expect(r.status).toBe('nothing');
    expect(await getMigrationStatus()).toBe('done');
  });

  it('migrated: blob re-encrypted with identical plaintext, pre-migration backup kept, read-verify before success', async () => {
    const plain = JSON.stringify({ accounts: [1, 2], txs: [] });
    const v1 = await encryptText(plain);
    await AsyncStorage.setItem('mahfazati.db.v1', v1);

    const r = await migrateCryptoV1ToV2();
    expect(r.status).toBe('migrated');
    expect(await getMigrationStatus()).toBe('done');

    // النسخة الاحتياطية تحتوي الـ blob الأصلي قبل الترحيل
    expect(await getPreMigrationBackup()).toBe(v1);

    // المخزون بعد الترحيل يفك إلى نفس القيم
    const stored = await AsyncStorage.getItem('mahfazati.db.v1');
    expect(stored).toBeTruthy();
    expect(await decryptText(stored as string)).toBe(plain);
  });

  it('failed: corrupted blob keeps v1 intact and reports failed', async () => {
    const corrupted = V1_PREFIX + 'aabbccddeeff'.repeat(4) + ':' + 'f'.repeat(64) + ':' + '00ff';
    await AsyncStorage.setItem('mahfazati.db.v1', corrupted);
    const r = await migrateCryptoV1ToV2();
    expect(r.status).toBe('failed');
    expect(await getMigrationStatus()).toBe('failed');
    // v1 لم يُمس
    expect(await AsyncStorage.getItem('mahfazati.db.v1')).toBe(corrupted);
  });

  it('idempotent: running migration twice still yields the same plaintext', async () => {
    const plain = '{"ok":true}';
    await AsyncStorage.setItem('mahfazati.db.v1', await encryptText(plain));
    await migrateCryptoV1ToV2();
    const first = await AsyncStorage.getItem('mahfazati.db.v1');
    await migrateCryptoV1ToV2();
    expect(await decryptText((await AsyncStorage.getItem('mahfazati.db.v1')) as string)).toBe(plain);
    expect(first).toBeTruthy();
  });

  it('status key is the SPEC one', () => {
    expect(MIGRATION_KEY).toBe('mahfazati.migration.v2');
  });
});
