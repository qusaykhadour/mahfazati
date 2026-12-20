import type { DB } from './types';
import { addMinor, toSypMinor } from './money';
import { accountSummaries } from './selectors';

export interface ExposureRow {
  currency: DB['accounts'][number]['currency'];
  /** مجموع الأرصدة بأصغر وحدة بعملتها */
  balanceMinor: number;
  /** نسبة من إجمالي الثروة بالليرة (0..1) */
  share: number;
}

/**
 * مؤشر التعرض للعملة: كل رصيد يُحوَّل لليرة بسعر السوق المختار، والنصيب =
 * رصيد العملة ÷ إجمالي الثروة. متأثر تغيّر سعر الصرف بشكل مباشر (بيعية).
 */
export function currencyExposure(db: DB): { rows: ExposureRow[]; totalSypMinor: number } {
  const totals = new Map<string, number>();
  const active = db.accounts.filter(a => !a.archived);
  const summaries = accountSummaries(active, db.txs);
  for (const a of active) {
    totals.set(a.currency, addMinor(totals.get(a.currency) ?? 0, summaries.get(a.id)!.balance));
  }
  const totalSypMinor = [...totals.entries()].reduce(
    (sum, [cur, minor]) => addMinor(sum, toSypMinor(minor, cur as never, db.settings)),
    0,
  );
  const rows: ExposureRow[] = [...totals.entries()]
    .map(([currency, balanceMinor]) => ({
      currency: currency as never,
      balanceMinor,
      share: totalSypMinor > 0 ? toSypMinor(balanceMinor, currency as never, db.settings) / totalSypMinor : 0,
    }))
    .sort((a, b) => b.share - a.share);
  return { rows, totalSypMinor };
}

/** أثر تغيّر سعر عملة على صافي الثروة: كم تتغير الليرة لو تحرك السعر 10%؟ */
export function fxSensitivity(db: DB, currency: string, pct = 0.1): { up: number; down: number } {
  const active = db.accounts.filter(a => !a.archived && a.currency === currency);
  const summaries = accountSummaries(active, db.txs);
  const minor = active.reduce((s, a) => addMinor(s, summaries.get(a.id)!.balance), 0);
  const base = toSypMinor(minor, currency as never, db.settings);
  return { up: Math.round(base * pct), down: -Math.round(base * pct) };
}
