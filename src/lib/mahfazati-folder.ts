import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { boundedBackupText, validBackupSize } from './backup-bounds';

/**
 * Verified export writes to the private Mahfazati folder and the optional
 * Android SAF folder selected by the user. Mahfazati is only a picker hint.
 */

/** Private directory name and optional hint for the Android folder picker. */
export const MFZ_FOLDER_NAME = 'Mahfazati';

/** مفتاح تخزين تصريح المجلد في AsyncStorage */
export const FOLDER_KEY = 'mahfazati.folder.uri.v1';

/** تصريح مجلد محفوظ — الوقت بالمللي ثانية لتمييزه عند التشخيص */
export interface FolderPermission {
  uri: string;
  grantedAt: number;
}

export type FolderSelection =
  | { status: 'selected'; permission: FolderPermission }
  | { status: 'cancelled' | 'failed' };

export interface SavedCopies {
  internal: string | null;
  external: string | null;
}

/** نسخة احتياطية واحدة داخل المجلد */
export interface FolderEntry {
  name: string;
  uri: string;
}

/** نوع امتداد مدعوم داخل المجلد */
type SupportedExt = '.mfz' | '.pdf' | '.csv';
type ExportEncoding = 'utf8' | 'base64';

/** نوع وحدة الملفات القديمة (Namespace الـ SAF يعيش فيها فقط) */
type LegacyModule = typeof import('expo-file-system/legacy');

/** حدود طول الاسم — تحمي من أسماء ملفات ضخمة أو مفتعَلة */
const MAX_NAME_LENGTH = 120;
const MAX_STEM_LENGTH = 80;

/** ذاكرة داخلية لآخر URI معروف — تُقرأ متزامنة من الواجهة */
let cachedUri: string | null = null;
let safWrites: Promise<unknown> = Promise.resolve();
let localBackupWrites: Promise<unknown> = Promise.resolve();
let tempFileSequence = 0;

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

/** Only the Android external-storage provider exposes a path in its tree ID. */
export function selectedFolderName(permission: FolderPermission | null): string | null {
  const match = /^content:\/\/com\.android\.externalstorage\.documents\/tree\/([^/?#]+)(?:[/?#]|$)/.exec(permission?.uri ?? '');
  if (!match) return null;
  try {
    const treeId = decodeURIComponent(match[1]);
    const colon = treeId.indexOf(':');
    if (colon < 0) return null;
    const name = treeId.slice(colon + 1).split('/').filter(Boolean).pop()?.trim();
    // eslint-disable-next-line no-control-regex
    return name && name !== '.' && name !== '..' && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name) ? name : null;
  } catch {
    return null;
  }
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
 * بلا «..»، وبلا اسم فارغ — مع الحفاظ على امتداد .mfz أو .pdf أو .csv إن وُجد.
 */
export function sanitizeFileName(name: string): string {
  try {
    const raw = typeof name === 'string' ? name.trim() : '';
    const extMatch = /\.(mfz|pdf|csv)$/i.exec(raw);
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
  const withoutKnownExt = fileName.replace(/\.(mfz|pdf|csv)$/i, '');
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

export async function requestFolderSelection(): Promise<FolderSelection> {
  try {
    const saf = safModule(legacyModule());
    if (!saf || typeof saf.requestDirectoryPermissionsAsync !== 'function') return { status: 'failed' };
    const result = await saf.requestDirectoryPermissionsAsync(initialTreeUri(saf));
    if (result?.granted === false) return { status: 'cancelled' };
    if (!result?.granted) return { status: 'failed' };

    const uri = typeof result.directoryUri === 'string' ? result.directoryUri.trim() : '';
    if (!uri.startsWith('content://')) return { status: 'failed' };

    const permission: FolderPermission = { uri, grantedAt: Date.now() };
    await AsyncStorage.setItem(FOLDER_KEY, JSON.stringify(permission));
    cachedUri = uri;
    return { status: 'selected', permission };
  } catch {
    return { status: 'failed' };
  }
}

/** Legacy caller contract: cancellation and picker failure both return null. */
export async function requestFolderPermission(): Promise<FolderPermission | null> {
  const result = await requestFolderSelection();
  return result.status === 'selected' ? result.permission : null;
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

function versionedName(fileName: string, stamp: number, index: number): string {
  const dot = fileName.lastIndexOf('.');
  return `${fileName.slice(0, dot)}-${stamp}${index ? `-${index}` : ''}${fileName.slice(dot)}`;
}

/** Never delete a pre-existing destination to make room for a write. */
async function discardCandidate(fs: Pick<LegacyModule, 'deleteAsync'>, uri: string): Promise<void> {
  try {
    await fs.deleteAsync(uri, { idempotent: true });
  } catch {
    // A revoked grant or a busy file can prevent cleanup.
  }
}

/** SAF cannot atomically rename over a document. Keep old versions on collision. */
function writeExternalFile(
  permission: FolderPermission | null,
  fileName: string,
  mime: string,
  content: string,
  encoding: ExportEncoding
): Promise<string | null> {
  const write = safWrites.then(async () => {
    const saf = safModule(legacyModule());
    if (!permission || !saf) return null;
    const entries = await saf.readDirectoryAsync(permission.uri);
    if (!Array.isArray(entries)) return null;
    const names = new Set(entries.map((entry) => decodeSafName(entry).toLowerCase()));
    let nextName = fileName;
    const stamp = Date.now();
    for (let index = 0; names.has(nextName.toLowerCase()); index++) {
      nextName = versionedName(fileName, stamp, index);
    }
    const target = await saf.createFileAsync(permission.uri, nextName, mime);
    if (!target || entries.includes(target)) return null;
    try {
      await saf.writeAsStringAsync(target, content, { encoding });
      if (await saf.readAsStringAsync(target, { encoding }) === content) return target;
    } catch {
      // Only the newly created document may be incomplete.
    }
    await discardCandidate(saf, target);
    return null;
  }).catch(() => null);
  safWrites = write;
  return write;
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
 * يكتب نسخة احتياطية باسمها داخل المجلد (اسم مستقل عند وجود نسخة قديمة).
 * يعيد URI الملف المكتوب، أو null عند غياب التصريح أو أي فشل.
 */
export async function saveBackup(
  name: string, content: string, permission?: FolderPermission | null
): Promise<string | null> {
  const fileName = forceExtension(sanitizeFileName(name), '.mfz');
  if (!isBackupName(fileName) || !boundedBackupText(content)) return null;
  const selected = permission === undefined ? await getFolderPermission() : permission;
  return writeExternalFile(selected, fileName, 'application/octet-stream', content, 'utf8');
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
  const permission = await getFolderPermission();
  if (!permission) return null;
  const base64 = await readPdf(sourceUri);
  return base64 ? writeExternalFile(permission, forceExtension(sanitizeFileName(name), '.pdf'), 'application/pdf', base64, 'base64') : null;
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
async function writeInternalBackup(fileName: string, content: string): Promise<string | null> {
  try {
    if (!isBackupName(fileName)) return null;
    const prepared = await ensureInternalFolder();
    if (!prepared) return null;
    if (!boundedBackupText(content)) return null;
    let target = prepared.dir + fileName;
    const stamp = Date.now();
    for (let index = 0; (await prepared.legacy.getInfoAsync(target)).exists; index++) {
      target = prepared.dir + versionedName(fileName, stamp, index);
    }
    try {
      await prepared.legacy.writeAsStringAsync(target, content, { encoding: 'utf8' });
      if (await readText(target) !== content) throw Error('backup-readback');
      return target;
    } catch {
      await discardCandidate(prepared.legacy, target);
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
  content: string,
  permission?: FolderPermission | null
): Promise<SavedCopies> {
  const fileName = forceExtension(sanitizeFileName(name), '.mfz');
  const text = typeof content === 'string' ? content : '';
  const write = localBackupWrites.then(() => writeInternalBackup(fileName, text));
  localBackupWrites = write;
  const internal = await write;
  const external = await saveBackup(fileName, text, permission);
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

async function readPdf(sourceUri: string): Promise<string | null> {
  try {
    if (typeof sourceUri !== 'string' || !sourceUri.trim()) return null;
    return (await legacyModule()?.readAsStringAsync(sourceUri, { encoding: 'base64' })) || null;
  } catch {
    return null;
  }
}

async function publishInternalReport(fileName: string, content: string, encoding: ExportEncoding): Promise<string | null> {
  const prepared = await ensureInternalFolder();
  if (!prepared) return null;
  const { legacy, dir } = prepared;
  const stamp = Date.now();
  let candidate = '';
  try {
    let stage: string;
    do {
      stage = `${dir}.mahfazati-export-${stamp}-${++tempFileSequence}.tmp`;
    } while ((await legacy.getInfoAsync(stage)).exists);
    candidate = stage;
    await legacy.writeAsStringAsync(candidate, content, { encoding });
    if (await legacy.readAsStringAsync(candidate, { encoding }) !== content) return null;

    let target = `${dir}${fileName}`;
    // Expo's legacy Android file:// move uses native renameTo. On other
    // platforms do not request an overwrite of an existing destination.
    if (Platform.OS !== 'android') {
      for (let index = 0; (await legacy.getInfoAsync(target)).exists; index++) {
        target = dir + versionedName(fileName, stamp, index);
      }
    }
    await legacy.moveAsync({ from: candidate, to: target });
    candidate = '';
    return target;
  } catch {
    return null;
  } finally {
    if (candidate) await discardCandidate(legacy, candidate);
  }
}

async function saveReportCopies(
  fileName: string, content: string, mime: string, encoding: ExportEncoding, permission?: FolderPermission | null
): Promise<SavedCopies> {
  const selected = permission === undefined ? await getFolderPermission() : permission;
  const internal = await publishInternalReport(fileName, content, encoding);
  const external = await writeExternalFile(selected, fileName, mime, content, encoding);
  return { internal, external };
}

/** Quiet saves attempt each destination independently and report verified copies only. */
export async function savePdfCopyQuiet(name: string, sourceUri: string, permission?: FolderPermission | null): Promise<SavedCopies> {
  const base64 = await readPdf(sourceUri);
  if (!base64) return { internal: null, external: null };
  return saveReportCopies(forceExtension(sanitizeFileName(name), '.pdf'), base64, 'application/pdf', 'base64', permission);
}

export async function saveCsvCopyQuiet(name: string, text: string, permission?: FolderPermission | null): Promise<SavedCopies> {
  if (typeof text !== 'string' || !text.trim()) return { internal: null, external: null };
  return saveReportCopies(forceExtension(sanitizeFileName(name), '.csv'), text, 'text/csv', 'utf8', permission);
}

/** تصفير الذاكرة الداخلية للاختبارات فقط — لا يُستدعى من التطبيق */
export function __resetFolderStateForTests(): void {
  cachedUri = null;
}
