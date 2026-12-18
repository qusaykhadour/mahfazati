import type { DB, Tx } from './types';

type WithId = { id: string };
/** Preserve even colliding legacy ids. Remap references inside the same source only. */
function ids(current: WithId[], incoming: WithId[]) {
  const used = new Set(current.map(x => x.id));
  const map = new Map<string,string>();
  let seq = 0;
  for (const row of incoming) {
    if (map.has(row.id)) throw Error('ambiguous-ledger-id');
    let id = row.id;
    while (used.has(id)) id = 'joined_' + (++seq) + '_' + row.id.slice(0,40);
    used.add(id);
    map.set(row.id, id);
  }
  return (key:string) => map.get(key) ?? key;
}

export function mergeLedger(base: DB, source: DB, id: string,
  receipt: (tx:Tx, nextId:string)=>Tx['receipt'] = tx => tx.receipt): DB {
  if (base.ledgerSources?.includes(id)) return base;
  const account = ids(base.accounts,source.accounts);
  const category = ids(base.categories,source.categories);
  const transaction = ids(base.txs,source.txs);
  const cat = (key?:string) => key ? category(key) : undefined;
  const append = <T extends WithId>(left:T[],right:T[]):T[] => {
    const key = ids(left,right);
    return [...left,...right.map(row=>({...row,id:key(row.id)}))];
  };
  return {
    ...base,
    ledgerSources:[...(base.ledgerSources ?? []), id],
    accounts:[...base.accounts,...source.accounts.map(a=>({...a,id:account(a.id)}))],
    categories:[...base.categories,...source.categories.map(a=>({...a,id:category(a.id)}))],
    txs:[...base.txs,...source.txs.map(t=>({...t,id:transaction(t.id),
      transferGroupId:t.transferGroupId ? transaction(t.transferGroupId) : undefined,accountId:account(t.accountId),
      toAccountId:t.toAccountId ? account(t.toAccountId) : undefined,
      categoryId:cat(t.categoryId),receipt:receipt(t,transaction(t.id)),
      splits:t.splits?.map(s=>({...s,categoryId:category(s.categoryId)}))}))],
    debts:append(base.debts,source.debts),
    goals:append(base.goals,source.goals),
    budgets:append(base.budgets,source.budgets.map(b=>({...b,categoryId:category(b.categoryId)}))),
    recurring:append(base.recurring,source.recurring.map(r=>({...r,accountId:account(r.accountId),categoryId:cat(r.categoryId)}))),
  };
}
