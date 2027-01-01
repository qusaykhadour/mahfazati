import type { DB } from './types';
import { addMinor, safeMinor, toSypMinor } from './money';
import { accountBalancesByCurrency, accountSummaries, currencyDistribution } from './selectors';

export interface ExposureRow {
  currency: DB['accounts'][number]['currency'];
  /** مجموع الأرصدة بأصغر وحدة بعملتها */
  balanceMinor: number;
  /** Unrounded fraction of gross currency exposure (0..1). */
  share: number | null;
  /** Whole points allocated across all displayed currencies. */
  sharePct: number | null;
}

/** Exposure has no partial-total label, so it requires a complete valuation. */
export function currencyExposure(db: DB): { rows: ExposureRow[]; totalSypMinor: number | null } {
  const active = db.accounts.filter(a => !a.archived);
  const buckets = accountBalancesByCurrency(active, accountSummaries(active, db.txs));
  const { rows: balances, total, missingCurrencies, totalWeight } = currencyDistribution(buckets, db.settings);
  const totalSypMinor = missingCurrencies.length || total === null ? null : safeMinor(Number(total));
  const rows = balances.map(({ code: currency, nativeMinor: balanceMinor, sypMinor, sharePct }) => {
    if (totalSypMinor === null || sypMinor === null) {
      return { currency, balanceMinor, share: null, sharePct: null };
    }
    const share = totalWeight > 0n ? Math.abs(sypMinor) / Number(totalWeight) : 0;
    return { currency, balanceMinor, share, sharePct: sharePct ?? 0 };
  });
  return { rows, totalSypMinor };
}

/** أثر تغيّر سعر عملة على صافي الثروة: كم تتغير الليرة لو تحرك السعر 10%؟ */
export function fxSensitivity(db: DB, currency: string, pct = 0.1): { up: number | null; down: number | null } {
  const active = db.accounts.filter(a => !a.archived && a.currency === currency);
  const summaries = accountSummaries(active, db.txs);
  const minor = active.reduce((s, a) => addMinor(s, summaries.get(a.id)!.balance), 0);
  const base = toSypMinor(minor, currency as never, db.settings);
  if (base === null) return { up: null, down: null };
  return { up: Math.round(base * pct), down: -Math.round(base * pct) };
}
