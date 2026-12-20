// Copyright © 2026 Qusay Khadour. All Rights Reserved.

/**
 * Bounded wait for a PIN-related task.
 *
 * Lives in its own module so `backup-fast.ts` and `pin-access.ts` no longer
 * form a circular import: backup-fast only needs this timer, while pin-access
 * re-exports it for existing callers.
 */
export async function boundedPinTask<T>(operation: Promise<T>, delay = 15000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('pin-timeout')), delay);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
