// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boundedPinTask } from '../pin-timeout';
import * as pinAccess from '../pin-access';
import { DEFAULT_TIMEOUT_MS } from '../backup-fast';

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string =>
  readFileSync(join(ROOT, relativePath), 'utf8');

test('boundedPinTask returns a fast result and rejects with pin-timeout', async () => {
  await expect(boundedPinTask(Promise.resolve(42), 100)).resolves.toBe(42);
  await expect(boundedPinTask(new Promise<never>(() => undefined), 5)).rejects.toThrow(
    'pin-timeout'
  );
});

test('pin-access re-exports the single boundedPinTask implementation', () => {
  expect(pinAccess.boundedPinTask).toBe(boundedPinTask);
});

test('backup-fast waits 45 seconds and no longer imports pin-access', () => {
  expect(DEFAULT_TIMEOUT_MS).toBe(45_000);
  const backup = readSource('src/lib/backup-fast.ts');
  expect(backup).toContain("from './pin-timeout'");
  expect(backup).not.toContain("from './pin-access'");
  expect(readSource('src/lib/pin-access.ts')).toContain(
    "export { boundedPinTask } from './pin-timeout'"
  );
});

test('restore failures use backup.snapshotFailed and contain no hardcoded snapshot text', () => {
  const settings = readSource('src/app/settings.tsx');
  expect(settings).toContain("t('backup.snapshotFailed')");
  expect(settings).not.toContain('فشل حفظ لقطة الأمان قبل الاسترجاع');
  const start = settings.indexOf('const restoreBackup');
  const end = settings.indexOf('const undoRestore', start);
  const restore = settings.slice(start, end);
  expect(restore).not.toContain('if (snapshotSaved)');
  expect(restore).toContain('t(\'backup.snapshotFailed\')');
});
