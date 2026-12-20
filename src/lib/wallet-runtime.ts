import type { CacheReader, CachedRecord, Hex, UnixMs } from '../core/contracts';
import { current } from '../core/epoch';
import { getCacheReader } from '../core/seams/cacheReader';
import { SESSION_CACHE_MAX_ENTRIES, getActiveSpaceId, switchActiveSpace } from '../cache/sessionRecordCache';
import { setInsightsCacheReader } from '../insights/engine/financialStatsEngine';
import { setRateHistorySpace } from './rates';
import { decimalRatio, minorFactor, rateQuote } from './money';
import { getProfileScope } from './storage';
import { exportUserBundle } from './profiles';
import type { DB } from './types';

export function memoryRecord(spaceId:string, id:string, decrypted:unknown): CachedRecord {
  const now = Date.now();
  // Derived RAM entry only. Never returned to the encrypted storage writer.
  return {id,spaceId,table:'transactions',data:new Uint8Array(0),rowMac:'' as Hex,
    createdAt:now as UnixMs,expiresAt:(now+300000) as UnixMs,decrypted};
}

export function financialRows(db: DB) {
  return db.txs.flatMap(tx => {
    if (tx.kind === 'transfer') return [];
    const atMs = Date.parse(tx.date);
    const buy = tx.currency === 'SYP' ? 1 :
      tx.appliedRate?.buy ?? rateQuote(db.settings,tx.currency).buy;
    if (!Number.isFinite(buy) || buy <= 0) return [];
    const [n, d] = decimalRatio(buy);
    const denominator = d * BigInt(minorFactor(tx.currency));
    const scaled = Number((n * 1_000_000n + denominator / 2n) / denominator);
    if (!Number.isSafeInteger(tx.amount) || tx.amount <= 0 || !Number.isFinite(atMs)
        || !Number.isSafeInteger(scaled) || scaled <= 0) return [];
    return [{id:tx.id,kind:tx.kind, amountMinor:String(tx.amount),currency:tx.currency,
      rateScaled:String(scaled),atMs,category:tx.categoryId ?? 'other'}];
  });
}
let wallet: {db:DB;space:string;owner:string|null} | null = null;
export function bindWallet(db:DB, space:string, owner:string|null) {
  const cache = switchActiveSpace(space);
  cache.invalidateTable('transactions');
  setRateHistorySpace(space);
  const mounted = {db,space,owner};
  wallet = mounted;
  const source = getCacheReader();
  const reader:CacheReader = {
    ...source,
    async get(query) {
      const epoch = current();
      const active = () => wallet === mounted && getProfileScope() === space &&
        getActiveSpaceId() === space && current() === epoch;
      if (!active() || query.spaceId !== space || query.tables.length !== 1 ||
          query.tables[0] !== 'transactions' || query.params[0] !== space) return null;
      const hit = await source.get(query);
      if (!active()) return null;
      if (hit) return hit;
      const record = memoryRecord(space,'insights',financialRows(db));
      await source.set(query,record);
      return active() ? record : null;
    },
  };
  setInsightsCacheReader(reader);
  return () => {
    if (wallet === mounted) {
      wallet = null;
      setInsightsCacheReader(null);
      setRateHistorySpace(null);
      cache.clear();
    }
  };
}

export async function snapshotPayload(ids:string[]):Promise<string> {
  const bound = wallet;
  const epoch = current();
  if (!bound?.owner || !ids.length || new Set(ids).size !== ids.length || !ids.includes(bound.space) || getProfileScope() !== bound.space)
    throw Error('snapshot-scope');
  const bundle = await exportUserBundle(bound.owner);
  if (!bundle || bundle.user.id !== bound.owner || wallet !== bound ||
      getProfileScope() !== bound.space || current() !== epoch) throw Error('snapshot-stale');
  const selected = bundle.spaces.filter(space => ids.includes(space.id));
  if (new Set(ids).size !== selected.length) throw Error('snapshot-incomplete');
  return JSON.stringify({...bundle,spaces:selected.map(space =>
    space.id === bound.space ? {...space,db:bound.db} : space)});
}

export function searchIndex(db:DB) {
  // A full scan larger than the LRU evicts its own next hits on every keystroke.
  if (db.txs.length > SESSION_CACHE_MAX_ENTRIES) {
    return (_tx: DB['txs'][number], _numeric: boolean, build: () => string) => build();
  }
  return (tx:DB['txs'][number], numeric:boolean, build:()=>string):string => {
    const space = getProfileScope();
    if (!space || wallet?.db !== db || wallet.space !== space || getActiveSpaceId() !== space) return build();
    const cache = switchActiveSpace(space);
    const ticket = cache.beginRead();
    const id = 'search:' + Number(numeric) + ':' + tx.id;
    const cached = cache.get(id);
    if (cached) return cached.searchBlob;
    const text = build();
    cache.commit({...memoryRecord(space,id,null),searchBlob:text},ticket,id);
    return text;
  };
}
