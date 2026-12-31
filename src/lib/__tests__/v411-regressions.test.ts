import { defaultDB, setProfileScope } from '../storage';
import { parseRatesFromHtml, guardFetchedQuotes, setRateFetchImpl, fetchRatesSafe } from '../rates';
import { convertMinor } from '../money';
import { runRule, withoutAccount, restoreRows } from '../wallet-changes';
import { bindWallet, searchIndex, snapshotPayload } from '../wallet-runtime';
import { getInsightsCacheReader, readTransactions } from '../../insights/engine/financialStatsEngine';
import { getLegacyRateProvider } from '../../core/seams/legacyRateProvider';
import { undo, pushUndo, UNDO_WINDOW_MS, __resetUndoForTests } from '../../context/UndoContext';
import { persistUnlock, registerBoot, clearPersistedUnlock } from '../lock-guard';
import { bump } from '../../core/epoch';

function feed(factor = 1) {
  return JSON.stringify({rates:[['USD',157.5,158],['EUR',171.3,173.2],['TRY',3.09,3.2]]
    .map(([code,buy,sell]) => ({code,cities:{damascus:{
      sell:Number(sell)*factor, buy:Number(buy)*factor,
    }}}))});
}

function sample() {
  const db = defaultDB();
  const prices = parseRatesFromHtml(feed());
  for (const code of ['USD','EUR','TRY'] as const) {
    const quote = prices[code]!;
    db.settings.rates[code] = {parallel:quote,official:quote};
  }
  db.recurring = [{id:'monthly',name:'test',currency:'USD',kind:'expense',amount:1234,accountId:'acc-cash-usd'}];
  return runRule(db,'monthly','2026-12-01','entry');
}

afterEach(() => {
  setProfileScope(null);
  setRateFetchImpl(null);
  __resetUndoForTests();
  jest.useRealTimers();
});

it('normalizes corroborated old provider quotes, accepts direct quotes and refuses ambiguous values', () => {
  const expected = {
    USD: { buy: 157.5, sell: 158, source: 'sp-today.com' },
    EUR: { buy: 171.3, sell: 173.2, source: 'sp-today.com' },
    TRY: { buy: 3.09, sell: 3.2, source: 'sp-today.com' },
  };
  const oldFeed = parseRatesFromHtml(feed(100));
  expect(oldFeed).toEqual(expected);
  // Without the corroborating feed, the old TRY pair stays ambiguous.
  expect(parseRatesFromHtml('{"rates":[{"code":"TRY","cities":{"damascus":{"buy":309,"sell":320}}}]}')).toEqual({});
  const q = parseRatesFromHtml(feed());
  expect(q).toEqual(expected);
  expect(guardFetchedQuotes(oldFeed, q).rejected).toEqual([]);
  const previous = {...q.TRY!,buy:309,sell:320};
  expect(guardFetchedQuotes(q,{TRY:previous}).rejected).toEqual([]);
  expect(guardFetchedQuotes(q,{TRY:{...previous,manual:true}}).rejected).toContain('TRY');
});

it('serves the real provider contract and leaves cached quotes untouched on network failure',async () => {
  setRateFetchImpl(async () => ({ok:true,url:'https://sp-today.com/',headers:{get:(k:string)=>k==='content-type'?'text/html':null},text:async()=>feed()}) as unknown as Response);
  const rows = await getLegacyRateProvider().getQuotes(['EUR','USD','TRY']);
  expect(rows.map(r=>r.currency).sort()).toEqual(['EUR','TRY','USD']);
  setRateFetchImpl(async () => { throw Error('offline'); });
  const prior = parseRatesFromHtml(feed());
  const result = await fetchRatesSafe(prior);
  expect(result.sourceUnavailable).toBe(true);
  expect({...prior,...result.quotes}).toEqual(prior);
});

it('snapshots rates and avoids losing cents to intermediate rounding', () => {
  const db = sample();
  expect(db.txs[0].appliedRate?.buy).toBe(157.5);
  expect(convertMinor(1,'TRY','USD',db.settings)).toBe(0);
  expect(convertMinor(100,'TRY','USD',db.settings)).toBe(2);
  expect(convertMinor(12,'TRY','USD',db.settings)).toBe(0);
  expect(convertMinor(24,'TRY','USD',db.settings)).toBe(0);
  const removed = withoutAccount(db,'acc-cash-usd');
  expect(removed.recurring).toHaveLength(0);
  expect(removed.txs).toHaveLength(0);
  expect(runRule(removed,'monthly','2026-12-02','ghost')).toBe(removed);
  expect(restoreRows([{...db.txs[0],id:'later'}], db.txs,()=>true).map(t=>t.id)).toEqual(['entry','later']);
});

it('finalizes the receipt after expiry exactly once and never after undo', () => {
  jest.useFakeTimers();
  const restore = jest.fn(), onFinalize = jest.fn();
  pushUndo({label:'entry',restore,onFinalize});
  jest.advanceTimersByTime(UNDO_WINDOW_MS-1);
  expect(onFinalize).not.toHaveBeenCalled();
  undo();
  jest.advanceTimersByTime(UNDO_WINDOW_MS);
  expect(restore).toHaveBeenCalledTimes(1);
  expect(onFinalize).not.toHaveBeenCalled();
  pushUndo({label:'entry',restore,onFinalize});
  jest.advanceTimersByTime(UNDO_WINDOW_MS);
  undo();
  expect(onFinalize).toHaveBeenCalledTimes(1);
  expect(restore).toHaveBeenCalledTimes(1);
});

it('isolates cached text, numeric search, insights and snapshot scope',async () => {
  const db = sample();
  setProfileScope('one');
  const release = bindWallet(db,'one','owner');
  try {
    const lookup = searchIndex(db), build = jest.fn(()=> 'food');
    lookup(db.txs[0],false,build);
    lookup(db.txs[0],false,build);
    expect(build).toHaveBeenCalledTimes(1);
    lookup(db.txs[0],true,build);
    expect(build).toHaveBeenCalledTimes(2);
    const reader = getInsightsCacheReader()!;
    const query = {sql:'SELECT * FROM transactions WHERE space_id = ?',spaceId:'one',tables:['transactions'],params:['one']};
    const rows = await readTransactions(reader,query);
    expect(rows[0]).toMatchObject({amountMinor:'1234',rateScaled:'1575000'});
    bump('lock');
    lookup(db.txs[0],false,build);
    expect(build).toHaveBeenCalledTimes(3);
    setProfileScope('two');
    expect(await readTransactions(reader,query)).toEqual([]);
    await expect(snapshotPayload(['two'])).rejects.toThrow('snapshot-scope');
  } finally { release(); }
});

it('binds persisted biometric grace to the user and discards it on background',async () => {
  await persistUnlock(1000,'biometric','user-1');
  expect(await registerBoot(1100)).toMatchObject({ownerId:'user-1',unlockedRecently:true});
  await clearPersistedUnlock();
  expect((await registerBoot(1200)).ownerId).toBeUndefined();
});
