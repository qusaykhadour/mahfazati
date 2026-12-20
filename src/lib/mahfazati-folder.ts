import AsyncStorage from '@react-native-async-storage/async-storage';
import { boundedBackupText, validBackupSize } from './backup-bounds';

/**
 * مجلد «محفظتي» على ذاكرة الهاتف — عبر Storage Access Framework في أندرويد.
 *
 * الفكرة: المستخدم يمنح التطبيق تصريحاً على مجلد واحد اسمه Mahfazati في الجذر،
 * فتُحفظ فيه النسخ المشفّرة (‎.mfz) وملفات PDF المصدَّرة. التصريح يُحفظ مرة واحدة
 * في AsyncStorage، ويُعاد التحقق منه في كل تشغيل؛ فإن سُحب (حُذف المجلد أو أُلغي
 * التصريح من إعدادات النظام) نمسح الـ URI المحفوظ ونطلب التصريح من جديد.
 *
 * كل المسارات هنا content:// (SAF) لا مسارات ملفات حقيقية، وكل وحدة نظام تُحمَّل
 * عبر require **داخل** الدالة — بنفس نمط receipts.ts و cleanup.ts — حتى تبقى الوحدة
 * قابلة للتحميل في Node/jest حيث لا توجد وحدات أصلية. ولا دالة هنا ترمي استثناءً
 * أبداً: الفشل يُعاد كـ null أو [] كي لا تتعطل شاشة الإعدادات.
 */

/** اسم المجلد الذي يطلبه التطبيق من المستخدم في جذر الذاكرة */
export const MFZ_FOLDER_NAME = 'Mahfazati';

/** مفتاح تخزين تصريح المجلد في AsyncStorage */
export const FOLDER_KEY = 'mahfazati.folder.uri.v1';

/** تصريح مجلد محفوظ — الوقت بالمللي ثانية لتمييزه عند التشخيص */
export interface FolderPermission {
  uri: string;
  grantedAt: number;
}

/** نسخة احتياطية واحدة داخل المجلد */
export interface FolderEntry {
  name: string;
  uri: string;
}

/** نوع امتداد مدعوم داخل المجلد */
type SupportedExt = '.mfz' | '.pdf';

/** شكل نتيجة منتقي المجلدات كما يعيدها SAF (‎granted وحدها مضمونة) */
type DirectoryPermissionResult = { granted: boolean; directoryUri?: string };

/** نوع وحدة الملفات القديمة (Namespace الـ SAF يعيش فيها فقط) */
type LegacyModule = typeof import('expo-file-system/legacy');

/** حدود طول الاسم — تحمي من أسماء ملفات ضخمة أو مفتعَلة */
const MAX_NAME_LENGTH = 120;
const MAX_STEM_LENGTH = 80;

/** ذاكرة داخلية لآخر URI معروف — تُقرأ متزامنة من الواجهة */
let cachedUri: string | null = null;

/**
 * يستورد وحدة expo-file-system القديمة عند الطلب فقط.
 * غياب الوحدة الأصلية (Node/jest) يعيد null بدل أن يرمي.
 */
function legacyModule(): LegacyModule | null {
  try {
    return require('expo-file-system/legacy') as LegacyModule;
  } catch {
    return null;
  }
}

/** namespace الـ SAF إن توفّر، وإلا null */
function safModule(legacy: LegacyModule | null): LegacyModule['StorageAccessFramework'] | null {
  try {
    if (!legacy || !legacy.StorageAccessFramework) return null;
    return legacy.StorageAccessFramework;
  } catch {
    return null;
  }
}

/** آخر URI محفوظ في الذاكرة — null قبل أول قراءة أو بعد المسح */
export function getCachedFolderUri(): string | null {
  return cachedUri;
}

/**
 * آخر مقطع في مسار URI بشكل آمن ومقروء.
 * SAF يعيد شيئاً مثل
 * content://…/document/primary%3AMahfazati%2Fbackup.mfz
 * فالمقطع الأخير يبقى مرمَّزاً، وبعد فكّه يظهر كـ primary:Mahfazati/backup.mfz،
 * فنأخذ ما بعد آخر «/» ثم ما بعد آخر «:» لنحصل على الاسم وحده.
 */
export function decodeSafName(uri: string): string {
  try {
    if (typeof uri !== 'string') return '';
    // الاستعلام/الجزء لا ينتميان لاسم الملف
    const withoutQuery = uri.split('?')[0].split('#')[0];
    const segments = withoutQuery.split('/').filter((part) => part.length > 0);
    if (segments.length === 0) return '';
    let decoded = segments[segments.length - 1];
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      // ترميز تالف — نكمل بالخام
    }
    const afterSlash = decoded.split('/').filter((part) => part.length > 0);
    if (afterSlash.length === 0) return '';
    const last = afterSlash[afterSlash.length - 1];
    const afterColon = last.includes(':') ? last.slice(last.lastIndexOf(':') + 1) : last;
    const clean = afterColon.trim();
    if (!clean || clean === '.' || clean === '..') return '';
    return clean;
  } catch {
    return '';
  }
}

/**
 * هل الاسم نسخة احتياطية مشفّرة صالحة؟
 * نرفض أي فاصل مسار أو «..» أو اسم مخفي، ونقبل الامتداد .mfz فقط (أي حالة أحرف).
 */
export function isBackupName(name: string): boolean {
  try {
    if (typeof name !== 'string') return false;
    const clean = name.trim();
    if (!clean || clean.length > MAX_NAME_LENGTH) return false;
    if (/[\\/]/.test(clean)) return false;
    if (clean.includes('..')) return false;
    if (clean.startsWith('.')) return false;
    // أحرف تحكّم أو محارف غير مرئية تفتح باب التلاعب بالاسم
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u001F\u007F]/.test(clean)) return false;
    return /\.mfz$/i.test(clean);
  } catch {
    return false;
  }
}

/**
 * اسم ملف آمن للكتابة داخل المجلد: بلا فواصل مسار ولا أحرف محجوزة،
 * بلا «..»، وبلا اسم فارغ — مع الحفاظ على امتداد .mfz أو .pdf إن وُجد.
 */
export function sanitizeFileName(name: string): string {
  try {
    const raw = typeof name === 'string' ? name.trim() : '';
    const extMatch = /\.(mfz|pdf)$/i.exec(raw);
    const ext: SupportedExt = extMatch ? (`.${extMatch[1].toLowerCase()}` as SupportedExt) : '.mfz';
    let stem = extMatch ? raw.slice(0, extMatch.index) : raw;

    // أحرف تحكّم ← فراغ، ثم الفواصل والمحارف المحجوزة في أنظمة الملفات ← «_»
    // eslint-disable-next-line no-control-regex
    stem = stem.replace(/[\u0000-\u001F\u007F]/g, ' ');
    stem = stem.replace(/[\\/:*?"<>|]/g, '_');
    stem = stem.replace(/\s+/g, ' ').trim();
    stem = stem.replace(/\.{2,}/g, '_');
    stem = stem.replace(/_+/g, '_');
    stem = stem.replace(/^[.\s_]+/, '').replace(/[.\s_]+$/, '');

    if (stem.length > MAX_STEM_LENGTH) {
      stem = stem.slice(0, MAX_STEM_LENGTH).replace(/[.\s_]+$/, '');
    }
    if (!stem) stem = 'mahfazati-backup';

    return `${stem}${ext}`;
  } catch {
    return `mahfazati-backup.mfz`;
  }
}

/** يبدّل الامتداد المطلوب مع الإبقاء على بقية الاسم — للنسخ والـ PDF */
function forceExtension(fileName: string, ext: SupportedExt): string {
  const withoutKnownExt = fileName.replace(/\.(mfz|pdf)$/i, '');
  const stem = withoutKnownExt.replace(/[.\s_]+$/, '') || 'mahfazati-backup';
  return `${stem}${ext}`;
}

/** يقرأ التصريح المحفوظ — null إن لم يوجد أو كان تالفاً (ونمسح التالف) */
export async function getFolderPermission(): Promise<FolderPermission | null> {
  try {
    const raw = await AsyncStorage.getItem(FOLDER_KEY);
    if (!raw) {
      cachedUri = null;
      return null;
    }
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
    const record = parsed && typeof parsed === 'object' ? (parsed as Partial<FolderPermission>) : null;
    const uri = record && typeof record.uri === 'string' ? record.uri.trim() : '';
    if (!uri) {
      await clearFolderPermission();
      return null;
    }
    const grantedAt =
      record && typeof record.grantedAt === 'number' && Number.isFinite(record.grantedAt)
        ? record.grantedAt
        : 0;
    cachedUri = uri;
    return { uri, grantedAt };
  } catch {
    return null;
  }
}

/**
 * هل المجلد ما زال مقروءاً؟ الرفض من النظام يعني سحب التصريح.
 * تعيد null حين لا تتوفر أداة القراءة (بيئة بلا SAF) — أي «لا نعرف»، وهنا لا نمسح شيئاً.
 */
async function isFolderReachable(uri: string, legacy: LegacyModule | null): Promise<boolean | null> {
  const saf = safModule(legacy);
  const reader = saf && typeof saf.readDirectoryAsync === 'function' ? saf.readDirectoryAsync : null;
  if (!reader) return null;
  try {
    await reader(uri);
    return true;
  } catch {
    return false;
  }
}

/**
 * التهيئة: يقرأ URI محفوظاً ثم يتحقق أن النظام ما زال يسمح بقراءة المجلد.
 * إن سُحب التصريح أو حُذف المجلد نمسح المحفوظ ونعيد null حتى تطلب الواجهة تصريحاً.
 */
export async function initFolder(): Promise<FolderPermission | null> {
  try {
    const permission = await getFolderPermission();
    if (!permission) return null;
    const legacy = legacyModule();
    // لا نمسح تصريحاً قائماً لمجرد أننا لا نستطيع التحقق منه (بيئة بلا وحدة أصلية)
    if (!legacy) return null;
    const reachable = await isFolderReachable(permission.uri, legacy);
    // المسح فقط عند رفض قراءة صريح من النظام — لا لمجرد أننا لا نستطيع التحقق
    if (reachable === false) {
      await clearFolderPermission();
      return null;
    }
    return permission;
  } catch {
    return null;
  }
}

/** SAF: يفتح منتقي المجلدات. يعيد null إن رفض المستخدم أو تعذّر */
export async function requestFolderPermission(): Promise<FolderPermission | null> {
  try {
    const legacy = legacyModule();
    if (!legacy) return null;
    const saf = safModule(legacy);
    if (!saf || typeof saf.requestDirectoryPermissionsAsync !== 'function') return null;

    let result: DirectoryPermissionResult | null = null;
    // نبدأ على المجلد المطلوب إن أمكن — المنتقي يفتح على جذر الجهاز في كل الأحوال
    const initialUrl = initialTreeUri(saf);
    if (initialUrl) {
      try {
        result = await saf.requestDirectoryPermissionsAsync(initialUrl);
      } catch {
        result = null;
      }
    }
    if (!result) result = await saf.requestDirectoryPermissionsAsync(null);
    if (!result || !result.granted) return null;

    const uri = typeof result.directoryUri === 'string' ? result.directoryUri.trim() : '';
    if (!uri) return null;

    // قد يختار المستخدم مجلداً آخر — نقبله (قراره بيده) ونتوقف عن الإصرار على الاسم
    const permission: FolderPermission = { uri, grantedAt: Date.now() };
    await AsyncStorage.setItem(FOLDER_KEY, JSON.stringify(permission));
    cachedUri = uri;
    return permission;
  } catch {
    return null;
  }
}

/** URI المجلد Mahfazati في الجذر — يُستخدم كتلميح افتتاح للمنتقي فقط */
function initialTreeUri(saf: LegacyModule['StorageAccessFramework']): string | null {
  try {
    const build = saf.getUriForDirectoryInRoot;
    if (typeof build !== 'function') return null;
    const uri = build(MFZ_FOLDER_NAME);
    return typeof uri === 'string' && uri.length > 0 ? uri : null;
  } catch {
    return null;
  }
}

/** يمسح التصريح المحفوظ وذاكرة الـ URI — لا يرمي أبداً */
export async function clearFolderPermission(): Promise<void> {
  try {
    cachedUri = null;
    await AsyncStorage.removeItem(FOLDER_KEY);
  } catch {
    // التخزين معطّل — الذاكرة الداخلية مسحت على أي حال
  }
}

/** يحذف ملفاً بنفس الاسم قبل الإنشاء — createFileAsync يفشل على ملف موجود */
async function removeExisting(
  saf: LegacyModule['StorageAccessFramework'],
  dirUri: string,
  fileName: string
): Promise<void> {
  try {
    const entries = await saf.readDirectoryAsync(dirUri);
    if (!Array.isArray(entries)) return;
    for (const entryUri of entries) {
      try {
        if (decodeSafName(entryUri) !== fileName) continue;
        await saf.deleteAsync(entryUri, { idempotent: true });
      } catch {
        // تعذّر حذف مدخل واحد — الإنشاء سيبلغ عن الفشل بدلاً من الكتابة فوق قديم
      }
    }
  } catch {
    // تعذّرت القراءة — الإنشاء سيرمي وسنرد null
  }
}

/**
 * النسخ الاحتياطية داخل المجلد فقط (‎.mfz)، الأحدث أولاً.
 * SAF لا يعطي وقت تعديل لملفات content:// دائماً، فإن غاب نرتب بالاسم تنازلياً
 * (الأسماء تحمل التاريخ مثل mahfazati-2026-12-07.mfz) — ترتيب تقريبي كافٍ.
 */
export async function listBackups(): Promise<FolderEntry[]> {
  try {
    const permission = await initFolder();
    if (!permission) return [];
    const legacy = legacyModule();
    const saf = safModule(legacy);
    if (!legacy || !saf) return [];

    const entries = await saf.readDirectoryAsync(permission.uri);
    if (!Array.isArray(entries)) return [];

    const collected: Array<{ entry: FolderEntry; mtime: number }> = [];
    for (const entryUri of entries) {
      try {
        const name = decodeSafName(entryUri);
        if (!isBackupName(name)) continue;
        let mtime = 0;
        try {
          const info = await legacy.getInfoAsync(entryUri);
          if (info.exists && !info.isDirectory && typeof info.modificationTime === 'number') {
            mtime = info.modificationTime;
          }
        } catch {
          // وقت التعديل غير متاح لهذا المدخل — نكمل بالاسم
        }
        collected.push({ entry: { name, uri: entryUri }, mtime });
      } catch {
        // مدخل تالف أو URI غير قابل للقراءة — نتجاوزه
      }
    }

    collected.sort((a, b) => {
      if (b.mtime !== a.mtime) return b.mtime - a.mtime;
      return b.entry.name.localeCompare(a.entry.name);
    });
    return collected.map((item) => item.entry);
  } catch {
    return [];
  }
}

/**
 * يكتب نسخة احتياطية باسمها داخل المجلد (ينشئها أو يستبدل القديمة بنفس الاسم).
 * يعيد URI الملف المكتوب، أو null عند غياب التصريح أو أي فشل.
 */
export async function saveBackup(name: string, content: string): Promise<string | null> {
  try {
    const fileName = forceExtension(sanitizeFileName(name), '.mfz');
    if (!isBackupName(fileName) || !boundedBackupText(content)) return null;
    const permission = await getFolderPermission();
    if (!permission) return null;
    const legacy = legacyModule();
    const saf = safModule(legacy);
    if (!saf) return null;

    const entries = await saf.readDirectoryAsync(permission.uri);
    const duplicate = entries.some(entry => decodeSafName(entry) === fileName);
    const nextName = duplicate ? fileName.slice(0, -4) + '-' + Date.now() + '.mfz' : fileName;
    if (!isBackupName(nextName)) return null;
    const target = await saf.createFileAsync(
      permission.uri,
      nextName,
      'application/octet-stream'
    );
    if (!target) return null;
    if (entries.includes(target)) return null;
    try {
      await saf.writeAsStringAsync(target, content, { encoding: 'utf8' });
      if (await saf.readAsStringAsync(target, { encoding: 'utf8' }) !== content) throw Error('backup-readback');
      return target;
    } catch {
      await saf.deleteAsync(target, { idempotent: true }).catch(() => undefined);
      return null;
    }
  } catch {
    return null;
  }
}

/** يقرأ نصاً من أي URI يمنحه النظام (‎.mfz محفوظ في المجلد) — null عند الفشل */
export async function readText(uri: string): Promise<string | null> {
  try {
    if (typeof uri !== 'string' || !/^(content|file):\/\//i.test(uri) || Array.from(uri).some(c => c.charCodeAt(0) < 32)) return null;
    const legacy = legacyModule();
    if (!legacy) return null;
    const info = await legacy.getInfoAsync(uri);
    if (!info.exists || info.isDirectory || !validBackupSize(info.size)) return null;
    const text = await legacy.readAsStringAsync(uri, { encoding: 'utf8' });
    return boundedBackupText(text) ? text : null;
  } catch {
    return null;
  }
}

/**
 * ينسخ PDF من الكاش إلى المجلد عبر base64 (نسخة مقصودة للمستخدم، لا نص عادي دائم
 * في كاش التطبيق). يعيد URI النسخة، أو null إن لم يوجد تصريح أو تعذّرت الكتابة.
 */
export async function savePdfCopy(name: string, sourceUri: string): Promise<string | null> {
  try {
    if (typeof sourceUri !== 'string' || !sourceUri.trim()) return null;
    const fileName = forceExtension(sanitizeFileName(name), '.pdf');
    const permission = await getFolderPermission();
    if (!permission) return null;
    const legacy = legacyModule();
    const saf = safModule(legacy);
    if (!legacy || !saf) return null;

    const base64 = await legacy.readAsStringAsync(sourceUri, { encoding: 'base64' });
    if (typeof base64 !== 'string' || !base64) return null;

    await removeExisting(saf, permission.uri, fileName);
    const target = await saf.createFileAsync(permission.uri, fileName, 'application/pdf');
    if (!target) return null;
    await saf.writeAsStringAsync(target, base64, { encoding: 'base64' });
    return target;
  } catch {
    return null;
  }
}

/* ==================== المجلد الداخلي (دائماً متاح، بلا تصريح) ==================== */

/**
 * مجلد «محفظتي» داخل مساحة التطبيق المعزولة — لا يحتاج أي تصريح من المستخدم،
 * فهو موجود دائماً. مجلد SAF الخارجي اختياري وفوقه طبقة إضافية فقط.
 */
export function internalFolderUri(): string | null {
  try {
    const doc = legacyModule()?.documentDirectory;
    if (!doc) return null;
    const base = doc.endsWith('/') ? doc : `${doc}/`;
    return `${base}${MFZ_FOLDER_NAME}/`;
  } catch {
    return null;
  }
}

/** ينشئ المجلد الداخلي عند الطلب ويعيد وحدته ومساره — null إن تعذّر */
async function ensureInternalFolder(): Promise<{ legacy: LegacyModule; dir: string } | null> {
  try {
    const legacy = legacyModule();
    const dir = internalFolderUri();
    if (!legacy || !dir) return null;
    try {
      await legacy.makeDirectoryAsync(dir, { intermediates: true });
    } catch {
      // موجود مسبقاً — نكمل، فالكتابة هي الحكم
    }
    return { legacy, dir };
  } catch {
    return null;
  }
}

/** وقت تعديل تقريبي لأي URI — صفر حين لا يوفّره النظام */
async function mtimeOf(legacy: LegacyModule | null, uri: string): Promise<number> {
  try {
    const info = await legacy?.getInfoAsync(uri);
    if (info && info.exists && !info.isDirectory && typeof info.modificationTime === 'number') {
      return info.modificationTime;
    }
    return 0;
  } catch {
    return 0;
  }
}

/** يكتب نصاً في المجلد الداخلي باسم آمن — URI الملف أو null */
async function writeInternal(fileName: string, content: string): Promise<string | null> {
  try {
    if (!isBackupName(fileName)) return null;
    const prepared = await ensureInternalFolder();
    if (!prepared) return null;
    if (!boundedBackupText(content)) return null;
    const current = await prepared.legacy.getInfoAsync(prepared.dir + fileName);
    const target = prepared.dir + (current.exists ? fileName.slice(0, -4) + '-' + Date.now() + '.mfz' : fileName);
    if (current.exists && (await prepared.legacy.getInfoAsync(target)).exists) return null;
    try {
      await prepared.legacy.writeAsStringAsync(target, content, { encoding: 'utf8' });
      if (await readText(target) !== content) throw Error('backup-readback');
      return target;
    } catch {
      await prepared.legacy.deleteAsync(target, { idempotent: true }).catch(() => undefined);
      return null;
    }
  } catch {
    return null;
  }
}

/**
 * حفظ صامت لنسخة احتياطية: الداخلي دائماً، والخارجي عند وجود تصريح SAF.
 * لا نافذة مشاركة ولا سؤال — تُستدعى من النسخ التلقائي/الصامت.
 */
export async function saveBackupQuiet(
  name: string,
  content: string
): Promise<{ internal: string | null; external: string | null }> {
  const fileName = forceExtension(sanitizeFileName(name), '.mfz');
  const text = typeof content === 'string' ? content : '';
  const internal = await writeInternal(fileName, text);
  let external: string | null = null;
  try {
    external = await saveBackup(fileName, text);
  } catch {
    external = null;
  }
  return { internal, external };
}

/**
 * لقطات `serializeSnapshot` (مفاتيح جلسة الجلسة المشتقة) تُكتب بالاسم
 * `mahfazati-<slug>-YYYYMMDD-HHmm-seq.mfz`؛ لا يمكن فكّها بعبارة المستخدم،
 * فلا يجوز عرضها ضمن النسخ القابلة للاسترجاع.
 */
const SESSION_SNAPSHOT_NAME_RE = /^mahfazati-([A-Za-z0-9-]+)-(\d{8})-(\d{4})-(\d{3})\.mfz$/;

/** هل الاسم لقطة جلسة غير قابلة للاسترجاع بعبارة المستخدم؟ */
export function isSessionSnapshotName(name: string): boolean {
  return typeof name === 'string' && SESSION_SNAPSHOT_NAME_RE.test(name);
}

/**
 * كل النسخ الاحتياطية (‎.mfz) من المجلدين: الداخلي أولاً (file://) ثم الخارجي
 * (content://)، بلا تكرار بالاسم — الداخلية تُعتبر النسخة الحاكمة عند التطابق.
 * تُستبعد لقطات الجلسة غير القابلة للاسترجاع من القائمة.
 */
export async function listAllBackups(): Promise<FolderEntry[]> {
  const collected: Array<{ entry: FolderEntry; mtime: number }> = [];
  const seen = new Set<string>();

  try {
    const prepared = await ensureInternalFolder();
    if (prepared) {
      const names = await prepared.legacy.readDirectoryAsync(prepared.dir);
      for (const rawName of Array.isArray(names) ? names : []) {
        const name = decodeSafName(String(rawName));
        if (!name || !isBackupName(name) || isSessionSnapshotName(name) || seen.has(name)) continue;
        seen.add(name);
        const uri = `${prepared.dir}${name}`;
        collected.push({ entry: { name, uri }, mtime: await mtimeOf(prepared.legacy, uri) });
      }
    }
  } catch {
    // تعذّرت قراءة الداخلي — نكمل بالخارجي فقط
  }

  try {
    const external = await listBackups();
    for (const entry of external) {
      if (!entry || !isBackupName(entry.name) || isSessionSnapshotName(entry.name) || seen.has(entry.name)) {
        continue;
      }
      seen.add(entry.name);
      collected.push({ entry, mtime: await mtimeOf(legacyModule(), entry.uri) });
    }
  } catch {
    // تعذّرت قراءة الخارجي — الداخلي يكفي
  }

  collected.sort((a, b) => {
    if (b.mtime !== a.mtime) return b.mtime - a.mtime;
    return b.entry.name.localeCompare(a.entry.name);
  });
  return collected.map((item) => item.entry);
}

/**
 * يقرأ نصاً من: اسم مجرّد (المجلد الداخلي)، `file://` أو `content://`.
 * أي شكل آخر أو فشل قراءة يعيد null — لا يرمي أبداً.
 */
export async function readAnyText(uriOrName: string): Promise<string | null> {
  try {
    const input = typeof uriOrName === 'string' ? uriOrName.trim() : '';
    if (!input) return null;
    if (/^(content|file):\/\//i.test(input)) return readText(input);
    if (!isBackupName(input)) return null;
    const prepared = await ensureInternalFolder();
    if (!prepared) return null;
    return readText(`${prepared.dir}${input}`);
  } catch {
    return null;
  }
}

/** هل الـ URI يشير لمجلد «محفظتي» الداخلي؟ */
export function isInternalUri(uri: string): boolean {
  try {
    if (typeof uri !== 'string' || !uri) return false;
    const dir = internalFolderUri();
    if (dir && uri.startsWith(dir)) return true;
    // مسار ملف داخلي بلا معرفة documentDirectory (بيئة غير أصلية)
    return /^file:\/\//i.test(uri) && uri.includes(`/${MFZ_FOLDER_NAME}/`);
  } catch {
    return false;
  }
}

/**
 * نسخة PDF صامتة: الداخلي دائماً ثم الخارجي عند التصريح.
 * تُستخدم من `savePdfQuietly` — لا نافذة مشاركة إطلاقاً.
 */
export async function savePdfCopyQuiet(
  name: string,
  sourceUri: string
): Promise<{ internal: string | null; external: string | null }> {
  let internal: string | null = null;
  try {
    if (typeof sourceUri === 'string' && sourceUri.trim()) {
      const fileName = forceExtension(sanitizeFileName(name), '.pdf');
      const prepared = await ensureInternalFolder();
      if (prepared) {
        const base64 = await prepared.legacy.readAsStringAsync(sourceUri, { encoding: 'base64' });
        if (typeof base64 === 'string' && base64) {
          const target = `${prepared.dir}${fileName}`;
          await prepared.legacy.writeAsStringAsync(target, base64, { encoding: 'base64' });
          internal = target;
        }
      }
    }
  } catch {
    internal = null;
  }

  let external: string | null = null;
  try {
    external = await savePdfCopy(name, sourceUri);
  } catch {
    external = null;
  }
  return { internal, external };
}

/** تصفير الذاكرة الداخلية للاختبارات فقط — لا يُستدعى من التطبيق */
export function __resetFolderStateForTests(): void {
  cachedUri = null;
}
