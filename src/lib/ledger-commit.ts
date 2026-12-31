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

// A small discovery marker keeps ordinary AsyncStorage-only startup independent of SQLite.
export const MIXED_LEDGER_PENDING_KEY = 'mahfazati.ledger.mixed-pending.v1';
let mixedTail: Promise<void> = Promise.resolve();
let intentSequence = 0;

function serializeMixed<T>(operation: () => Promise<T>): Promise<T> {
  const result = mixedTail.then(operation);
  mixedTail = result.then(() => undefined, () => undefined);
  return result;
}

async function clearMixedLedgerMarker(): Promise<void> {
  await AsyncStorage.removeItem(MIXED_LEDGER_PENDING_KEY);
  if (await AsyncStorage.getItem(MIXED_LEDGER_PENDING_KEY) !== null) throw Error('mixed-ledger-cleanup-unverified');
}

async function recoverMixedLedgerIntent(recoverStandalone = false): Promise<void> {
  const id = await AsyncStorage.getItem(MIXED_LEDGER_PENDING_KEY);
  // Undo a partially applied foreground AsyncStorage commit before replaying its final bytes.
  if (recoverStandalone || id !== null) await recoverJournal();
  if (id === null) return;
  if (!/^\d+:\d+$/.test(id)) throw Error('mixed-ledger-marker-invalid');
  const { readMixedLedgerOutbox, clearMixedLedgerOutbox } = await import('../db/live-ledger');
  const writes = await readMixedLedgerOutbox(id);
  if (writes) {
    // Recovery replaces immutable encrypted values. It never applies the SQLite changes again.
    await AsyncStorage.multiSet([...writes]);
    for (const [key, value] of writes) {
      if (await AsyncStorage.getItem(key) !== value) throw Error('mixed-ledger-write-unverified');
    }
    await clearMixedLedgerOutbox(id);
  }
  // No outbox means SQLite rolled back, or both sides were already verified before cleanup.
  await clearMixedLedgerMarker();
}

/** No ledger read sees the gap between SQLite's commit and AsyncStorage's verified writes. */
export function withMixedLedgerRead<T>(read: () => Promise<T>): Promise<T> {
  return serializeMixed(async () => {
    await recoverMixedLedgerIntent();
    return read();
  });
}

/** Caller holds withLedgerWrite; commitSqlite must persist its outbox in the same transaction. */
export function commitMixedLedger(
  commitSqlite: (intentId: string) => Promise<unknown>,
  rollbackSqlite: (intentId: string) => Promise<void>,
  scope: string | null,
  asyncScopes: string[],
): Promise<void> {
  return serializeMixed(async () => {
    await recoverMixedLedgerIntent();
    const id = `${Date.now()}:${++intentSequence}`;
    await AsyncStorage.setItem(MIXED_LEDGER_PENDING_KEY, id);
    if (await AsyncStorage.getItem(MIXED_LEDGER_PENDING_KEY) !== id) throw Error('mixed-ledger-marker-unverified');
    let reverted = false;
    try {
      await commitSqlite(id);
      const { readMixedLedgerOutbox, clearMixedLedgerOutbox } = await import('../db/live-ledger');
      const writes = await readMixedLedgerOutbox(id);
      if (!writes) throw Error('mixed-ledger-outbox-missing');
      try {
        await commitRecords(new Map(writes), asyncScopes);
      } catch (error) {
        // commitRecords verified its undo unless it explicitly reported that undo failed.
        if (error instanceof Error && error.message === 'ledger-rollback-failed') throw error;
        await rollbackSqlite(id); // Restore rows AND remove the outbox in one transaction.
        await clearMixedLedgerMarker();
        reverted = true;
        throw error;
      }
      await clearMixedLedgerOutbox(id);
      await clearMixedLedgerMarker();
    } catch (error) {
      if (reverted) throw error;
      // Commit outcome may be unknown. Require a verified reload before a new payment can be made.
      lockLedger(scope);
      throw Error('mixed-ledger-recovery-required');
    }
  });
}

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
    await serializeMixed(() => recoverMixedLedgerIntent(true));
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
