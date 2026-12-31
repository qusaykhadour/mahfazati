import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import {
  saveCsvCopyQuiet,
  savePdfCopy,
  savePdfCopyQuiet,
  type FolderPermission,
  type SavedCopies,
} from './mahfazati-folder';

/**
 * Local exports only. The system share sheet is separate from the SAF folder
 * picker. Cache cleanup is best-effort and never removes saved copies.
 */

/** مهلة قبل مسح الملف النصي المؤقت — تكفي التطبيق المستلم لنسخ الملف */
const TEMP_CLEANUP_DELAY_MS = 30_000;

const CSV_MIME = 'text/csv';

/** الاسم البديل حين يكون الاسم المطلوب فارغاً بعد التنقية */
const FALLBACK_STEM = 'mahfazati-export';

/** عمر افتراضي يُعتبر بعده ملف التصدير في الكاش مخلفات: دقيقة واحدة */
const DEFAULT_SWEEP_AGE_MS = 60_000;

/** امتدادات ملفات التطبيق التي قد تبقى في الكاش: PDF وكشوف ونسخ احتياطية */
const TEMP_EXPORT_EXTS = ['.pdf', '.csv', '.mfz', '.json'] as const;
const protectedTempUris = new Set<string>();
let lastSharedStamp = 0;

/** نوع وحدة الملفات القديمة (Namespace الـ SAF والكتابة النصية يعيشان فيه) */
type LegacyModule = typeof import('expo-file-system/legacy');

/**
 * يستورد وحدة الملفات القديمة عند الطلب فقط — بنفس نمط mahfazati-folder.ts.
 * غياب الوحدة الأصلية (Node/jest) يعيد null بدل أن يرمي.
 */
function legacyModule(): LegacyModule | null {
  try {
    return require('expo-file-system/legacy') as LegacyModule;
  } catch {
    return null;
  }
}

/**
 * يضمن أن ينتهي اسم الملف بالامتداد المطلوب — بلا استثناء.
 *
 * سبب وجودها: أسماء التصدير تُبنى من نصوص مترجَمة («تقرير محفظتي»، «حركات محفظتي.csv»)
 * فقد تحمل امتداداً خاطئاً أو لا تحمل امتداداً؛ والملف الذي يصل المستخدم بلا `.pdf`
 * لا يفتحه أي قارئ. لذلك كل مسار حفظ يمرّر الاسم عليها أولاً.
 */
export function forceExtension(fileName: string, ext: string): string {
  const cleanExt = (ext.startsWith('.') ? ext : `.${ext}`).toLowerCase();
  const raw = typeof fileName === 'string' ? fileName.trim() : '';
  const stem = raw.replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[.\s]+$/, '');
  return `${stem || FALLBACK_STEM}${cleanExt}`;
}

/** يحذف ملفاً مؤقتاً عبر الواجهة القديمة — لا يرمي أبداً */
async function deleteTempFile(uri: string | null | undefined): Promise<void> {
  if (!uri) return;
  try {
    const legacy = legacyModule();
    if (!legacy) return;
    await legacy.deleteAsync(uri, { idempotent: true });
  } catch {
    // تعذّر الحذف (انعدام الوحدة الأصلية أو قيد استخدام) — لا نُفشل المشاركة بسببه
  }
}

async function releaseTempFile(uri: string | null): Promise<void> {
  if (!uri) return;
  await deleteTempFile(uri);
  protectedTempUris.delete(uri);
}

/** يمسح ملفاً نصياً مؤقتاً بعد مهلة قصيرة — التطبيق المستلم قد ينسخ المحتوى ببطء */
function scheduleTempCleanup(uri: string): void {
  try {
    setTimeout(() => {
      void releaseTempFile(uri);
    }, TEMP_CLEANUP_DELAY_MS);
  } catch {
    protectedTempUris.delete(uri);
  }
}

/**
 * هل الاسم من أسماء ملفاتنا؟ لا نحذف إلا ما نستطيع إثبات أن التطبيق نفسه أنشأه:
 * الاسم الموحّد `mahfazati-*`/`Mahfazati-*`، أو بادئة الطابع الزمني التي يضيفها
 * `shareTextFile` (`<ms>-`)، أو اسم التطبيق العربي داخل اسم التصدير القادم من الترجمة.
 */
function looksLikeOurTemp(name: string): boolean {
  if (typeof name !== 'string' || name.length === 0) return false;
  if (/^mahfazati[-_ ]/i.test(name)) return true;
  if (/^\d{10,}-/.test(name)) return true;
  return name.includes('محفظتي');
}

/** وقت آخر تعديل بالمللي ثانية، أو null إذا تعذّرت قراءته (لا نخمّن) */
function modifiedMs(file: File): number | null {
  try {
    const fresh = (file as File & { lastModified?: number | null }).lastModified;
    const legacyStamp = (file as File & { modificationTime?: number | null }).modificationTime;
    const stamp = typeof fresh === 'number' ? fresh : legacyStamp;
    return typeof stamp === 'number' && Number.isFinite(stamp) && stamp > 0 ? stamp : null;
  } catch {
    return null;
  }
}

/**
 * كنس مخلفات التصدير من كاش التطبيق — أقوى ضمانة ضد بقاء ملفات صريحة بعد مشاركة
 * فشلت في منتصفها (انهيار، إغلاق قسري، حذف مؤقت تعذّر).
 *
 * يحذف فقط ملفاً يجتمع فيه شرطان: (١) اسم من أسماء التطبيق المعروفة — فما لا نستطيع
 * إثبات أنه لنا لا نلمسه، و(٢) أقدم من `maxAgeMs` (افتراضياً دقيقة) كي لا يُحذف ملف
 * المشاركة الجارية. لا يرمي أبداً، ويعيد عدد الملفات المحذوفة فعلاً. في Jest/Node حيث
 * لا نظام ملفات أصلي يكون هذا الدعاء بلا أثر (يعيد ٠).
 */
export async function sweepTempExports(maxAgeMs: number = DEFAULT_SWEEP_AGE_MS): Promise<number> {
  let removed = 0;
  try {
    const age =
      typeof maxAgeMs === 'number' && Number.isFinite(maxAgeMs) && maxAgeMs >= 0
        ? maxAgeMs
        : DEFAULT_SWEEP_AGE_MS;
    const now = Date.now();
    const entries = Paths.cache.list();

    for (const entry of Array.isArray(entries) ? entries : []) {
      try {
        // المجلدات تُتجاهل دائماً: الحذف هنا للملفات النصية فقط
        if (!(entry instanceof File)) continue;
        if (protectedTempUris.has(entry.uri)) continue;
        const name = typeof entry.name === 'string' ? entry.name : '';
        if (!looksLikeOurTemp(name)) continue;
        const lower = name.toLowerCase();
        if (!TEMP_EXPORT_EXTS.some((ext) => lower.endsWith(ext))) continue;
        const stamp = modifiedMs(entry);
        // وقت مجهول = لا إثبات على القِدَم → نتخطّى الملف
        if (stamp === null || now - stamp < age) continue;
        entry.delete();
        removed += 1;
      } catch {
        // ملف واحد تعذّر حذفه (قيد استخدام) — نكمل على البقية
      }
    }
  } catch {
    // لا واجهة ملفات أصلية في هذه البيئة (Jest/Node/الويب) — الكنسة لا شيء
  }
  return removed;
}

/** يطلق الكنسة بلا انتظار: التنظيف لا يُفشل المشاركة ولا يؤخّرها */
function kickTempSweep(): void {
  try {
    void sweepTempExports().catch(() => {});
  } catch {
    // لا وعود/مؤقتات في هذه البيئة
  }
}

/**
 * Opens the share sheet for a PDF; a resolved share request is not proof of delivery.
 *
 * الترتيب المقصود: طباعة ← مشاركة ← نسخة في مجلد محفظتي ← حذف المؤقت في finally.
 * النسخة في المجلد تصدير يراه المستخدم صراحةً، أما نسخة الكاش فمؤقتة دائماً.
 */
export async function sharePdf(html: string, fileName: string): Promise<boolean> {
  let tempUri: string | null = null;
  // الاسم النهائي يُضمن امتداده `.pdf` قبل أي طباعة أو نسخ
  const pdfName = forceExtension(fileName, '.pdf');
  try {
    const printed = await Print.printToFileAsync({ html });
    tempUri = printed.uri || null;
    if (!tempUri) return false;
    protectedTempUris.add(tempUri);

    if (!(await Sharing.isAvailableAsync())) return false;

    await Sharing.shareAsync(tempUri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });

    // Best-effort permanent copy in the selected SAF folder, if any.
    try {
      await savePdfCopy(pdfName, tempUri);
    } catch {
      // فشل النسخة لا يُفشل المشاركة — التصدير تمّ بالفعل
    }

    return true;
  } catch {
    return false;
  } finally {
    await releaseTempFile(tempUri);
    // كنسة خلفية لأي مخلفات سابقة (بلا انتظار: لا تُبطئ المشاركة)
    kickTempSweep();
  }
}

/** Quiet PDF save; cache deletion is attempted immediately after the save attempt. */
export async function savePdfToFolders(
  html: string, fileName: string, permission?: FolderPermission | null
): Promise<SavedCopies> {
  let tempUri: string | null = null;
  // أي تقرير يُحفظ من الإعدادات يجب أن ينتهي بـ`.pdf` مهما كان نص الاسم القادم
  const pdfName = forceExtension(fileName, '.pdf');
  try {
    const printed = await Print.printToFileAsync({ html });
    tempUri = printed.uri || null;
    if (!tempUri) return { internal: null, external: null };
    protectedTempUris.add(tempUri);
    return await savePdfCopyQuiet(pdfName, tempUri, permission);
  } catch {
    return { internal: null, external: null };
  } finally {
    await releaseTempFile(tempUri);
    kickTempSweep();
  }
}

/** Compatibility wrappers for callers that only need any-destination success. */
export async function savePdfQuietly(html: string, fileName: string): Promise<boolean> {
  const saved = await savePdfToFolders(html, fileName);
  return !!(saved.internal || saved.external);
}

export function saveCsvToFolders(csv: string, fileName: string, permission?: FolderPermission | null): Promise<SavedCopies> {
  return saveCsvCopyQuiet(forceExtension(fileName, '.csv'), csv, permission);
}

export async function saveCsvQuietly(csv: string, fileName: string): Promise<boolean> {
  const saved = await saveCsvToFolders(csv, fileName);
  return !!(saved.internal || saved.external);
}

/** يحفظ CSV في ذاكرة التطبيق المؤقتة ثم يشاركه كملف محلي */
export async function shareCsv(csv: string, fileName: string): Promise<boolean> {
  return shareTextFile(csv, forceExtension(fileName, '.csv'), CSV_MIME);
}

/**
 * يكتب نصاً في ملف مؤقت ويشاركه عبر نافذة مشاركة النظام.
 * CSV, JSON, and encrypted MFZ use a 30-second best-effort deletion timer
 * after the share request settles, not a guarantee of delivery or deletion.
 */
export async function shareTextFile(
  text: string,
  fileName: string,
  mimeType = 'application/json'
): Promise<boolean> {
  let uri: string | null = null;
  let readyToShare = false;
  try {
    if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) return false;
    const safeName = fileName.replace(/[\\/:*?"<>|]/g, '_');
    const baseName = safeName || 'export.json';
    const finalName = /\.[A-Za-z0-9]{2,5}$/.test(baseName) ? baseName : `${baseName}.json`;
    lastSharedStamp = Math.max(Date.now(), lastSharedStamp + 1);
    const file = new File(Paths.cache, `${lastSharedStamp}-${finalName}`);
    uri = file.uri;
    protectedTempUris.add(uri);
    await file.write(text);
    readyToShare = true;
    await Sharing.shareAsync(uri, {
      mimeType,
      dialogTitle: fileName,
    });
    return true;
  } catch {
    return false;
  } finally {
    if (uri && readyToShare) scheduleTempCleanup(uri);
    else if (uri) await releaseTempFile(uri);
    kickTempSweep();
  }
}

/** نسخة احتياطية بصيغة JSON — اسم الملف يحمل التاريخ لتمييز النسخ */
export async function shareBackupJson(payload: string, dateStamp: string): Promise<boolean> {
  return shareTextFile(payload, `mahfazati-backup-${dateStamp}.json`, 'application/json');
}
