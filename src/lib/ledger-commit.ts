// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { finishJournal, prepareUndo, recoverJournal } from './ledger-journal';
import { preservesPayments } from './payment-integrity';
import type { DB } from './types';

/** Run under the write lock against the latest committed ledger, not the UI snapshot. */
export function assertStandaloneWrite(current: DB, next: DB, allowImportedRows = false) {
  if (!preservesPayments(current, next, allowImportedRows)) throw Error('linked-debt-payment');
}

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
  const result = tail.then(async () => {
    await recoverJournal();
    return operation();
  });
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
    const count = await prepareUndo(before);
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
    await finishJournal(count);
  } catch (error) {
    try {
      if (await recoverJournal() === 'done') return;
    } catch {
      scopes.forEach(lockLedger);
      throw Error('ledger-rollback-failed');
    }
    throw error;
  }
}
