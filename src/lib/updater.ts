import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { encryptText } from './crypt';
import { getActiveProfileId, listProfiles, profileDataKey } from './profiles';
import { saveBackupQuiet } from './mahfazati-folder';
import type { DB } from './types';

/**
 * فحص التحديثات + لقطة ما-قبل-التحديث — **آمن لسياسة Google Play**.
 *
 * ⚠️ القاعدة الحاكمة: هذا الملف **لا يُنزّل ولا يُثبّت أي APK أبداً**.
 * سياسة جوجل بلاي تمنع تطبيقاً يُحدّث نفسه من خارج المتجر (تجاوز مراجعة المتجر
 * وتحويل سلطة التثبيت للتطبيق). لذلك:
 *  - الشبكة تُستخدم لقراءة **واجهة Releases العامة** فقط (بيانات عامة، بلا أي
 *    بيانات مالية أو شخصية)،
 *  - الفحص لا يفعل شيئاً غير إرجاع بيانات الإصدار الجديد،
 *  - «فتح صفحة التحديث» = `Linking.openURL` إلى صفحة المتجر أو صفحة الإصدار
 *    في المتصفح؛ وبعدها يقرّر المستخدم بنفسه. أي رابط ينتهي بـ`.apk` يُرفض.
 *
 * التصفّح الوحيد في هذا الملف: `https://api.github.com/repos/<repo>/releases/latest`.
 * لا شيء من بيانات المستخدم يغادر الجهاز.
 */

/** مستودع الإصدارات العام */
export const GITHUB_REPO = 'qusaykhadour/mahfazati';
/** واجهة آخر إصدار — القراءة الوحيدة على الشبكة */
export const RELEASES_LATEST_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
/** معرّف التطبيق في Google Play (مطابق لـ`android.package` في app.json) */
export const PLAY_STORE_ID = 'com.mahfazati.app';
/** رابط المتجر على الويب — النسخة البديلة عندما لا يوجد متجر/جهاز أندرويد */
export const PLAY_STORE_HTTPS = `https://play.google.com/store/apps/details?id=${PLAY_STORE_ID}`;
/** رابط المتجر المباشر في أندرويد (يفتح تطبيق Play) */
const PLAY_STORE_MARKET = `market://details?id=${PLAY_STORE_ID}`;
/** صفحة إصدارات المتصفح — احتياط أخير حين يغيب `html_url` */
const RELEASES_PAGE = `https://github.com/${GITHUB_REPO}/releases`;

/** مهلة الشبكة: 10 ثوان ثم إلغاء — لا فحص يعلّق الواجهة */
const REQUEST_TIMEOUT_MS = 10_000;
/** سقف طول ملاحظات الإصدار المعروضة */
const MAX_NOTES_CHARS = 4_000;
/** سقف طول نص الإصدار المقروء من الرد */
const MAX_VERSION_CHARS = 40;

export interface UpdateInfo {
  version: string;
  notes: string;
  url: string;
  source: 'github' | 'play';
}

/* ============================ الإصدارات ============================ */

/** إصدار التطبيق المثبَّت (من app.json عبر expo-constants) — '0.0.0' احتياطاً */
function currentVersion(): string {
  try {
    const version = Constants.expoConfig?.version;
    return typeof version === 'string' && version.trim() ? version.trim() : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

/**
 * يحلّل نص إصدار إلى أرقام: 'v3.2.10' ← [3,2,10]. يرجع null لنص غير صالح.
 * اللاحقة (‎-beta، ‎+build) تُهمَل عند المقارنة — الإصدار التجريبي لا يُنغّص
 * المستخدم بإشعار تحديث.
 */
export function parseVersion(raw: unknown): number[] | null {
  if (typeof raw !== 'string') return null;
  const match = /^[vV]?(\d+(?:\.\d+)*)/.exec(raw.trim());
  if (!match) return null;
  const parts = match[1].split('.').map((part) => Number.parseInt(part, 10));
  if (parts.length === 0) return null;
  for (const part of parts) {
    if (!Number.isSafeInteger(part) || part < 0) return null;
  }
  return parts;
}

/**
 * مقارنة إصدارين: 1 إذا كان a أحدث، −1 إذا كان أقدم، 0 إذا تساويا.
 * المقارنة رقمية لكل مقطع (3.10 أحدث من 3.9)، والأجزاء الناقصة تُحسب صفراً.
 */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a) ?? [];
  const right = parseVersion(b) ?? [];
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const l = left[i] ?? 0;
    const r = right[i] ?? 0;
    if (l > r) return 1;
    if (l < r) return -1;
  }
  return 0;
}

/** رابط ويب آمن: https فقط، وليس ملف APK (سياسة المتجر: لا تنزيل خارجي) */
function isSafeWebUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url.trim()) return false;
  const value = url.trim();
  if (!/^https:\/\//i.test(value)) return false;
  return !/\.apk($|[?#])/i.test(value);
}

/** ينظّف نص الملاحظات: بلا محارف تحكّم، بلا فراغات مضاعفة، وبطول محدود */
function cleanNotes(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const text = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ').replace(/\r\n/g, '\n');
  const trimmed = text.trim();
  return trimmed.length > MAX_NOTES_CHARS ? `${trimmed.slice(0, MAX_NOTES_CHARS)}…` : trimmed;
}

/**
 * هل يوجد إصدار أحدث على GitHub؟ — ترجع بياناته، أو null إن:
 *  - لا شبكة / المهلة انتهت / أي خطأ (بلا استثناء يصل الواجهة)،
 *  - لا إصدار منشور أو الإصدار مسوّدة/تجريبي،
 *  - الإصدار المنشور ليس أحدث من المثبَّت.
 *
 * كل الاستدعاءات محمية بمهلة 10 ثوان عبر AbortController.
 */
export async function checkForUpdates(): Promise<UpdateInfo | null> {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  if (controller) {
    try {
      timer = setTimeout(() => {
        try {
          controller.abort();
        } catch {
          // إلغاء فاشل لا يعني شيئاً — المهلة نفسها تنتهي بمجرد تجاهل الرد
        }
      }, REQUEST_TIMEOUT_MS);
    } catch {
      timer = null;
    }
  }

  try {
    const response = await fetch(RELEASES_LATEST_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Mahfazati/${currentVersion()}`,
      },
      signal: controller?.signal,
    });
    if (!response || !response.ok) return null;

    const payload = (await response.json()) as Record<string, unknown>;
    if (!payload || typeof payload !== 'object') return null;
    // المسوّدات والإصدارات التجريبية لا تُعرض كتحديث للمستخدم العادي
    if (payload.draft === true || payload.prerelease === true) return null;

    const tag =
      typeof payload.tag_name === 'string' && payload.tag_name.trim()
        ? payload.tag_name.trim().slice(0, MAX_VERSION_CHARS)
        : typeof payload.name === 'string'
          ? payload.name.trim().slice(0, MAX_VERSION_CHARS)
          : '';
    const remote = parseVersion(tag);
    if (!remote) return null;

    const installed = currentVersion();
    if (compareVersions(tag, installed) <= 0) return null;

    const notes = cleanNotes(payload.body ?? payload.name);
    const url = isSafeWebUrl(payload.html_url) ? payload.html_url.trim() : RELEASES_PAGE;

    return { version: remote.join('.'), notes, url, source: 'github' };
  } catch {
    // بلا شبكة، أو المهلة أُلغيت، أو رد غير صالح — صمت تام
    return null;
  } finally {
    if (timer !== null) {
      try {
        clearTimeout(timer);
      } catch {
        // لا شيء
      }
    }
  }
}

/* ============================ فتح صفحة التحديث ============================ */

/** رابط صفحة التطبيق في المتجر: رابط المتجر المباشر على أندرويد، والويب في غيره */
export function playStoreUrl(): string {
  return Platform.OS === 'android' ? PLAY_STORE_MARKET : PLAY_STORE_HTTPS;
}

/**
 * يفتح صفحة التحديث في المتجر/المتصفح — **بلا تنزيل ولا تثبيت**.
 *
 * الترتيب: رابط الإصدار (عند فحص GitHub) أو المتجر (عند المصدر play)، ثم بديله،
 * ثم صفحة الويب للمتجر. الروابط المرفوضة (http، أو تنتهي بـ.apk) لا تُفتح أبداً.
 * لا يرمي أبداً: فشل الفتح يبقى صامتاً للمستدعي كي لا تتعطل الشاشة.
 */
export async function openUpdatePage(info: UpdateInfo): Promise<void> {
  const candidates: string[] = [];
  const preferStore = info?.source === 'play';
  const primary = info && isSafeWebUrl(info.url) ? info.url.trim() : '';
  const store = playStoreUrl();

  if (preferStore) {
    candidates.push(store);
    if (primary) candidates.push(primary);
  } else {
    if (primary) candidates.push(primary);
    candidates.push(store);
  }
  candidates.push(PLAY_STORE_HTTPS);

  const tried = new Set<string>();
  for (const url of candidates) {
    if (!url || tried.has(url)) continue;
    tried.add(url);
    try {
      const canOpen = await Linking.canOpenURL(url);
      if (!canOpen) continue;
      await Linking.openURL(url);
      return;
    } catch {
      // رابط غير مدعوم على هذا الجهاز — نجرّب البديل التالي
    }
  }
}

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
