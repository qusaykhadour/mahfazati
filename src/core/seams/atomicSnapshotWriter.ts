/**
 * كاتب اللقطات الذري الافتراضي (Default Atomic Snapshot Writer) — WS-0
 *
 * غلاف للمصدّر الحالي في `backups.ts` و `pin-crypto.ts` (ملفات `.mfz`).
 * العقد: يدعم `createVerifiedSnapshot` و `hasVerifiedBackupForAllSpaces`.
 */

import { AtomicSnapshotWriter, ExportReason, SnapshotResult } from '../contracts';
import type { UnixMs } from '../contracts';

let injectedWriter: AtomicSnapshotWriter | null = null;

/** يحقن كاتب بديل للاختبارات */
export function setAtomicSnapshotWriterForTests(
  writer: AtomicSnapshotWriter | null
): void {
  injectedWriter = writer;
}

/** يحصل على كاتب اللقطات الحالي */
export function getAtomicSnapshotWriter(): AtomicSnapshotWriter {
  if (injectedWriter) return injectedWriter;

  return {
    async createVerifiedSnapshot(
      reason: ExportReason,
      spaceIds?: string[]
    ): Promise<SnapshotResult> {
      // TODO: WS-B - ربط المصدّر الفعلي من backups.ts / pin-crypto.ts
      const spaceId = spaceIds?.[0] ?? '';
      return {
        ok: false,
        spaceId,
        reason,
        createdAt: Date.now() as UnixMs,
        sizeBytes: 0,
        error: 'not-implemented',
      };
    },
    async hasVerifiedBackupForAllSpaces(
      spaceIds: string[]
    ): Promise<boolean> {
      // TODO: WS-B - التحقق من وجود نسخ موثقة لكل المساحات
      return false;
    },
  };
}

/** إعادة الضبط للاختبارات */
export function __resetAtomicSnapshotWriterForTests(): void {
  injectedWriter = null;
}