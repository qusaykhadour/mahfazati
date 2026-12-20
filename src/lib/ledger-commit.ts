// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import AsyncStorage from '@react-native-async-storage/async-storage';

let tail: Promise<void> = Promise.resolve();
const readOnlyLocked = new Set<string | null>();

export function lockLedger(scope: string | null) {
  readOnlyLocked.add(scope);
}

export function isLedgerLocked(scope: string | null) {
  return readOnlyLocked.has(scope);
}

export function assertLedgerWritable(scope: string | null) {
  if (isLedgerLocked(scope)) throw Error('ledger-read-only');
}

export function markLedgerVerified(scope: string | null) {
  readOnlyLocked.delete(scope);
}

/** Serialize the read/modify/write sequence, including compensation. */
export function withLedgerWrite<T>(operation: () => Promise<T>): Promise<T> {
  const result = tail.then(operation);
  tail = result.then(() => undefined, () => undefined);
  return result;
}

/** Caller holds withLedgerWrite. Keep the original bytes until cleanup succeeds. */
export async function commitRecords(writes: Map<string, string>, scopes: string[], cleanup: string[] = []) {
  const before = new Map<string, string | null>();
  for (const key of [...writes.keys(), ...cleanup]) {
    before.set(key, await AsyncStorage.getItem(key));
  }
  try {
    // Android uses a single SQLite transaction. Other adapters can partially apply a batch.
    await AsyncStorage.multiSet([...writes]);
    for (const [key, value] of writes) {
      if (await AsyncStorage.getItem(key) !== value) throw Error('ledger-write-unverified');
    }
    for (const key of cleanup) {
      if (before.get(key) === null) continue;
      await AsyncStorage.removeItem(key);
      if (await AsyncStorage.getItem(key) !== null) throw Error('ledger-cleanup-unverified');
    }
  } catch (error) {
    let failed = false;
    for (const [key, value] of before) {
      try {
        if (await AsyncStorage.getItem(key) === value) continue;
        if (value === null) await AsyncStorage.removeItem(key);
        else await AsyncStorage.setItem(key, value);
        if (await AsyncStorage.getItem(key) !== value) failed = true;
      } catch {
        failed = true;
      }
    }
    if (failed) {
      scopes.forEach(lockLedger);
      throw Error('ledger-rollback-failed');
    }
    throw error;
  }
}
