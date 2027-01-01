import type { DB, Debt } from './types';
import { addPricedMinor, toSypMinor } from './money';

/** صافي الموقف مع شخص واحد بالليرة: موجب = لي عند الناس، سالب = عليّ */
export function netWithPerson(db: DB, person: string): number | null {
  let net = 0;
  for (const d of db.debts) {
    if (d.person.trim() !== person.trim() || d.archived) continue;
    const remaining = d.amount - d.paid;
    if (remaining <= 0) continue;
    const syp = toSypMinor(remaining, d.currency, db.settings);
    if (syp === null) return null;
    net += d.direction === 'owed' ? syp : -syp;
  }
  return net;
}

export interface NettingPair {
  person: string;
  /** صافي بالليرة — موجب يستلم، سالب يدفع */
  netSypMinor: number | null;
}

/** المقاصة المشتركة: صافي كل شخص عبر كل العملات والديون غير المؤرشفة */
export function nettingPairs(db: DB): NettingPair[] {
  const byPerson = new Map<string, number | null>();
  for (const d of db.debts) {
    if (d.archived) continue;
    const remaining = d.amount - d.paid;
    if (remaining <= 0) continue;
    const sign = d.direction === 'owed' ? 1 : -1;
    const syp = toSypMinor(sign * remaining, d.currency, db.settings);
    const person = d.person.trim();
    const previous = byPerson.get(person);
    byPerson.set(person, addPricedMinor(previous === undefined ? 0 : previous, syp));
  }
  return [...byPerson.entries()]
    .filter(([, net]) => net !== 0)
    .map(([person, netSypMinor]) => ({ person, netSypMinor }))
    .sort((a, b) => Math.abs(b.netSypMinor ?? 0) - Math.abs(a.netSypMinor ?? 0));
}

export interface DueSoonDebt {
  debt: Debt;
  daysLeft: number;
}

/** ديون مستحقة خلال ٧ أيام أو متأخرة — بلا إشعارات نظام، بانر داخل التطبيق فقط */
export function debtsDueSoon(db: DB, today = new Date(), windowDays = 7): DueSoonDebt[] {
  const out: DueSoonDebt[] = [];
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  for (const d of db.debts) {
    if (d.archived || !d.dueDate) continue;
    const remaining = d.amount - d.paid;
    if (remaining <= 0) continue;
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d.dueDate);
    const due = dateOnly
      ? new Date(Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])))
      : new Date(d.dueDate);
    if (Number.isNaN(due.getTime())) continue;
    if (
      dateOnly &&
      (due.getUTCFullYear() !== Number(dateOnly[1]) ||
        due.getUTCMonth() !== Number(dateOnly[2]) - 1 ||
        due.getUTCDate() !== Number(dateOnly[3]))
    ) {
      continue;
    }
    const dueDay = dateOnly ? due.getTime() : Date.UTC(due.getFullYear(), due.getMonth(), due.getDate());
    const daysLeft = Math.round((dueDay - start) / (24 * 60 * 60 * 1000));
    if (daysLeft <= windowDays) out.push({ debt: d, daysLeft });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}
