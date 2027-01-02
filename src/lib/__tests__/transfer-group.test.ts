import type {Tx, Account} from '../types';
import { transferRows,putMovement,groupKey } from '../transfer-group';
import { accountBalance,monthTotals } from '../selectors';
import { runIntegrityCheck } from '../analytics';
import { mergeLedger } from '../unified-ledger';
import { mergeAccounts } from '../account-operations';
import { withoutAccount,restoreRows } from '../wallet-changes';
import { defaultDB,parseImportedDB,loadDB,saveDB,setProfileScope } from '../storage';
import { recomputeBalancesFromJsonBigInt } from '../../db/migration';

const transfer:Tx={id:'parent',kind:'transfer',currency:'USD',accountId:'from',amount:10000,
  toAccountId:'to',toAmount:11000,date:'2026-12-10T12:00:00.000Z',
  transferFx:{rate:111,referenceRate:112,referenceMinor:11200,differenceMinor:200,commissionMinor:100,currency:'SYP'}};
const accounts:Account[]=[{id:'from',kind:'cash',opening:20000,currency:'USD',name:'A'},
  {id:'to',kind:'cash',opening:500,currency:'SYP',name:'B'}];
const sample=()=>({...defaultDB(),accounts,txs:transferRows(transfer)});
test('net receipt and fee produce two expenses, no duplicate debit',()=>{
  const db=sample();
  expect(db.txs.map(t=>t.amount)).toEqual([10000,100,100]);
  expect(monthTotals(db,'2026-12')).toEqual({income:0,expense:200});
  expect(accountBalance(db,'from')).toBe(10000);
  expect(accountBalance(db,'to')).toBe(11500);
  expect(recomputeBalancesFromJsonBigInt(db)).toEqual(new Map([['from',10000n],['to',11500n]]));
});
test('integrity check does not debit reporting-only transfer children twice',()=>{
  const db=sample();
  const report=runIntegrityCheck(db);
  expect(report).toMatchObject({ok:true,accountsChecked:2,txCount:3});
  expect(report.issues).toEqual([]);
  expect(accountBalance(db,'from')).toBe(10000);
  expect(accountBalance(db,'to')).toBe(11500);
});
test('edit through zero, gain and ordinary transaction, no standalone edits',()=>{
  const db=sample();
  const next=putMovement(db.txs,{...transfer,toAmount:11250},db.settings);
  expect(next[1]).toMatchObject({kind:'income',amount:150,linkedTransferRole:'fx-gain',affectsBalance:false});
  expect(putMovement(next,{...next[1],amount:999},db.settings)).toBe(next);
  expect(putMovement(next,{...transfer,toAmount:11100},db.settings)).toHaveLength(2);
  expect(putMovement(next,{...transfer,kind:'expense'},db.settings)).toHaveLength(1);
  expect(transferRows({...transfer,transferFx:{...transfer.transferFx!,referenceMinor:0,referenceRate:0}})).toHaveLength(2);
});
test('delete either account, undo group, merge and remap colliding ledgers',()=>{
  const db=sample();
  for(const a of accounts) expect(withoutAccount(db,a.id).txs).toHaveLength(0);
  expect(restoreRows([],db.txs,x=>groupKey(x)===transfer.id)).toEqual(db.txs);
  const joined=mergeLedger(db,db,'other');
  expect(joined.txs.slice(3).map(groupKey)).toEqual(Array(3).fill(joined.txs[3].id));
  const result=mergeAccounts({...db,accounts:[...accounts,{...accounts[0],id:'new'}]},'from','new');
  expect(result.ok && result.db.txs.every(row=>row.accountId==='new')).toBe(true);
});
test('sanitize rebuilds tampered children from parent, rejects invalid commission and round trips',async()=>{
  const db=sample();
  db.txs[1].amount=999;
  db.txs[0].transferFx!.differenceMinor=999;
  const clean=parseImportedDB(JSON.stringify(db));
  expect(clean.txs).toEqual(sample().txs);
  setProfileScope(null);
  await saveDB(clean);
  expect((await loadDB()).db.txs).toEqual(clean.txs);
  db.txs[0].transferFx!.commissionMinor=-1;
  expect(()=>parseImportedDB(JSON.stringify(db))).toThrow('invalid-commission');
});
