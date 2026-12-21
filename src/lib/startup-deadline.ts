// Copyright © 2026 Qusay Khadour. All Rights Reserved.

// For optional work only. Never use a timeout to authorize access or accept an empty ledger.
export async function withinDeadline<T>(run: () => Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('startup-timeout')), ms);
    });
    return await Promise.race([run(), deadline]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
