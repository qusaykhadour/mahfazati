import AsyncStorage from '@react-native-async-storage/async-storage';
import { KeyReadError } from './key-read-guard';
import {
  decryptText,
  encryptText,
  isEncryptedPayload,
  decryptRecovery,
  demoteToFallback,
  getRecoveryStorageKey,
} from './guarded-crypt';
import { getActiveDataKey, getProfileStorageKey } from './storage';

/**
 * ترحيل التشفير v1 → v2 (عقد SPEC §4):
 *  - نكتشف بادئة الصيغة في المخزون (`mahfazati.enc.v1`).
 *  - قبل الترحيل نكتب نسخة احتياطية مشفرة (عبر backups.ts) — لا يُحذف أي blob قديم قبل نجاح إعادة التشفير.
 *  - إعادة التشفير كاملة داخل try/catch واحد؛ على النجاح فقط يُحذف الـ v1.
 *  - على الفشل يبقى التطبيق يقرأ/يكتب بـ v1 وتُعلن حالة `failed` (بانر في الإعدادات).
 */

export const V1_PREFIX = 'mahfazati.enc.v1:';
export const MIGRATION_KEY = 'mahfazati.migration.v2';

export type MigrationStatus = 'pending' | 'done' | 'failed';

export async function getMigrationStatus(): Promise<MigrationStatus> {
  try {
    const raw = await AsyncStorage.getItem(migrationStorageKey());
    return raw === 'done' || raw === 'failed' ? raw : 'pending';
  } catch {
    return 'pending';
  }
}

export async function setMigrationStatus(status: MigrationStatus): Promise<void> {
  await AsyncStorage.setItem(migrationStorageKey(), status);
}

/** النسخة الاحتياطية المشفرة قبل الترحيل — مستقلة عن حالة الترحيل */
function migrationStorageKey(): string {
  return getProfileStorageKey('migration.v2');
}

function preMigrationBackupKey(): string {
  return getProfileStorageKey('db.pre-migration.v1');
}

export async function getPreMigrationBackup(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(preMigrationBackupKey());
  } catch {
    return null;
  }
}

export interface MigrationResult {
  status: 'migrated' | 'already-v2' | 'nothing' | 'failed';
  /** وصف الفشل عند status === 'failed' */
  error?: string;
}

/**
 * يفحص مخزون الشخصية النشطة:
 *  - v2 → انتهينا (already-v2).
 *  - v1 → نسخة احتياطية ثم إعادة تشفير بنفس المفاتيح الصالحة (v2 = صيغة أعلى دورات PBKDF2 للبذور الجديدة
 *         والمفاتيح نفسها تظل صالحة للقراءة في كلا الإصدارين) ثم حذف v1 على النجاح فقط.
 *  - لا مخزون مشفر → nothing.
 */
export async function migrateCryptoV1ToV2(): Promise<MigrationResult> {
  // انتهينا سابقاً؟ لا نُعيد الترحيل ولا نلمس المخزون في كل إقلاع
  if ((await getMigrationStatus()) === 'done') return { status: 'already-v2' };

  let v1Raw: string | null = null;
  try {
    v1Raw = await AsyncStorage.getItem(getActiveDataKey());
  } catch (e) {
    return { status: 'failed', error: String(e) };
  }

  if (!v1Raw || !isEncryptedPayload(v1Raw)) {
    // لا مخزون مشفر (أو نص صريح قديم غير مشفر) — لا شيء نرحله
    await setMigrationStatus('done');
    return { status: 'nothing' };
  }

  if (!v1Raw.startsWith(V1_PREFIX)) {
    await setMigrationStatus('done');
    return { status: 'already-v2' };
  }

  try {
    let plain: string;
    try {
      plain = await decryptText(v1Raw);
    } catch (decErr) {
      if (decErr instanceof KeyReadError) throw decErr;
      // مفتاح Keystore ضاع بعد إعادة التشغيل (بعض الأجهزة): decryption في الوضع locked.
      // بطاقة الاسترجاع مشفرة دائماً بالمفتاح المحلي المشتق — تنقذ الترحيل كما تنقذ loadDB
      const recRaw = await AsyncStorage.getItem(getRecoveryStorageKey());
      if (!recRaw) throw decErr;
      plain = await decryptRecovery(recRaw);
      await demoteToFallback();
    }

    // نسخة احتياطية مشفرة قبل أي تعديل — لا نكمل بدونها
    await AsyncStorage.setItem(preMigrationBackupKey(), v1Raw);

    const reEncrypted = await encryptText(plain);

    // كتابة v2 فقط بعد نجاح إعادة التشفير
    const activeDataKey = getActiveDataKey();
    await AsyncStorage.setItem(activeDataKey, reEncrypted);

    // تحقق من القراءة قبل حذف النسخة القديمة
    const verify = await AsyncStorage.getItem(activeDataKey);
    if (verify !== reEncrypted) throw new Error('verify-failed');

    await setMigrationStatus('done');
    return { status: 'migrated' };
  } catch (e) {
    // فشل: v1 يبقى سليماً، الحالة failed تُظهر البانر
    try {
      await setMigrationStatus('failed');
    } catch {
      // تجاهل
    }
    return { status: 'failed', error: e instanceof Error ? e.message : String(e) };
  }
}
