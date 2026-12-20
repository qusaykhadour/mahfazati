import { assertMoneyMinor, snapshotRate } from './money';
import { isDebtPayment } from './payment-integrity';
import { t } from './i18n/translate';
import type { Category, Settings, Tx } from './types';

type Role = NonNullable<Tx['linkedTransferRole']>;
const labels = {'fx-difference':'tx.fxLoss','fx-gain':'tx.fxGain',commission:'tx.commission'} as const;
export function isLinkedRole(value:unknown):value is Role {
  return value==='commission'||value==='fx-difference'||value==='fx-gain';
}
export function linkedCategory(id?:string):Category|undefined {
  const role=id?.startsWith('transfer:') ? id.slice(9) : '';
  if (!isLinkedRole(role)) return;
  return {id:'transfer:'+role,name:t(labels[role]),kind:role==='fx-gain'?'income':'expense',
    color:role==='fx-gain'?'#09675E':'#103843',emoji:'arrow-right-left'};
}

// The net receipt already includes the commission. Only the remainder is FX.
export function exchangeDifference(fx:NonNullable<Tx['transferFx']>) {
  return fx.referenceMinor>0 ? fx.differenceMinor-(fx.commissionMinor??0) : 0;
}
export function groupKey(tx:Tx) { return tx.transferGroupId ?? tx.id; }
export function accountMembers(txs:Tx[],id:string) {
  const groups=new Set(txs.filter(x=>x.accountId===id || x.toAccountId===id).map(groupKey));
  return (tx:Tx)=>groups.has(groupKey(tx));
}

export function transferRows(parent:Tx, settings?:Settings, previous:Tx[]=[]):Tx[] {
  if(parent.linkedTransferRole || parent.affectsBalance===false) throw Error('linked-row-readonly');
  const root={...parent};
  delete root.transferGroupId;
  if(root.kind!=='transfer') {
    delete root.transferFx;
    delete root.toAmount;
    delete root.toAccountId;
    return [root];
  }
  const input=root.transferFx;
  if(!input || input.currency===root.currency || !root.toAccountId || !root.toAmount) {
    delete root.transferFx;
    return [root];
  }
  const fee=assertMoneyMinor(input.commissionMinor??0,'commission');
  const reference=assertMoneyMinor(input.referenceMinor,'fx.reference');
  if(fee<0 || reference<0 || !Number.isFinite(input.rate) || input.rate<=0 ||
    !Number.isFinite(input.referenceRate) || input.referenceRate<0) throw Error('invalid-transfer-fx');
  const fx={...input,differenceMinor:reference>0?reference-root.toAmount:0};
  root.transferFx=fx;
  root.transferGroupId=root.id;
  const rows=[root];
  const add=(role:Role,amount:number)=>{
    const prior=previous.find(x=>x.linkedTransferRole===role && x.currency===fx.currency);
    const appliedRate=prior?.appliedRate ?? (settings ? snapshotRate(settings,fx.currency) : undefined);
    const suffix=role==='commission'?'fee':'fx';
    const id=prior?.id ?? (root.id.length<=60 ? root.id+':'+suffix : root.id.slice(0,27)+'_'+root.id.slice(-31)+':'+suffix);
    rows.push({id,accountId:root.accountId,date:root.date,amount:assertMoneyMinor(amount,role),
      kind:role==='fx-gain'?'income':'expense',currency:fx.currency,
      transferGroupId:root.id,linkedTransferRole:role,affectsBalance:false,
      categoryId:'transfer:'+role,note:root.note || t(labels[role]),appliedRate});
  };
  const diff=exchangeDifference(fx);
  if(diff) add(diff>0?'fx-difference':'fx-gain',Math.abs(diff));
  if(fee) add('commission',fee);
  return rows;
}

// Only explicitly grouped records have children. Older transfers stay unchanged until edited.
export function restoreTransferGroups(rows:Tx[]):Tx[] {
  const linked=new Map<string,Tx[]>();
  const ids=new Set<string>();
  for(const row of rows){
    if(row.linkedTransferRole){
      const id=row.transferGroupId!;
      const siblings=linked.get(id)??[];
      siblings.push(row);
      linked.set(id,siblings);
    }else ids.add(row.id);
  }
  const result:Tx[]=[];
  for(const parent of rows){
    if(parent.linkedTransferRole) continue;
    if(!parent.transferGroupId){result.push(parent);continue;}
    const group=transferRows(parent,undefined,linked.get(parent.id));
    for(const child of group.slice(1)){
      if(ids.has(child.id)) throw Error('duplicate-transfer-id');
      ids.add(child.id);
    }
    result.push(...group);
  }
  return result;
}

export function putMovement(txs:Tx[],parent:Tx,settings:Settings,insert=false):Tx[] {
  const index=insert?0:txs.findIndex(row=>row.id===parent.id);
  if (index < 0 || isDebtPayment(parent) || (!insert && (txs[index].linkedTransferRole || isDebtPayment(txs[index])))) return txs;
  const previous=insert?[]:txs.filter(row=>groupKey(row)===parent.id);
  const rows=transferRows(parent,settings,previous);
  const kept=insert?txs:txs.filter(row=>groupKey(row)!==parent.id);
  const keys=new Set(rows.map(row=>row.id));
  if(kept.some(row=>keys.has(row.id))) throw Error('duplicate-transfer-id');
  return [...kept.slice(0,index),...rows,...kept.slice(index)];
}
