// Copyright © 2026 Qusay Khadour. All Rights Reserved.
// Preserve the existing bundle ceiling and account for hex encoding plus the header.
export const MAX_BACKUP_BYTES = 32_000_000;
export const MAX_MFZ_BYTES = MAX_BACKUP_BYTES * 2 + 8192;

export function validBackupSize(size: unknown, limit = MAX_MFZ_BYTES): size is number {
  return typeof size === 'number' && Number.isSafeInteger(size) && size > 0 && size <= limit;
}

// Count UTF-8 bytes without allocating a second copy of a potentially large import.
export function boundedBackupText(value: unknown, limit = MAX_MFZ_BYTES): value is string {
  if (typeof value !== 'string' || !validBackupSize(value.length, limit)) return false;
  if (value.length * 3 <= limit) return true;
  let bytes = 0;
  for (const char of value) {
    const point = char.codePointAt(0)!;
    bytes += point <= 127 ? 1 : point <= 2047 ? 2 : point <= 65535 ? 3 : 4;
    if (bytes > limit) return false;
  }
  return true;
}
