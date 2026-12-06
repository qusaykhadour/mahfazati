import AsyncStorage from '@react-native-async-storage/async-storage';
import { defaultDB, loadDB, setProfileScope, LEGACY_KEY } from './storage';
import { RECOVERY_STORAGE_KEY } from './crypt';
import { listProfiles, createProfile, setActiveProfileId, getActiveProfileId, profileDataKey, type ProfileMeta } from './profiles';
import { saveDailyBackup } from './backups';
import type { DB } from './types';

export interface BootResult {
  db: DB;
  /** false = المخزون تالف ولم تُستعد أي نسخة — يُمنع الحفظ التلقائي فوقه */
  ok: boolean;
  profileCount: number;
}

/**
 * مسار الإقلاع الموحّد: تهيئة الشخصيات (مع ترحيل المستخدم الواحد) ثم تحميل قاعدة البيانات.
 * لا يرمي أبداً — أي فشل يعيد defaultDB مع ok:false — حتى تُستدعى setReady(true) دائماً
 * ولا يبقى التطبيق معلقاً على شاشة البداية أبداً.
 */
export async function bootstrap(): Promise<BootResult> {
  let profileCount = 0;
  try {
    let profiles: ProfileMeta[] = await listProfiles();
    const activeId = await getActiveProfileId();
    if (profiles.length === 0 && (await AsyncStorage.getItem(LEGACY_KEY))) {
      // ترحيل المستخدم الواحد: ننسخ حمولة المخزون القديم إلى مفتاح الشخصية
      // قبل تفعيل نطاقها — وإلا يقرأ loadDB شخصية فارغة وتضيع البيانات
      const first = await createProfile('User 1');
      const legacy = await AsyncStorage.getItem(LEGACY_KEY);
      if (legacy) {
        await AsyncStorage.setItem(profileDataKey(first.id, 'db.v2'), legacy);
      }
      const recovery = await AsyncStorage.getItem(RECOVERY_STORAGE_KEY);
      if (recovery) {
        await AsyncStorage.setItem(profileDataKey(first.id, 'recovery.v1'), recovery);
      }
      for (const suffix of [
        'db.backups.v1',
        'db.pre-restore.v1',
        'db.rescue.v1',
        'db.pre-migration.v1',
      ]) {
        const key = `mahfazati.${suffix}`;
        const stored = await AsyncStorage.getItem(key);
        if (stored) await AsyncStorage.setItem(profileDataKey(first.id, suffix), stored);
      }
      profiles = [first];
    }
    if (profiles.length > 0) {
      const target = activeId && profiles.some((p) => p.id === activeId) ? activeId : profiles[0].id;
      setProfileScope(target);
      await setActiveProfileId(target);
    } else {
      setProfileScope(null);
    }
    profileCount = profiles.length;
  } catch {
    setProfileScope(null);
  }
  const res = await loadDB();
  // النسخة اليومية لا تُكتب إلا لبيانات حقيقية — لا نكتب defaultDB فوق النسخ عند فشل التحميل
  if (res.ok) {
    try {
      await saveDailyBackup(res.db);
    } catch {
      // فشل النسخ اليومي لا يوقف الإقلاع
    }
  }
  return { db: res.db ?? defaultDB(), ok: res.ok, profileCount };
}

/** وجهة الإقلاع بعد جاهزية المتجر — قرار واحد مشترك بين الشاشات */
export function bootTarget(db: DB, profileCount: number): string {
  if (profileCount > 1) return '/profiles';
  if (db.settings.welcomed !== true) return '/onboarding';
  return '/';
}
