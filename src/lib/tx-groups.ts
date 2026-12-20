import type { Tx } from './types';
import { dayKey, dayLabel } from './selectors';

/**
 * 🗓️ تجميع الحركات حسب اليوم — عرض «الحركات» الزمني (v4.0.0 / Phase 4A-2).
 *
 * الشاشة تعرض الأحدث أولاً، وتحت كل عنوان يوم حركاته. العناوين:
 *   `حركات اليوم` · `الأمس` · ثم التاريخ المنسّق («الاثنين 15 كانون الأول»).
 * العربية والإنجليزية كلتاهما من هنا حتى لا تتفرّق صيغة العنوان بين الشاشات،
 * والوقت المرجعي (`now`) يُمرَّر للاختبار الحتمي.
 */
export interface TxDayGroup {
  /** مفتاح اليوم بصيغة YYYY-MM-DD */
  day: string;
  label: string;
  txs: Tx[];
}

/** عنوان مجموعة يوم واحد — يعتمد على اليوم/الأمس وليس على وجود حركات اليوم */
export function txDayHeading(date: string | Date, locale: 'ar' | 'en' = 'ar', now: Date = new Date()): string {
  const key = dayKey(date);
  const todayKey = dayKey(now);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayKey = dayKey(yesterday);
  if (key === todayKey) return locale === 'en' ? "Today's transactions" : 'حركات اليوم';
  if (key === yesterdayKey) return locale === 'en' ? 'Yesterday' : 'الأمس';
  return dayLabel(date, locale);
}

/**
 * تجميع قائمة حركات (مصفّاة أصلاً) في مجموعات يومية:
 *  - الأيام من الأحدث إلى الأقدم.
 *  - داخل اليوم من الأحدث إلى الأقدم (ISO 8601 يُقارَن نصياً بشكل صحيح).
 *  - لا تعدّل المصفوفة الأصلية ولا كائنات الحركات.
 */
export function groupTxsByDay(txs: Tx[], locale: 'ar' | 'en' = 'ar', now: Date = new Date()): TxDayGroup[] {
  const source = Array.isArray(txs) ? txs : [];
  const map = new Map<string, Tx[]>();
  for (const tx of source) {
    if (!tx) continue;
    const key = dayKey(tx.date);
    const list = map.get(key);
    if (list) list.push(tx);
    else map.set(key, [tx]);
  }
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))
    .map(([day, group]) => ({
      day,
      label: txDayHeading(group[0]?.date ?? day, locale, now),
      txs: [...group].sort((a, b) => {
        const da = typeof a.date === 'string' ? a.date : '';
        const db = typeof b.date === 'string' ? b.date : '';
        if (da === db) return 0;
        return da < db ? 1 : -1;
      }),
    }));
}

// A single day may contain the entire ledger. Bound the work of one virtual cell.
export const TX_BLOCK_ROWS = 10;
export const INITIAL_TX_BLOCKS = 5;

export function txRenderBlocks(groups: TxDayGroup[]) {
  return groups.flatMap(group => {
    const count = Math.ceil(group.txs.length / TX_BLOCK_ROWS);
    return Array.from({ length: count }, (_, i) => ({
      key: group.day + ':' + i,
      label: group.label,
      first: i === 0,
      last: i === count - 1,
      txs: count === 1 ? group.txs : group.txs.slice(i * TX_BLOCK_ROWS, (i + 1) * TX_BLOCK_ROWS),
    }));
  });
}
