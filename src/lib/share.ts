import * as Print from 'expo-print';
import { requestNotice } from './confirm-queue';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import {
  decodeSafName,
  getFolderPermission,
  internalFolderUri,
  savePdfCopy,
  savePdfCopyQuiet,
} from './mahfazati-folder';

/**
 * المشاركة الخارجية للملفات المصدَّرة — بلا رفع لأي خادم.
 *
 * الملفات المؤقتة تُكتب في كاش التطبيق فقط، وتُمسح بعد المشاركة:
 * ‏PDF: النسخة المقصودة للمستخدم تُنسخ إلى مجلد «محفظتي» (بعد تصريح SAF)،
 * ونسخة الكاش تُحذف دائماً في finally حتى لا يبقى PDF مالي صريح في ذاكرة التطبيق.
 *
 * ملاحظة على المسار «الصامت» (بلا نافذة مشاركة): لا يُنشأ ملف مؤقت إطلاقاً —
 * النص يُكتب مباشرة في مجلد «محفظتي» الداخلي وفي مجلد SAF الخارجي عند وجود تصريح،
 * فلا حاجة لتنظيف مؤقتات، ولا تبقى نسخة نصية صريحة في الكاش.
 */

/** مهلة قبل مسح الملف النصي المؤقت — تكفي التطبيق المستلم لنسخ الملف */
const TEMP_CLEANUP_DELAY_MS = 30_000;

/** نوع CSV كما يعرفه نظام الملفات — يُستخدم في مجلد SAF الخارجي */
const CSV_MIME = 'text/csv';

/** حد طول جذع الاسم — يحمي من أسماء ملفات مفتعَلة ضخمة */
const MAX_STEM_LENGTH = 80;

/** الاسم البديل حين يكون الاسم المطلوب فارغاً بعد التنقية */
const FALLBACK_STEM = 'mahfazati-export';

/** عمر افتراضي يُعتبر بعده ملف التصدير في الكاش مخلفات: دقيقة واحدة */
const DEFAULT_SWEEP_AGE_MS = 60_000;

/** امتدادات ملفات التطبيق التي قد تبقى في الكاش: PDF وكشوف ونسخ احتياطية */
const TEMP_EXPORT_EXTS = ['.pdf', '.csv', '.mfz', '.json'] as const;

/** نوع وحدة الملفات القديمة (Namespace الـ SAF والكتابة النصية يعيشان فيه) */
type LegacyModule = typeof import('expo-file-system/legacy');

/**
 * يستورد وحدة الملفات القديمة عند الطلب فقط — بنفس نمط mahfazati-folder.ts.
 * غياب الوحدة الأصلية (Node/jest) يعيد null بدل أن يرمي.
 */
function legacyModule(): LegacyModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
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

/**
 * ينقّي اسماً نصياً للكتابة داخل مجلد «محفظتي»: بلا فواصل مسار ولا أحرف محجوزة،
 * بلا «..»، وبطول محدود — مع فرض الامتداد المطلوب في النهاية.
 */
function sanitizeTextName(fileName: string, ext: string): string {
  const forced = forceExtension(fileName, ext);
  const stem = forced.slice(0, Math.max(0, forced.length - ext.length));
  let clean = stem
    // أحرف تحكّم أو محارف غير مرئية تفتح باب التلاعب بالاسم
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.{2,}/g, '_')
    .replace(/^[.\s_]+/, '')
    .replace(/[.\s_]+$/, '');
  if (clean.length > MAX_STEM_LENGTH) {
    clean = clean.slice(0, MAX_STEM_LENGTH).replace(/[.\s_]+$/, '');
  }
  return `${clean || FALLBACK_STEM}${ext}`;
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
 * يكتب نصاً في مجلد «محفظتي» الداخلي (مساحة التطبيق المعزولة) — متاح دائماً
 * بلا تصريح. يعيد URI الملف، أو null عند الفشل.
 *
 * مكافئ نصي لـ`saveBackupQuiet`/`savePdfCopyQuiet` في mahfazati-folder.ts: تلك
 * الوحدة تقبل `.mfz` و`.pdf` فقط، والتصدير النصي (CSV) يحتاج مساراً خاصاً.
 */
async function writeInternalText(fileName: string, text: string): Promise<string | null> {
  try {
    const legacy = legacyModule();
    const dir = internalFolderUri();
    if (!legacy || !dir) return null;
    try {
      await legacy.makeDirectoryAsync(dir, { intermediates: true });
    } catch {
      // موجود مسبقاً — نكمل، فالكتابة هي الحكم
    }
    const target = `${dir}${fileName}`;
    await legacy.writeAsStringAsync(target, text, { encoding: 'utf8' });
    return target;
  } catch {
    return null;
  }
}

/**
 * يكتب نصاً في مجلد SAF الخارجي (بعد تصريح المستخدم) — يعيد URI أو null.
 * يحذف ملفاً بنفس الاسم أولاً لأن `createFileAsync` يفشل على ملف موجود.
 */
async function writeExternalText(
  fileName: string,
  text: string,
  mimeType: string
): Promise<string | null> {
  try {
    const permission = await getFolderPermission();
    if (!permission) return null;
    const legacy = legacyModule();
    const saf = legacy?.StorageAccessFramework;
    if (!legacy || !saf) return null;

    try {
      const entries = await saf.readDirectoryAsync(permission.uri);
      for (const entryUri of Array.isArray(entries) ? entries : []) {
        try {
          if (decodeSafName(entryUri) !== fileName) continue;
          await saf.deleteAsync(entryUri, { idempotent: true });
        } catch {
          // تعذّر حذف مدخل واحد — الإنشاء سيبلّغ عن الفشل بدل الكتابة فوق قديم
        }
      }
    } catch {
      // تعذّرت القراءة — نكمل بالمحاولة، والفشل يُعاد كـ null
    }

    const target = await saf.createFileAsync(permission.uri, fileName, mimeType);
    if (!target) return null;
    await saf.writeAsStringAsync(target, text, { encoding: 'utf8' });
    return target;
  } catch {
    return null;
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
  // الاسم النهائي يُضمن امتداده `.pdf` قبل أي طباعة أو نسخ
  const pdfName = forceExtension(fileName, '.pdf');
  try {
    const printed = await Print.printToFileAsync({ html });
    tempUri = printed.uri || null;
    if (!tempUri) return false;

    if (!(await Sharing.isAvailableAsync())) {
      // 🪟 v3.9.1: تعذّر فتح نافذة المشاركة — تنبيه بهوية التطبيق لا نافذة نظام
      void requestNotice(tempUri, { title: pdfName, icon: '📄' });
      return false;
    }

    await Sharing.shareAsync(tempUri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });

    // أفضل جهد: نسخة PDF مقصودة داخل مجلد محفظتي (تحتاج تصريح المجلد)
    try {
      await savePdfCopy(pdfName, tempUri);
    } catch {
      // فشل النسخة لا يُفشل المشاركة — التصدير تمّ بالفعل
    }

    return true;
  } finally {
    // الحذف في finally يجري قبل إتمام الوعد، فلا تبقى نسخة صريحة في الكاش
    await deleteTempFile(tempUri);
    // كنسة خلفية لأي مخلفات سابقة (بلا انتظار: لا تُبطئ المشاركة)
    kickTempSweep();
  }
}

/**
 * حفظ PDF هادئ بلا نافذة مشاركة: طباعة ← نسخ إلى مجلد «محفظتي» ← حذف المؤقت.
 * يعيد true إذا نجح حفظ نسخة واحدة على الأقل (داخلية أو خارجية).
 */
export async function savePdfQuietly(html: string, fileName: string): Promise<boolean> {
  let tempUri: string | null = null;
  // أي تقرير يُحفظ من الإعدادات يجب أن ينتهي بـ`.pdf` مهما كان نص الاسم القادم
  const pdfName = forceExtension(fileName, '.pdf');
  try {
    const printed = await Print.printToFileAsync({ html });
    tempUri = printed.uri || null;
    if (!tempUri) return false;
    const saved = await savePdfCopyQuiet(pdfName, tempUri);
    return !!(saved.internal || saved.external);
  } catch {
    return false;
  } finally {
    // حذف النسخة المؤقتة إجباري: PDF مالي لا يبقى في الكاش بعد الحفظ
    await deleteTempFile(tempUri);
    kickTempSweep();
  }
}

/**
 * حفظ CSV هادئ بلا نافذة مشاركة: كتابة مباشرة في مجلد «محفظتي» الداخلي،
 * ثم نسخة في مجلد SAF الخارجي عند وجود تصريح.
 *
 * لا ملف مؤقت ولا تنظيف: الملف يُكتب مرة واحدة في مكانه النهائي، فلا تبقى
 * نسخة من حركات المستخدم في كاش التطبيق.
 * يعيد true إذا نجح حفظ نسخة واحدة على الأقل (داخلية أو خارجية).
 */
export async function saveCsvQuietly(csv: string, fileName: string): Promise<boolean> {
  const text = typeof csv === 'string' ? csv : '';
  // لا نص = لا ملف: لا نكتب ملفاً فارغاً ثم نبلّغ «تم الحفظ»
  if (!text.trim()) return false;
  const name = sanitizeTextName(fileName, '.csv');
  const internal = await writeInternalText(name, text);
  const external = await writeExternalText(name, text, CSV_MIME);
  return !!(internal || external);
}

/** يحفظ CSV في ذاكرة التطبيق المؤقتة ثم يشاركه كملف محلي */
export async function shareCsv(csv: string, fileName: string): Promise<boolean> {
  const shared = await shareTextFile(csv, fileName, CSV_MIME);
  // كنسة في نهاية مسار CSV تحديداً: الملف النصي هو الأخطر إن بقي
  kickTempSweep();
  return shared;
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
    // كنسة فورية خلفية لمخلفات سابقة: الملف الحالي أحدث من المهلة فلا يُمَس
    kickTempSweep();
  }
}

/** نسخة احتياطية بصيغة JSON — اسم الملف يحمل التاريخ لتمييز النسخ */
export async function shareBackupJson(payload: string, dateStamp: string): Promise<boolean> {
  return shareTextFile(payload, `mahfazati-backup-${dateStamp}.json`, 'application/json');
}
