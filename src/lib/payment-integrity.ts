// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import type { DB, Tx } from './types';

// A merge can rename an id. Older rows may retain only the reserved prefix.
export function isDebtPayment(tx?: Partial<Tx>): boolean {
  return !!(tx?.paymentDebtId || tx?.paymentSpaceId || tx?.id?.startsWith('payment-'));
}

export function hasAccountPayments(db: DB, id: string): boolean {
  return db.txs.some(tx => tx.accountId === id && isDebtPayment(tx));
}

export function hasDebtPayments(db: DB, id: string): boolean {
  return db.debts.some(d => d.id === id && d.hasLinkedPayments) ||
    db.txs.some(tx => tx.paymentDebtId === id);
}

// Compare by field, independent of JSON key order after sanitizing a snapshot.
function paymentFields(tx: Tx) {
  return JSON.stringify([tx.accountId, tx.amount, tx.currency, tx.kind, tx.paymentDebtId,
    tx.paymentSpaceId, tx.date, tx.note, tx.categoryId, tx.affectsBalance, tx.transferGroupId,
    tx.linkedTransferRole, tx.transferFx, tx.toAccountId, tx.toAmount, tx.splits, tx.appliedRate, tx.receipt]);
}

/** Ordinary edits cannot rewrite a payment or either financial endpoint. */
export function preservesPayments(before: DB, after: DB, allowImportedRows = false): boolean {
  if (before.txs === after.txs && before.debts === after.debts && before.accounts === after.accounts) return true;
  const payments = new Map<string, Tx>();
  const debtIds = new Set<string>();
  const accountIds = new Set<string>();
  for (const tx of before.txs) {
    if (!isDebtPayment(tx)) continue;
    if (payments.has(tx.id)) return false;
    payments.set(tx.id, tx);
    if (tx.paymentDebtId) debtIds.add(tx.paymentDebtId);
    accountIds.add(tx.accountId);
  }
  if (before.txs !== after.txs) {
    const matched = new Set<string>();
    for (const tx of after.txs) {
      const old = payments.get(tx.id);
      if (!old) {
        if (!allowImportedRows && isDebtPayment(tx)) return false;
        continue;
      }
      if (old !== tx && paymentFields(old) !== paymentFields(tx)) return false;
      if (matched.has(tx.id)) return false;
      matched.add(tx.id);
    }
    if (matched.size !== payments.size) return false;
  }
  if (before.accounts !== after.accounts && accountIds.size) {
    const accounts = new Map(after.accounts.map(a => [a.id, a.currency]));
    if (before.accounts.some(a => accountIds.has(a.id) && accounts.get(a.id) !== a.currency)) return false;
  }
  if (before.debts === after.debts) return true;
  const debts = new Map(after.debts.map(d => [d.id, d]));
  return before.debts.every(old => {
    if (!old.hasLinkedPayments && !debtIds.has(old.id)) return true;
    const next = debts.get(old.id);
    return !!next && next.paid === old.paid && next.amount >= next.paid &&
      next.currency === old.currency && next.direction === old.direction &&
      (!old.hasLinkedPayments || !!next.hasLinkedPayments);
  });
}
