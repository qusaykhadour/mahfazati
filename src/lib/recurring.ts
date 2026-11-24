import type { DB } from './types';

/** حالة قاعدة متكررة بالنسبة لهذا الشهر */
export interface RecurringDue {
  id: string;
  name: string;
  kind: 'expense' | 'income';
  /** بسبب (يوم الشهر حان ولم يُنفَّذ هذا الشهر) أو مجرد قاعدة بلا جدولة */
  due: boolean;
  dayOfMonth?: number | null;
}

/** هل صار يوم التنفيذ هذا الشهر ولم تُنفَّذ؟ (بلا إشعارات نظام — تنبيه داخل التطبيق فقط) */
export function recurringDue(db: DB, today = new Date()): RecurringDue[] {
  const monthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  const day = today.getDate();
  const out: RecurringDue[] = [];
  for (const r of db.recurring) {
    if (!r.dayOfMonth) continue;
    const ranThisMonth = (r.lastRun ?? '').startsWith(monthStr);
    out.push({ id: r.id, name: r.name, kind: r.kind, due: !ranThisMonth && day >= r.dayOfMonth, dayOfMonth: r.dayOfMonth });
  }
  return out.filter((r) => r.due);
}
