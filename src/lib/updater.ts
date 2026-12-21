export { checkForUpdates, compareVersions, isSafeWebUrl, openUpdatePage, parseVersion } from './update-checker';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { encryptText } from './guarded-crypt';
import { getActiveProfileId, listProfiles, profileDataKey } from './profiles';
import { saveBackupQuiet } from './mahfazati-folder';
import type { DB } from './types';


/* ============================ لقطة ما-قبل-التحديث ============================ */

/**
 * مغلّف لقطة ما-قبل-التحديث (يُكتب كملف `.mfz` في مجلد «محفظتي»).
 *
 * `payload` لكل مساحة هو **نص المخزون المشفّر كما هو على القرص** (AES بمفتاح
 * الجهاز داخل Keystore) — لا يُفكّ ولا يُعاد تشفيره، فلا حاجة لـPIN ولا كلمة مرور،
 * ولا يوجد لحظة واحدة يُكتب فيها نص صريح على القرص. النتيجة: نسخة مشفّرة
 * من طرف إلى طرف، لكنها **قابلة للاستعادة على نفس الجهاز فقط** (مفتاح الجهاز هو
 * مفتاحها) — وهذا مقصود: إنها شبكة أمان قبل التحديث، لا نسخة احتياطية للهجرة.
 */
export interface PreUpdateSnapshot {
  kind: 'mahfazati-preupdate';
  version: 1;
  /** ISO وقت أخذ اللقطة */
  exportedAt: string;
  spaces: Array<{ id: string; name: string | null; payload: string }>;
}

/** طابع زمني صالح لاسم ملف (بلا نقطتين — أسماء ملفات آمنة) */
function fileStamp(now = new Date()): string {
  return now.toISOString().replace(/\.\d{3}Z$/, '').replace(/[:]/g, '-');
}

/**
 * يحفظ لقطة مشفّرة قبل التحديث — بلا أي سؤال PIN وبلا فك تشفير.
 *
 * الطريقة: يقرأ **الحمولات المشفّرة الخام** لمفتاح كل مساحة
 * (`mahfazati.profile.<id>.db.v2`) ويجمعها في مغلّف JSON واحد يُكتب عبر
 * `saveBackupQuiet` (المجلد الداخلي دائماً + SAF الخارجي عند التصريح، بلا نافذة
 * مشاركة). إن لم يوجد بعد مخزون مشفّر للمساحة النشطة (تعديلات لم تُحفظ قطّ)،
 * تُشفَّر النسخة الحالية من الذاكرة بمفتاح الجهاز نفسه (`encryptText`) وتُضاف —
 * لا يُكتب نص صريح في أي مسار.
 *
 * ترجع true إذا نجح كتابة نسخة واحدة على الأقل (داخلية أو خارجية)، وfalse عند
 * أي فشل — ولا ترمي أبداً، كي لا يمنع فشل اللقطة تحديثاً شرعياً للتطبيق.
 */
export async function savePreUpdateSnapshot(db: DB): Promise<boolean> {
  try {
    const spaces: PreUpdateSnapshot['spaces'] = [];

    const profiles = await listProfiles().catch(() => []);
    const activeId = await getActiveProfileId().catch(() => null);

    const ids = new Set<string>();
    for (const profile of profiles) {
      if (profile && typeof profile.id === 'string' && profile.id) ids.add(profile.id);
    }
    if (typeof activeId === 'string' && activeId) ids.add(activeId);

    for (const spaceId of ids) {
      try {
        const payload = await AsyncStorage.getItem(profileDataKey(spaceId, 'db.v2'));
        if (typeof payload !== 'string' || !payload) continue;
        const name = profiles.find((profile) => profile.id === spaceId)?.name ?? null;
        // الحمولة كما هي: مشفّرة على القرص — لا فك ولا إعادة تشفير
        spaces.push({ id: spaceId, name, payload });
      } catch {
        // مساحة غير مقروءة — نكمل بالبقية
      }
    }

    // المساحة النشطة بلا مخزون مشفّر بعد: نُشفّر نسخة الذاكرة بمفتاح الجهاز
    const activeCovered = typeof activeId === 'string' && spaces.some((space) => space.id === activeId);
    if (!activeCovered && db) {
      try {
        const payload = await encryptText(JSON.stringify(db));
        spaces.push({
          id: typeof activeId === 'string' && activeId ? activeId : 'active',
          name: profiles.find((profile) => profile.id === activeId)?.name ?? null,
          payload,
        });
      } catch {
        // تشفير غير متاح الآن (وضع مقفل) — لا نص صريح بديل
      }
    }

    // لا شيء لقطته؟ لا نكتب ملفاً فارغاً ثم نعلن النجاح
    if (spaces.length === 0) return false;

    const envelope: PreUpdateSnapshot = {
      kind: 'mahfazati-preupdate',
      version: 1,
      exportedAt: new Date().toISOString(),
      spaces,
    };
    const json = JSON.stringify(envelope);
    const saved = await saveBackupQuiet(`Mahfazati-PreUpdate-${fileStamp()}`, json);
    return !!(saved.internal || saved.external);
  } catch {
    return false;
  }
}
