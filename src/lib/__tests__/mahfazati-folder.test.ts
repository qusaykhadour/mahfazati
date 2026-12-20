import AsyncStorage from '@react-native-async-storage/async-storage';

import { __reset } from '../../__mocks__/async-storage';
import {
  __resetFolderStateForTests,
  FOLDER_KEY,
  MFZ_FOLDER_NAME,
  clearFolderPermission,
  decodeSafName,
  getCachedFolderUri,
  getFolderPermission,
  initFolder,
  isBackupName,
  listBackups,
  readText,
  requestFolderPermission,
  sanitizeFileName,
  saveBackup,
  savePdfCopy,
} from '../mahfazati-folder';

/**
 * اختبارات وحدة مجلد «محفظتي» — بلا وحدات أصلية.
 * نُبدّل expo-file-system/legacy بكائن وهمي كي نتحكم بالنجاح والرفض (سحب التصريح)
 * من دون جهاز أندرويد، تماماً كما تُختبر بقية الوحدات في Node.
 */

const mockLegacy: any = {
  StorageAccessFramework: {
    requestDirectoryPermissionsAsync: jest.fn(),
    readDirectoryAsync: jest.fn(),
    createFileAsync: jest.fn(),
    writeAsStringAsync: jest.fn(),
    readAsStringAsync: jest.fn(),
    deleteAsync: jest.fn(),
    getUriForDirectoryInRoot: jest.fn(),
  },
  readAsStringAsync: jest.fn(),
  writeAsStringAsync: jest.fn(),
  deleteAsync: jest.fn(),
  getInfoAsync: jest.fn(),
};

jest.mock('expo-file-system/legacy', () => mockLegacy);

/** جذر شجرة SAF كما يعيده أندرويد فعلياً (المجلد مرمَّز داخل المسار) */
const DIR_URI = 'content://com.android.externalstorage.documents/tree/primary%3AMahfazati';
const DOC_PREFIX = `${DIR_URI}/document/primary%3AMahfazati%2F`;

/** يبني content:// URI لملف داخل المجلد بنفس ترميز SAF الحقيقي */
function docUri(name: string): string {
  return `${DOC_PREFIX}${encodeURIComponent(name)}`;
}

/** يعيد كل الدوال الوهمية إلى سلوك افتراضي معقول قبل كل اختبار */
function resetMocks(): void {
  const saf = mockLegacy.StorageAccessFramework;
  saf.requestDirectoryPermissionsAsync.mockReset().mockResolvedValue({ granted: false });
  saf.readDirectoryAsync.mockReset().mockResolvedValue([]);
  saf.createFileAsync
    .mockReset()
    .mockImplementation(async (_parent: string, fileName: string) => docUri(fileName));
  saf.writeAsStringAsync.mockReset().mockResolvedValue(undefined);
  saf.readAsStringAsync.mockReset().mockImplementation(async () => saf.writeAsStringAsync.mock.calls.at(-1)?.[1] ?? '');
  saf.deleteAsync.mockReset().mockResolvedValue(undefined);
  saf.getUriForDirectoryInRoot.mockReset().mockReturnValue(DIR_URI);
  mockLegacy.readAsStringAsync.mockReset().mockResolvedValue('QUJD');
  mockLegacy.writeAsStringAsync.mockReset().mockResolvedValue(undefined);
  mockLegacy.deleteAsync.mockReset().mockResolvedValue(undefined);
  mockLegacy.getInfoAsync
    .mockReset()
    .mockResolvedValue({ exists: true, isDirectory: false, size: 7, uri: '' });
}

async function seedPermission(uri = DIR_URI): Promise<void> {
  await AsyncStorage.setItem(FOLDER_KEY, JSON.stringify({ uri, grantedAt: 1_700_000_000_000 }));
}

beforeEach(() => {
  __reset();
  __resetFolderStateForTests();
  resetMocks();
});

describe('decodeSafName — الاسم الصافي من URI', () => {
  it('يفكّ الفراغات والأحرف العربية المرّمزة', () => {
    const name = 'محفظة احتياط.mfz';
    expect(decodeSafName(docUri(name))).toBe(name);
    expect(decodeSafName('file:///data/user/0/app/cache/My%20Report.pdf')).toBe('My Report.pdf');
  });

  it('يتعامل مع content:// بأشكاله والشرطة الأخيرة والاستعلام', () => {
    expect(decodeSafName(DOC_PREFIX + 'backup.mfz')).toBe('backup.mfz');
    expect(decodeSafName(`${DIR_URI}/`)).toBe(MFZ_FOLDER_NAME);
    expect(decodeSafName(`${DOC_PREFIX}backup.mfz?foo=1`)).toBe('backup.mfz');
    expect(decodeSafName('backup.mfz')).toBe('backup.mfz');
  });

  it('لا يرمي على مدخل فارغ أو ترميز تالف', () => {
    expect(decodeSafName('')).toBe('');
    expect(decodeSafName(undefined as unknown as string)).toBe('');
    expect(() => decodeSafName('content://x/document/bad%ZZ.mfz')).not.toThrow();
    expect(decodeSafName('content://x/document/..')).toBe('');
  });
});

describe('isBackupName — قبول .mfz فقط', () => {
  it('يقبل نسخة مشفّرة بصيغة .mfz بأي حالة أحرف', () => {
    expect(isBackupName('mahfazati-2026-12-07.mfz')).toBe(true);
    expect(isBackupName('BACKUP.MFZ')).toBe(true);
    expect(isBackupName('نسخة.mfz')).toBe(true);
  });

  it('يرفض JSON والمسارات واجتياز المجلدات والفراغ', () => {
    expect(isBackupName('backup.json')).toBe(false);
    expect(isBackupName('../x.mfz')).toBe(false);
    expect(isBackupName('a/b.mfz')).toBe(false);
    expect(isBackupName('a\\b.mfz')).toBe(false);
    expect(isBackupName('')).toBe(false);
    expect(isBackupName('   ')).toBe(false);
    expect(isBackupName('a..b.mfz')).toBe(false);
    expect(isBackupName('.hidden.mfz')).toBe(false);
    expect(isBackupName(`bad\u0000name.mfz`)).toBe(false);
    expect(isBackupName(undefined as unknown as string)).toBe(false);
  });
});

describe('sanitizeFileName — اسم آمن دائماً', () => {
  it('يستبدل فواصل المسار ويمنع الاجتياز مع الحفاظ على الامتداد', () => {
    const fromTraversal = sanitizeFileName('../x.mfz');
    expect(fromTraversal).not.toContain('/');
    expect(fromTraversal).not.toContain('\\');
    expect(fromTraversal.includes('..')).toBe(false);
    expect(fromTraversal.endsWith('.mfz')).toBe(true);
    expect(isBackupName(fromTraversal)).toBe(true);

    const fromWindows = sanitizeFileName('..\\evil.mfz');
    expect(fromWindows.includes('..')).toBe(false);
    expect(isBackupName(fromWindows)).toBe(true);
  });

  it('يستبدل الأحرف المحجوزة ويحافظ على الحالة العربية', () => {
    expect(sanitizeFileName('a:b*c?.pdf')).toBe('a_b_c.pdf');
    const arabic = sanitizeFileName('تقرير الشهر 2026-12.pdf');
    expect(arabic).toBe('تقرير الشهر 2026-12.pdf');
  });

  it('يعيد اسماً غير فارغ عندما يكون المدخل فارغاً', () => {
    expect(sanitizeFileName('')).toBe('mahfazati-backup.mfz');
    expect(sanitizeFileName('   ')).toBe('mahfazati-backup.mfz');
    expect(sanitizeFileName(undefined as unknown as string)).toBe('mahfazati-backup.mfz');
    expect(isBackupName(sanitizeFileName(''))).toBe(true);
  });

  it('يضيف .mfz عند غياب الامتداد ويقصّ الأسماء الطويلة', () => {
    expect(sanitizeFileName('report')).toBe('report.mfz');
    const long = sanitizeFileName(`${'x'.repeat(200)}.pdf`);
    expect(long.length).toBeLessThanOrEqual(84);
    expect(long.endsWith('.pdf')).toBe(true);
  });
});

describe('التصريح — القراءة والحفظ والإبطال', () => {
  it('يعيد null وذاكرة فارغة قبل أي تصريح', async () => {
    expect(await getFolderPermission()).toBeNull();
    expect(getCachedFolderUri()).toBeNull();
    expect(await initFolder()).toBeNull();
    expect(await listBackups()).toEqual([]);
  });

  it('يحفظ تصريحاً ممنوحاً في AsyncStorage ويحدّث الذاكرة', async () => {
    mockLegacy.StorageAccessFramework.requestDirectoryPermissionsAsync.mockResolvedValue({
      granted: true,
      directoryUri: DIR_URI,
    });
    const permission = await requestFolderPermission();
    expect(permission).not.toBeNull();
    expect(permission?.uri).toBe(DIR_URI);
    expect(getCachedFolderUri()).toBe(DIR_URI);
    const stored = await AsyncStorage.getItem(FOLDER_KEY);
    expect(stored).not.toBeNull();
    expect(JSON.parse(stored as string).uri).toBe(DIR_URI);
  });

  it('يعيد null ولا يحفظ شيئاً عند رفض المستخدم', async () => {
    mockLegacy.StorageAccessFramework.requestDirectoryPermissionsAsync.mockResolvedValue({
      granted: false,
    });
    expect(await requestFolderPermission()).toBeNull();
    expect(await AsyncStorage.getItem(FOLDER_KEY)).toBeNull();
    expect(getCachedFolderUri()).toBeNull();
  });

  it('initFolder يقبل تصريحاً ما زال مقروءاً', async () => {
    await seedPermission();
    mockLegacy.StorageAccessFramework.readDirectoryAsync.mockResolvedValue([]);
    const permission = await initFolder();
    expect(permission?.uri).toBe(DIR_URI);
    expect(await AsyncStorage.getItem(FOLDER_KEY)).not.toBeNull();
  });

  it('initFolder يمسح التصريح المسحوب (فشل قراءة المجلد)', async () => {
    await seedPermission();
    mockLegacy.StorageAccessFramework.readDirectoryAsync.mockRejectedValue(
      new Error('SecurityException: permission revoked')
    );
    expect(await initFolder()).toBeNull();
    expect(await AsyncStorage.getItem(FOLDER_KEY)).toBeNull();
    expect(getCachedFolderUri()).toBeNull();
  });

  it('يتجاهل تصريحاً محفوظاً بشكل تالف ويمسحه', async () => {
    await AsyncStorage.setItem(FOLDER_KEY, 'not-json');
    expect(await getFolderPermission()).toBeNull();
    expect(await AsyncStorage.getItem(FOLDER_KEY)).toBeNull();
  });

  it('clearFolderPermission يمسح المفتاح والذاكرة', async () => {
    await seedPermission();
    await getFolderPermission();
    expect(getCachedFolderUri()).toBe(DIR_URI);
    await clearFolderPermission();
    expect(await AsyncStorage.getItem(FOLDER_KEY)).toBeNull();
    expect(getCachedFolderUri()).toBeNull();
  });
});

describe('listBackups — .mfz فقط وترتيب الأحدث أولاً', () => {
  it('يصفّي غير .mfz ويرتّب الأحدث أولاً حين يتوفر وقت التعديل', async () => {
    await seedPermission();
    mockLegacy.StorageAccessFramework.readDirectoryAsync.mockResolvedValue([
      docUri('old.mfz'),
      docUri('new.mfz'),
      docUri('notes.txt'),
    ]);
    mockLegacy.getInfoAsync.mockImplementation(async (uri: string) => ({
      exists: true,
      isDirectory: false,
      uri,
      size: 10,
      modificationTime: uri.includes('new') ? 2000 : 1000,
    }));

    const backups = await listBackups();
    expect(backups.map((entry) => entry.name)).toEqual(['new.mfz', 'old.mfz']);
    expect(backups[0].uri).toBe(docUri('new.mfz'));
  });

  it('يرتّب بالاسم تنازلياً حين يغيب وقت التعديل (SAF لا يعطيه دائماً)', async () => {
    await seedPermission();
    mockLegacy.StorageAccessFramework.readDirectoryAsync.mockResolvedValue([
      docUri('mahfazati-2026-11-01.mfz'),
      docUri('mahfazati-2026-12-07.mfz'),
      docUri('mahfazati-2026-10-05.mfz'),
    ]);
    const backups = await listBackups();
    expect(backups.map((entry) => entry.name)).toEqual([
      'mahfazati-2026-12-07.mfz',
      'mahfazati-2026-11-01.mfz',
      'mahfazati-2026-10-05.mfz',
    ]);
  });

  it('يعيد [] ولا يرمي عند فشل القراءة أو غياب الوحدة الأصلية', async () => {
    await seedPermission();
    mockLegacy.StorageAccessFramework.readDirectoryAsync.mockRejectedValue(new Error('dead'));
    expect(await listBackups()).toEqual([]);

    await seedPermission();
    const safBackup = mockLegacy.StorageAccessFramework;
    mockLegacy.StorageAccessFramework = undefined;
    try {
      expect(await listBackups()).toEqual([]);
      expect(await saveBackup('a.mfz', 'x')).toBeNull();
      expect(await getFolderPermission()).not.toBeNull();
    } finally {
      mockLegacy.StorageAccessFramework = safBackup;
    }
  });
});

describe('saveBackup — إنشاء أو استبدال', () => {
  it('يعيد null عند غياب التصريح', async () => {
    expect(await saveBackup('a.mfz', 'x')).toBeNull();
    expect(mockLegacy.StorageAccessFramework.createFileAsync).not.toHaveBeenCalled();
  });

  it('يحافظ على النسخة السابقة عند تكرار الاسم ويتحقق من قراءة الجديدة', async () => {
    await seedPermission();
    mockLegacy.StorageAccessFramework.readDirectoryAsync.mockResolvedValue([
      docUri('mahfazati-2026.mfz'),
    ]);

    const uri = await saveBackup('mahfazati-2026.mfz', '{"v":1}');
    const saf = mockLegacy.StorageAccessFramework;
    expect(uri).not.toBeNull();
    expect(uri).not.toBe(docUri('mahfazati-2026.mfz'));
    expect(saf.deleteAsync).not.toHaveBeenCalled();
    expect(saf.writeAsStringAsync).toHaveBeenCalledWith(uri, '{"v":1}', { encoding: 'utf8' });
    expect(saf.readAsStringAsync).toHaveBeenCalledWith(uri, { encoding: 'utf8' });
  });

  it('يفرض امتداد .mfz ويقشّر اسم المسار', async () => {
    await seedPermission();
    const uri = await saveBackup('../سوء', 'data');
    expect(uri).not.toBeNull();
    const [, fileName, mime] = mockLegacy.StorageAccessFramework.createFileAsync.mock.calls[0];
    expect(fileName.endsWith('.mfz')).toBe(true);
    expect(fileName.includes('/')).toBe(false);
    expect(fileName.includes('..')).toBe(false);
    expect(mime).toBe('application/octet-stream');
  });

  it('يعيد null ولا يرمي عند فشل الإنشاء', async () => {
    await seedPermission();
    mockLegacy.StorageAccessFramework.createFileAsync.mockRejectedValue(new Error('no space'));
    await expect(saveBackup('a.mfz', 'x')).resolves.toBeNull();
  });
});

describe('savePdfCopy — نسخة مقصودة داخل المجلد', () => {
  it('يعيد null عند غياب التصريح', async () => {
    expect(await savePdfCopy('report.pdf', 'file:///cache/x.pdf')).toBeNull();
  });

  it('ينسخ base64 من الكاش ويكتبه كـ application/pdf', async () => {
    await seedPermission();
    mockLegacy.readAsStringAsync.mockResolvedValue('QUJD');
    const uri = await savePdfCopy('كشف الحساب.pdf', 'file:///cache/report.pdf');
    expect(uri).toBe(docUri('كشف الحساب.pdf'));
    expect(mockLegacy.StorageAccessFramework.createFileAsync).toHaveBeenCalledWith(
      DIR_URI,
      'كشف الحساب.pdf',
      'application/pdf'
    );
    expect(mockLegacy.StorageAccessFramework.writeAsStringAsync).toHaveBeenCalledWith(
      docUri('كشف الحساب.pdf'),
      'QUJD',
      { encoding: 'base64' }
    );
  });

  it('يعيد null عند تعذّر قراءة المصدر أو خلل الوحدة', async () => {
    await seedPermission();
    mockLegacy.readAsStringAsync.mockRejectedValue(new Error('missing'));
    expect(await savePdfCopy('r.pdf', 'file:///cache/gone.pdf')).toBeNull();
    expect(await savePdfCopy('r.pdf', '')).toBeNull();
  });
});

describe('readText — قراءة نصية بلا رمي', () => {
  it('يعيد النص من URI صالح', async () => {
    mockLegacy.readAsStringAsync.mockResolvedValue('{"v":1}');
    expect(await readText(docUri('a.mfz'))).toBe('{"v":1}');
    expect(mockLegacy.readAsStringAsync).toHaveBeenCalledWith(docUri('a.mfz'), {
      encoding: 'utf8',
    });
  });

  it('يعيد null على مدخل فارغ أو خطأ قراءة', async () => {
    expect(await readText('')).toBeNull();
    expect(await readText(undefined as unknown as string)).toBeNull();
    mockLegacy.readAsStringAsync.mockRejectedValue(new Error('revoked'));
    expect(await readText(docUri('a.mfz'))).toBeNull();
  });
});

it('refuses oversized or remote files before allocating their contents', async () => {
  mockLegacy.getInfoAsync.mockResolvedValue({ exists: true, isDirectory: false, size: 90_000_000 });
  expect(await readText(docUri('huge.mfz'))).toBeNull();
  expect(await readText('https://example.invalid/a.mfz')).toBeNull();
  expect(mockLegacy.readAsStringAsync).not.toHaveBeenCalled();
});

it('removes only the new document on a truncated readback', async () => {
  await seedPermission();
  const saf = mockLegacy.StorageAccessFramework;
  saf.readDirectoryAsync.mockResolvedValue([docUri('original.mfz')]);
  saf.readAsStringAsync.mockResolvedValue('truncated');
  expect(await saveBackup('original.mfz', 'complete')).toBeNull();
  expect(saf.deleteAsync).toHaveBeenCalledTimes(1);
  expect(saf.deleteAsync.mock.calls[0][0]).not.toBe(docUri('original.mfz'));
});
