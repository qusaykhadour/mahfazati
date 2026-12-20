import { hasAccountPayments } from './payment-integrity';
import { accountMembers } from './transfer-group';
import type { DB, Tx } from './types';
import { snapshotRate } from './money';

export function withoutAccount(db: DB, id: string): DB {
  if (hasAccountPayments(db, id)) return db;
  const related=accountMembers(db.txs,id);
  return {
    ...db,
    accounts: db.accounts.filter(a => a.id !== id),
    txs: db.txs.filter(t => !related(t)),
    recurring: db.recurring.filter(rule => rule.accountId !== id),
  };
}

// Restore only deleted rows. Preserve later changes to unrelated rows and settings.
export function restoreRows<T extends {id:string}>(current: T[], before: T[], removed: (row:T)=>boolean): T[] {
  const keys = new Set(current.map(x => x.id));
  const result = current.slice();
  before.forEach((row, i) => {
    if (removed(row) && !keys.has(row.id)) {
      result.splice(Math.min(i, result.length), 0, row);
      keys.add(row.id);
    }
  });
  return result;
}

export function runRule(db: DB, id: string, date: string, txId: string): DB {
  const rule = db.recurring.find(r => r.id === id);
  if (!rule || !db.accounts.some(a => a.id === rule.accountId && a.currency === rule.currency && !a.archived)) return db;
  const rate = snapshotRate(db.settings, rule.currency);
  const tx: Tx = {
    id:txId, date, kind:rule.kind, amount:rule.amount, currency:rule.currency,
    accountId:rule.accountId, categoryId:rule.categoryId, note:rule.note ?? rule.name,
    ...(rate ? {appliedRate:rate} : {}),
  };
  return {...db, txs:[tx,...db.txs],
    recurring: db.recurring.map(r => r.id === id ? {...r,lastRun:date} : r)};
}
