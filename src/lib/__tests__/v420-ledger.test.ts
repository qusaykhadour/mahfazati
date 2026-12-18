import { mergeLedger } from '../unified-ledger';
import { receivedAtRate, transferFx } from '../transfer-fx';
import type { DB } from '../types';
import { biometricFirst } from '../security';
import * as auth from 'expo-local-authentication';

jest.mock('expo-local-authentication',()=>({authenticateAsync:jest.fn()}));
jest.mock('../i18n/translate',()=>({t:(key:string)=>key}));
jest.mock('../crypt',()=>({}));
jest.mock('../profiles',()=>({}));
jest.mock('../user-lock',()=>({}));

test('merge preserves both histories and remaps both transfer endpoints once',()=>{
  const base = {accounts:[{id:'cash'},{id:'bank'}],categories:[{id:'food'}],
    txs:[{id:'t',accountId:'cash',toAccountId:'bank',splits:[{categoryId:'food'}]}],
    debts:[],goals:[],budgets:[],recurring:[]} as unknown as DB;
  const joined = mergeLedger(base,base,'second');
  expect(joined.accounts).toHaveLength(4);
  expect(joined.txs).toHaveLength(2);
  expect(joined.txs[1].accountId).toBe(joined.accounts[2].id);
  expect(joined.txs[1].toAccountId).toBe(joined.accounts[3].id);
  expect(joined.txs[1].splits?.[0].categoryId).toBe(joined.categories[1].id);
  expect(mergeLedger(joined,base,'second')).toBe(joined);
  expect(base.accounts).toHaveLength(2);
});
test('commission is the reference minus actual in destination minor units',()=>{
  const net=receivedAtRate(10000,'USD','SYP','111.5');
  expect(net).toBe(11150);
  expect(transferFx(10000,net,'USD','SYP',112.4)).toMatchObject({rate:111.5,differenceMinor:90,currency:'SYP'});
  expect(transferFx(10000,11260,'USD','SYP',112.4)?.differenceMinor).toBe(-20);
  expect(transferFx(10000,11260,'USD','SYP',0)?.differenceMinor).toBe(0);
  expect(receivedAtRate(10000,'USD','TRY','٠٫٠٠٠١')).toBe(1);
});
test.each([['user_cancel',1],['authentication_failed',3]] as const)('PIN fallback on %s',async(error,count)=>{
  const authenticate=auth.authenticateAsync as jest.Mock;
  authenticate.mockReset().mockResolvedValue({success:false,error});
  expect(await biometricFirst('test',()=>true)).toBe(false);
  expect(authenticate).toHaveBeenCalledTimes(count);
});
