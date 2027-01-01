import { localMonthKey } from './date-time';
import type { DB } from './types';

/** حالة قاعدة متكررة بالنسبة لهذا الشهر */
export interface RecurringDue {
  id: string;
  name: string;
  kind: 'expense' | 'income';
  /** بسبب (يوم الشهر حان ولم يُنفَّذ هذا الشهر) أو مجرد قاعدة بلا جدولة */
  due: boolean;
  /** اليوم الفعلي للاستحقاق بعد التثبيت على آخر يوم متاح في الشهر */
  dayOfMonth?: number | null;
}

/** عدد أيام الشهر المعطى (شهر بفهرسة صفرية: 0 = يناير) */
export function daysInMonth(year: number, monthIndex: number): number {
  // اليوم صفر من الشهر التالي = آخر يوم في الشهر الحالي
  return new Date(year, monthIndex + 1, 0).getDate();
}

/**
 * اليوم الفعلي للاستحقاق داخل الشهر: القواعد المضبوطة على 29/30/31 في شهر أقصر
 * (فبراير أو الأشهر ذات 30 يوماً) تُثبَّت على آخر يوم متاح بدل أن تفوت.
 */
export function effectiveDayOfMonth(dayOfMonth: number, ref: Date = new Date()): number {
  const days = daysInMonth(ref.getFullYear(), ref.getMonth());
  return Math.min(dayOfMonth, Math.max(1, days));
}

/** هل صار يوم التنفيذ هذا الشهر ولم تُنفَّذ؟ (بلا إشعارات نظام — تنبيه داخل التطبيق فقط) */
export function recurringDue(db: DB, today = new Date()): RecurringDue[] {
  const month = localMonthKey(today);
  const day = today.getDate();
  const out: RecurringDue[] = [];
  for (const r of db.recurring) {
    if (!r.dayOfMonth) continue;
    const ranThisMonth = r.lastRun != null && localMonthKey(r.lastRun) === month;
    // تُثبَّت على آخر يوم متاح في الشهر المستهدف (31 → 28 في فبراير مثلاً)
    const dueDay = effectiveDayOfMonth(r.dayOfMonth, today);
    out.push({ id: r.id, name: r.name, kind: r.kind, due: !ranThisMonth && day >= dueDay, dayOfMonth: dueDay });
  }
  return out.filter((r) => r.due);
}
