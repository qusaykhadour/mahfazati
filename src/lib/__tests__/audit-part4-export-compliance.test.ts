// Copyright © 2026 Qusay Khadour. All Rights Reserved.
// SPDX-License-Identifier: LicenseRef-Mahfazati-Proprietary

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as legacy from 'expo-file-system/legacy';
import * as folder from '../mahfazati-folder';
import * as share from '../share';
import ar from '../i18n/ar.json';
import en from '../i18n/en.json';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() },
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-print', () => ({ printToFileAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: { list: () => [] } },
  File: class {
    uri: string;
    constructor(_: unknown, name: string) { this.uri = `file:///cache/${name}`; }
    async write(text: string) { await legacy.writeAsStringAsync(this.uri, text); }
  },
}));
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///documents/',
  getInfoAsync: jest.fn(), makeDirectoryAsync: jest.fn(), moveAsync: jest.fn(),
  readAsStringAsync: jest.fn(), writeAsStringAsync: jest.fn(), deleteAsync: jest.fn(),
  StorageAccessFramework: {
    getUriForDirectoryInRoot: jest.fn(), requestDirectoryPermissionsAsync: jest.fn(),
    readDirectoryAsync: jest.fn(), createFileAsync: jest.fn(),
    readAsStringAsync: jest.fn(), writeAsStringAsync: jest.fn(), deleteAsync: jest.fn(),
  },
}));

const tree = 'content://com.android.externalstorage.documents/tree/primary%3AExports%2FWallet';
const privateDir = 'file:///documents/Mahfazati/';
const pdfSource = 'file:///cache/mahfazati-print.pdf';
const documentUri = (name: string) => `${tree}/document/${encodeURIComponent(`primary:Exports/Wallet/${name}`)}`;
const files = new Map<string, string>();
const saf = legacy.StorageAccessFramework;
const pdf = 'JVBERi0xLjQ=';
const csv = 'date,amount\n2026-12-31,25';

beforeEach(() => {
  jest.resetAllMocks();
  folder.__resetFolderStateForTests();
  files.clear();
  files.set(pdfSource, pdf);
  jest.mocked(AsyncStorage.getItem).mockResolvedValue(JSON.stringify({ uri: tree, grantedAt: 1 }));
  jest.mocked(saf.getUriForDirectoryInRoot).mockReturnValue(tree);
  jest.mocked(Print.printToFileAsync).mockResolvedValue({ uri: pdfSource, numberOfPages: 1 });
  jest.mocked(Sharing.isAvailableAsync).mockResolvedValue(true);
  jest.mocked(legacy.getInfoAsync).mockImplementation(async (uri) => files.has(uri)
    ? { exists: true, isDirectory: false, uri, size: files.get(uri)!.length, modificationTime: 1 }
    : { exists: false, isDirectory: false, uri });
  jest.mocked(legacy.readAsStringAsync).mockImplementation(async (uri) => files.get(uri) ?? '');
  jest.mocked(saf.readAsStringAsync).mockImplementation(legacy.readAsStringAsync);
  jest.mocked(legacy.writeAsStringAsync).mockImplementation(async (uri, content) => { files.set(uri, content); });
  jest.mocked(saf.writeAsStringAsync).mockImplementation(legacy.writeAsStringAsync);
  jest.mocked(legacy.deleteAsync).mockImplementation(async (uri) => { files.delete(uri); });
  jest.mocked(saf.deleteAsync).mockImplementation(legacy.deleteAsync);
  jest.mocked(saf.readDirectoryAsync).mockImplementation(async () => [...files.keys()].filter((uri) => uri.startsWith(tree)));
  jest.mocked(saf.createFileAsync).mockImplementation(async (_, name) => {
    const uri = documentUri(name);
    if (files.has(uri)) throw Error('document already exists');
    files.set(uri, '');
    return uri;
  });
  jest.mocked(legacy.moveAsync).mockImplementation(async ({ from, to }) => {
    files.set(to, files.get(from)!);
    files.delete(from);
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('preserves the existing SAF PDF when a full destination leaves a partial new file', async () => {
  const old = documentUri('report.pdf');
  files.set(old, 'previous report');
  jest.mocked(saf.writeAsStringAsync).mockImplementationOnce(async (uri) => {
    files.set(uri, 'partial');
    throw Error('ENOSPC');
  });
  await expect(folder.savePdfCopy('report.pdf', pdfSource)).resolves.toBeNull();
  expect([...files.keys()].filter((uri) => uri.startsWith(tree))).toEqual([old]);
  expect(files.get(old)).toBe('previous report');
});

test('rejects a silently truncated SAF CSV without removing the previous version', async () => {
  const old = documentUri('report.csv');
  files.set(old, 'previous CSV');
  jest.mocked(saf.writeAsStringAsync).mockImplementationOnce(async (uri) => { files.set(uri, 'truncated'); });
  await expect(share.saveCsvQuietly(csv, 'report.csv')).resolves.toBe(true);
  expect([...files.keys()].filter((uri) => uri.startsWith(tree))).toEqual([old]);
  expect(files.get(old)).toBe('previous CSV');
});

test.each(['pdf', 'csv'])('keeps an internal %s intact on a partial replacement', async (ext) => {
  const old = `${privateDir}report.${ext}`;
  files.set(old, 'previous file');
  jest.mocked(AsyncStorage.getItem).mockResolvedValue(null);
  jest.mocked(legacy.writeAsStringAsync).mockImplementationOnce(async (uri) => {
    files.set(uri, 'partial');
    throw Error('ENOSPC');
  });
  const save = ext === 'pdf' ? share.savePdfQuietly('html', 'report.pdf') : share.saveCsvQuietly(csv, 'report.csv');
  await expect(save).resolves.toBe(false);
  expect(files.get(old)).toBe('previous file');
  expect([...files.keys()].filter((uri) => uri.startsWith(privateDir))).toEqual([old]);
});

test('checks the new internal report before publishing it', async () => {
  const old = `${privateDir}report.pdf`;
  files.set(old, 'previous PDF');
  jest.mocked(legacy.moveAsync).mockImplementationOnce(async ({ from, to }) => {
    expect(legacy.readAsStringAsync).toHaveBeenCalledWith(from, { encoding: 'base64' });
    expect(files.get(to)).toBe('previous PDF');
    files.set(to, files.get(from)!);
    files.delete(from);
  });
  await expect(folder.savePdfCopyQuiet('report.pdf', pdfSource)).resolves.toMatchObject({ internal: old });
  expect(legacy.moveAsync).toHaveBeenCalledTimes(1);
  expect(files.get(old)).toBe(pdf);
});

test('keeps previous MFZ backups when authorization is lost between creation and write', async () => {
  const old = documentUri('backup.mfz');
  files.set(old, 'old encrypted envelope');
  jest.mocked(saf.writeAsStringAsync).mockRejectedValueOnce(Error('access revoked'));
  await expect(folder.saveBackup('backup.mfz', 'new encrypted envelope')).resolves.toBeNull();
  expect([...files.keys()].filter((uri) => uri.startsWith(tree))).toEqual([old]);
  expect(files.get(old)).toBe('old encrypted envelope');
});

test('does not overwrite or remove a pre-existing URI returned by SAF', async () => {
  const old = documentUri('report.pdf');
  files.set(old, 'previous PDF');
  jest.mocked(saf.createFileAsync).mockResolvedValueOnce(old);
  await expect(folder.savePdfCopy('report.pdf', pdfSource)).resolves.toBeNull();
  expect(saf.writeAsStringAsync).not.toHaveBeenCalled();
  expect(saf.deleteAsync).not.toHaveBeenCalled();
});

test('two saves in the selected folder get distinct verified URLs without removing the first', async () => {
  const [first, second] = await Promise.all([
    folder.saveBackup('backup.mfz', 'first encrypted copy'),
    folder.saveBackup('backup.mfz', 'second encrypted copy'),
  ]);
  expect(first).not.toBeNull();
  expect(second).not.toBeNull();
  expect(second).not.toBe(first);
  expect(files.get(first!)).toBe('first encrypted copy');
  expect(files.get(second!)).toBe('second encrypted copy');
});

test('reports a verified internal-only save when the selected folder can no longer be read', async () => {
  jest.mocked(saf.readDirectoryAsync).mockRejectedValueOnce(Error('access revoked'));
  await expect(share.saveCsvToFolders(csv, 'report.csv', { uri: tree, grantedAt: 1 })).resolves.toEqual({
    internal: `${privateDir}report.csv`, external: null,
  });
  expect(saf.createFileAsync).not.toHaveBeenCalled();
  expect(Sharing.shareAsync).not.toHaveBeenCalled();
});

test('a failed private rename leaves the old report and still allows a verified external save', async () => {
  const old = `${privateDir}report.pdf`;
  files.set(old, 'previous PDF');
  jest.mocked(legacy.moveAsync).mockRejectedValueOnce(Error('rename failed'));
  await expect(share.savePdfToFolders('html', 'report.pdf', { uri: tree, grantedAt: 1 })).resolves.toEqual({
    internal: null, external: documentUri('report.pdf'),
  });
  expect(files.get(old)).toBe('previous PDF');
  expect(files.get(documentUri('report.pdf'))).toBe(pdf);
  expect([...files.keys()].filter((uri) => uri.startsWith(privateDir))).toEqual([old]);
});

test('cancelling the system folder picker neither retries it nor changes the previous choice', async () => {
  jest.mocked(saf.requestDirectoryPermissionsAsync).mockResolvedValue({ granted: false });
  await expect(folder.requestFolderSelection()).resolves.toEqual({ status: 'cancelled' });
  expect(saf.requestDirectoryPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  expect(AsyncStorage.removeItem).not.toHaveBeenCalled();
  await expect(folder.getFolderPermission()).resolves.toMatchObject({ uri: tree });
});

test('shows the actual folder when it is known, falls back on opaque IDs and distinguishes a picker error', async () => {
  jest.mocked(saf.requestDirectoryPermissionsAsync).mockResolvedValueOnce({ granted: true, directoryUri: tree });
  const result = await folder.requestFolderSelection();
  expect(result.status).toBe('selected');
  if (result.status === 'selected') expect(folder.selectedFolderName(result.permission)).toBe('Wallet');
  expect(folder.selectedFolderName({ uri: 'content://provider/tree/941', grantedAt: 1 })).toBeNull();
  jest.mocked(saf.requestDirectoryPermissionsAsync).mockRejectedValueOnce(Error('picker failed'));
  await expect(folder.requestFolderSelection()).resolves.toEqual({ status: 'failed' });
  expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
});

test('PDF cleanup is attempted even when deletion fails, without misreporting a failed save', async () => {
  jest.mocked(legacy.deleteAsync).mockRejectedValueOnce(Error('file busy'));
  await expect(share.savePdfQuietly('html', 'report.pdf')).resolves.toBe(true);
  expect(legacy.deleteAsync).toHaveBeenCalledWith(pdfSource, { idempotent: true });
});

test('shared text waits 30 seconds after the share sheet returns before attempting deletion', async () => {
  jest.useFakeTimers();
  await expect(share.shareCsv(csv, 'report.csv')).resolves.toBe(true);
  const [[uri]] = jest.mocked(Sharing.shareAsync).mock.calls;
  await jest.advanceTimersByTimeAsync(29_999);
  expect(files.has(uri)).toBe(true);
  await jest.advanceTimersByTimeAsync(1);
  expect(files.has(uri)).toBe(false);
});

test('the default sweep only removes recognized app cache files aged at least 60 seconds', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-31T09:00:00Z'));
  const entry = (name: string, age: number) => Object.assign(new File(Paths.cache, name), {
    name, lastModified: Date.now() - age, delete: jest.fn(),
  });
  const due = entry('mahfazati-export.pdf', 60_000);
  const recent = entry('mahfazati-recent.csv', 59_999);
  const other = entry('unrelated.pdf', 120_000);
  jest.spyOn(Paths.cache, 'list').mockReturnValue([due, recent, other]);
  await expect(share.sweepTempExports()).resolves.toBe(1);
  expect(due.delete).toHaveBeenCalledTimes(1);
  expect(recent.delete).not.toHaveBeenCalled();
  expect(other.delete).not.toHaveBeenCalled();
});

test('cleans a partial cache file without invoking sharing if preparing that file fails', async () => {
  jest.mocked(legacy.writeAsStringAsync).mockImplementationOnce(async (uri) => {
    files.set(uri, 'partial');
    throw Error('ENOSPC');
  });
  await expect(share.shareCsv(csv, 'report.csv')).resolves.toBe(false);
  expect(Sharing.shareAsync).not.toHaveBeenCalled();
  expect([...files.keys()]).toEqual([pdfSource]);
});

test.each(['PRIVACY_POLICY.md', 'SECURITY.md'])('%s discloses formats, destinations and cleanup in Arabic and English', (name) => {
  const docs = readFileSync(resolve(process.cwd(), name), 'utf8');
  for (const disclosure of [
    /\.mfz`[^\n]*PDF[^\n]*CSV/,
    /best[- ]effort[^\n]*30 seconds[^\n]*60 seconds/i,
    /محاولة[^\n]*٣٠ ثانية[^\n]*٦٠ ثانية/,
    /system share sheet[^\n]*not (?:a|the) SAF/i,
    /نافذة مشاركة النظام[^\n]*ليست منتقي/,
  ]) {
    expect({ missingDisclosure: disclosure.test(docs) ? null : disclosure.source }).toEqual({ missingDisclosure: null });
  }
});

test.each([ar, en])('Settings explain plaintext reports and do not guarantee immediate deletion (%#)', (strings) => {
  expect(strings['export.note']).toMatch(/PDF.*CSV.*(?:غير مشفّر|unencrypted)/);
  expect(strings['export.guardConfirmNote']).not.toMatch(/فور|as soon as|immediately/);
  expect(strings['folder.choose']).not.toMatch(/محفظتي|Mahfazati/);
});
