/**
 * درزة كاتب اللقطات الذرّي (Atomic Snapshot Writer Seam) — WS-0 ⇒ WS-C
 *
 * الغلاف الذي تستهلكه الميزات عبر `getAtomicSnapshotWriter()`.
 * الواجهة المصدَّرة كما هي (WS-A يستهلكها بالتوازي ولا يجب أن ينكسر):
 *  - `getAtomicSnapshotWriter`
 *  - `setAtomicSnapshotWriterForTests`
 *  - `__resetAtomicSnapshotWriterForTests`
 *
 * التنفيذ الافتراضي الآن مفصول إلى `safAtomicWriter` (WS-C): سبع خطوات
 * ذرّية عبر طبقة نقلحقنية `SafTransport`. عند غياب النقل (بيئة بلا SAF،
 * jest، تصريح مسح) يبقى السلوك **تفاؤلياً-للأسفل**: `ok:false` مع سبب
 * نظيف و`false` للتحقق — لا انهيار ولا استثناء يتسرب إلى الواجهة أبداً.
 */

import { AtomicSnapshotWriter, ExportReason, SnapshotResult } from '../contracts';
import type { UnixMs } from '../contracts';
import { getSafAtomicWriter } from '../../backup/saf/safAtomicWriter';

let injectedWriter: AtomicSnapshotWriter | null = null;

/** يحقن كاتب بديل للاختبارات */
export function setAtomicSnapshotWriterForTests(
  writer: AtomicSnapshotWriter | null
): void {
  injectedWriter = writer;
}

/** كاتب طوارئ نهائي — لا يرمي أبداً حتى لو تعطّل كل ما فوقه */
function fallbackWriter(): AtomicSnapshotWriter {
  return {
    async createVerifiedSnapshot(
      reason: ExportReason,
      spaceIds?: string[]
    ): Promise<SnapshotResult> {
      return {
        ok: false,
        spaceId: spaceIds?.[0] ?? '',
        reason,
        createdAt: Date.now() as UnixMs,
        sizeBytes: 0,
        error: 'transport-unavailable',
      };
    },
    async hasVerifiedBackupForAllSpaces(): Promise<boolean> {
      return false;
    },
  };
}

/** يحصل على كاتب اللقطات الحالي */
export function getAtomicSnapshotWriter(): AtomicSnapshotWriter {
  if (injectedWriter) return injectedWriter;

  try {
    return getSafAtomicWriter();
  } catch {
    // تركيب الكاتب الافتراضي فشل (بيئة غير أصلية) — نعود لمسار الفشل الناعم
    return fallbackWriter();
  }
}

/** إعادة الضبط للاختبارات */
export function __resetAtomicSnapshotWriterForTests(): void {
  injectedWriter = null;
}
