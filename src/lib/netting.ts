import type { DB, Debt } from './types';
import { toSypMinor } from './money';

/** صافي الموقف مع شخص واحد بالليرة: موجب = لي عند الناس، سالب = عليّ */
export function netWithPerson(db: DB, person: string): number {
  let net = 0;
  for (const d of db.debts) {
    if (d.person.trim() !== person.trim() || d.archived) continue;
    const remaining = d.amount - d.paid;
    if (remaining <= 0) continue;
    const syp = toSypMinor(remaining, d.currency, db.settings);
    net += d.direction === 'owed' ? syp : -syp;
  }
  return net;
}

export interface NettingPair {
  person: string;
  /** صافي بالليرة — موجب يستلم، سالب يدفع */
  netSypMinor: number;
}

/** المقاصة المشتركة: صافي كل شخص عبر كل العملات والديون غير المؤرشفة */
export function nettingPairs(db: DB): NettingPair[] {
  const byPerson = new Map<string, number>();
  for (const d of db.debts) {
    if (d.archived) continue;
    const remaining = d.amount - d.paid;
    if (remaining <= 0) continue;
    const syp = toSypMinor(remaining, d.currency, db.settings);
    const sign = d.direction === 'owed' ? 1 : -1;
    const person = d.person.trim();
    byPerson.set(person, (byPerson.get(person) ?? 0) + sign * syp);
  }
  return [...byPerson.entries()]
    .filter(([, net]) => net !== 0)
    .map(([person, netSypMinor]) => ({ person, netSypMinor }))
    .sort((a, b) => Math.abs(b.netSypMinor) - Math.abs(a.netSypMinor));
}

export interface DueSoonDebt {
  debt: Debt;
  daysLeft: number;
}

/** ديون مستحقة خلال ٧ أيام أو متأخرة — بلا إشعارات نظام، بانر داخل التطبيق فقط */
export function debtsDueSoon(db: DB, today = new Date(), windowDays = 7): DueSoonDebt[] {
  const out: DueSoonDebt[] = [];
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  for (const d of db.debts) {
    if (d.archived || !d.dueDate) continue;
    const remaining = d.amount - d.paid;
    if (remaining <= 0) continue;
    const due = new Date(d.dueDate);
    const daysLeft = Math.round((due.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
    if (daysLeft <= windowDays) out.push({ debt: d, daysLeft });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}
