import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * تعدد المستخدمين على نفس الجهاز:
 *  - فهرس ملفات الشخصيات في مفتاح واحد، وبيانات كل شخصية في مفاتيح مستقلة تماماً.
 *  - المفاتيح القديمة `mahfazati.db.v1` تبقى مصدر الترحيل لأول شخصية.
 */

export interface ProfileMeta {
  id: string;
  name: string;
  createdAt: string;
  /** لقطة تصغيرية لآخر استخدام — للفرز في منتقي الشخصيات */
  lastUsedAt: string;
}

export const PROFILES_KEY = 'mahfazati.profiles.v1';
export const ACTIVE_PROFILE_KEY = 'mahfazati.profile.active.v1';

/** بادئة مفاتيح بيانات الشخصية الواحدة — يكملها storage.ts بكل مفاتيح قاعدة البيانات */
export const PROFILE_DATA_PREFIX = 'mahfazati.profile.';

export function profileDataKey(profileId: string, baseKey: string): string {
  return `${PROFILE_DATA_PREFIX}${profileId}.${baseKey}`;
}

function newProfileId(): string {
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function listProfiles(): Promise<ProfileMeta[]> {
  const raw = await AsyncStorage.getItem(PROFILES_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
      .map((p) => ({
        id: String(p.id),
        name: String(p.name),
        createdAt: String(p.createdAt ?? new Date().toISOString()),
        lastUsedAt: String(p.lastUsedAt ?? p.createdAt ?? new Date().toISOString()),
      }));
  } catch {
    return [];
  }
}

async function writeProfiles(profiles: ProfileMeta[]): Promise<void> {
  await AsyncStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
}

export async function getActiveProfileId(): Promise<string | null> {
  return AsyncStorage.getItem(ACTIVE_PROFILE_KEY);
}

export async function setActiveProfileId(id: string): Promise<void> {
  await AsyncStorage.setItem(ACTIVE_PROFILE_KEY, id);
  const profiles = await listProfiles();
  await writeProfiles(
    profiles.map((p) => (p.id === id ? { ...p, lastUsedAt: new Date().toISOString() } : p))
  );
}

/** إنشاء شخصية جديدة وإرجاعها (بدون تفعيلها) */
export async function createProfile(name: string): Promise<ProfileMeta> {
  const profile: ProfileMeta = {
    id: newProfileId(),
    name: name.trim() || 'User',
    createdAt: new Date().toISOString(),
    lastUsedAt: new Date().toISOString(),
  };
  const profiles = await listProfiles();
  await writeProfiles([...profiles, profile]);
  return profile;
}

export async function renameProfile(id: string, name: string): Promise<void> {
  const profiles = await listProfiles();
  await writeProfiles(profiles.map((p) => (p.id === id ? { ...p, name: name.trim() || p.name } : p)));
}

/** حذف شخصية: يزيل مفتاح فهرس النشاط إن كان هي النشطة، ولا يمس الشخصيات الأخرى */
export async function deleteProfile(id: string, dataKeys: string[]): Promise<void> {
  const profiles = await listProfiles();
  await writeProfiles(profiles.filter((p) => p.id !== id));
  await Promise.all(dataKeys.map((k) => AsyncStorage.removeItem(k)));
  const active = await getActiveProfileId();
  if (active === id) await AsyncStorage.removeItem(ACTIVE_PROFILE_KEY);
}
