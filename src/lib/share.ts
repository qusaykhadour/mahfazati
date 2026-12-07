import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { Alert, Platform } from 'react-native';

import { savePdfCopy, savePdfCopyQuiet } from './mahfazati-folder';

/**
 * المشاركة الخارجية للملفات المصدَّرة — بلا رفع لأي خادم.
 *
 * الملفات المؤقتة تُكتب في كاش التطبيق فقط، وتُمسح بعد المشاركة:
 * ‏PDF: النسخة المقصودة للمستخدم تُنسخ إلى مجلد «محفظتي» (بعد تصريح SAF)،
 * ونسخة الكاش تُحذف دائماً في finally حتى لا يبقى PDF مالي صريح في ذاكرة التطبيق.
 */

/** مهلة قبل مسح الملف النصي المؤقت — تكفي التطبيق المستلم لنسخ الملف */
const TEMP_CLEANUP_DELAY_MS = 30_000;

/** يحذف ملفاً مؤقتاً عبر الواجهة القديمة — لا يرمي أبداً */
async function deleteTempFile(uri: string | null | undefined): Promise<void> {
  if (!uri) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const LegacyFS = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
    await LegacyFS.deleteAsync(uri, { idempotent: true });
  } catch {
    // تعذّر الحذف (انعدام الوحدة الأصلية أو قيد استخدام) — لا نُفشل المشاركة بسببه
  }
}

/** يمسح ملفاً نصياً مؤقتاً بعد مهلة قصيرة — التطبيق المستلم قد ينسخ المحتوى ببطء */
function scheduleTempCleanup(uri: string): void {
  try {
    setTimeout(() => {
      void deleteTempFile(uri);
    }, TEMP_CLEANUP_DELAY_MS);
  } catch {
    // لا مؤقتات في هذه البيئة — يبقى الملف حتى تنظيف الكاش
  }
}

/**
 * يولّد PDF من HTML ويشاركه — يعيد true عند نجاح المشاركة.
 *
 * الترتيب المقصود: طباعة ← مشاركة ← نسخة في مجلد محفظتي ← حذف المؤقت في finally.
 * النسخة في المجلد تصدير يراه المستخدم صراحةً، أما نسخة الكاش فمؤقتة دائماً.
 */
export async function sharePdf(html: string, fileName: string): Promise<boolean> {
  let tempUri: string | null = null;
  try {
    const printed = await Print.printToFileAsync({ html });
    tempUri = printed.uri || null;
    if (!tempUri) return false;

    if (!(await Sharing.isAvailableAsync())) {
      Alert.alert(fileName, tempUri);
      return false;
    }

    await Sharing.shareAsync(tempUri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });

    // أفضل جهد: نسخة PDF مقصودة داخل مجلد محفظتي (تحتاج تصريح المجلد)
    try {
      await savePdfCopy(fileName, tempUri);
    } catch {
      // فشل النسخة لا يُفشل المشاركة — التصدير تمّ بالفعل
    }

    return true;
  } finally {
    // الحذف في finally يجري قبل إتمام الوعد، فلا تبقى نسخة صريحة في الكاش
    await deleteTempFile(tempUri);
  }
}

/**
 * حفظ PDF هادئ بلا نافذة مشاركة: طباعة ← نسخ إلى مجلد «محفظتي» ← حذف المؤقت.
 * يعيد true إذا نجح حفظ نسخة واحدة على الأقل (داخلية أو خارجية).
 */
export async function savePdfQuietly(html: string, fileName: string): Promise<boolean> {
  let tempUri: string | null = null;
  try {
    const printed = await Print.printToFileAsync({ html });
    tempUri = printed.uri || null;
    if (!tempUri) return false;
    const saved = await savePdfCopyQuiet(fileName, tempUri);
    return !!(saved.internal || saved.external);
  } catch {
    return false;
  } finally {
    // حذف النسخة المؤقتة إجباري: PDF مالي لا يبقى في الكاش بعد الحفظ
    await deleteTempFile(tempUri);
  }
}

/** يحفظ CSV في ذاكرة التطبيق المؤقتة ثم يشاركه كملف محلي */
export async function shareCsv(csv: string, fileName: string): Promise<boolean> {
  return shareTextFile(csv, fileName, 'text/csv');
}

/**
 * يكتب نصاً في ملف مؤقت ويشاركه عبر نافذة مشاركة النظام.
 * يُستخدم للنسخ الاحتياطية (‎.json) وللتصدير النصي عموماً — بلا رفع لأي خادم.
 * الملف المؤقت يُبرمَج حذفه بعد مهلة قصيرة كي لا يبقى نص صريح في الكاش،
 * مع إبقائه متاحاً للتطبيق المستلم أثناء النسخ.
 */
export async function shareTextFile(
  text: string,
  fileName: string,
  mimeType = 'application/json'
): Promise<boolean> {
  if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) return false;
  const safeName = fileName.replace(/[\\/:*?"<>|]/g, '_');
  const baseName = safeName || 'export.json';
  const hasExt = /\.[A-Za-z0-9]{2,5}$/.test(baseName);
  const finalName = hasExt ? baseName : `${baseName}.json`;
  const file = new File(Paths.cache, `${Date.now()}-${finalName}`);
  await file.write(text);
  try {
    await Sharing.shareAsync(file.uri, {
      mimeType,
      dialogTitle: fileName,
    });
    return true;
  } finally {
    scheduleTempCleanup(file.uri);
  }
}

/** نسخة احتياطية بصيغة JSON — اسم الملف يحمل التاريخ لتمييز النسخ */
export async function shareBackupJson(payload: string, dateStamp: string): Promise<boolean> {
  return shareTextFile(payload, `mahfazati-backup-${dateStamp}.json`, 'application/json');
}
