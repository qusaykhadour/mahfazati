import { MAX_MONEY_MINOR } from './money';

/**
 * 💰 منطق أهداف الادخار — دوال نقية بلا React وبلا تخزين (Phase 4A-2).
 *
 * قسم «المدخرات والأهداف» صار داخل شاشة «الحسابات»، وفيه إيداع/سحب مباشر من
 * الهدف. الحساب هنا (لا في الشاشة) حتى يُختبر بلا واجهة:
 *  - السحب لا ينزل بالمُحصّل تحت الصفر (يُقصّ إلى صفر ويُعلَن `capped`).
 *  - المبلغ صفر أو سالب أو غير رقمي لا يغيّر شيئاً (`changed: false`) — فلا
 *    يُسجَّل «إيداع» فارغ في المخزون.
 *  - السقف `MAX_MONEY_MINOR` يمنع أي تجاوز عددي عند جمع كبيرين.
 */

export type GoalMove = 'deposit' | 'withdraw';

export interface GoalMoveResult {
  /** المُحصّل الجديد بأصغر وحدة (عدد صحيح غير سالب) */
  saved: number;
  /** هل تغيّرت القيمة فعلاً؟ (المبلغ صفر ⇒ لا) */
  changed: boolean;
  /** هل قُصّ السحب عند صفر (المبلغ أكبر من المتوفّر)؟ */
  capped: boolean;
}

/** تقريب آمن إلى عدد صحيح غير سالب داخل السقف المالي */
function safeMinor(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  const rounded = Math.round(value);
  if (rounded <= 0) return 0;
  return Math.min(rounded, MAX_MONEY_MINOR);
}

/** تطبيق إيداع أو سحب على المُحصّل الحالي — بلا تعديل أي كائن */
export function moveGoalSaved(currentSaved: number, amountMinor: number, move: GoalMove): GoalMoveResult {
  const saved = safeMinor(currentSaved);
  const amount = safeMinor(amountMinor);
  if (amount <= 0) return { saved, changed: false, capped: false };
  if (move === 'deposit') {
    return { saved: Math.min(saved + amount, MAX_MONEY_MINOR), changed: true, capped: false };
  }
  const next = saved - amount;
  if (next < 0) return { saved: 0, changed: saved !== 0, capped: true };
  return { saved: next, changed: true, capped: false };
}

/** نسبة الإنجاز 0..1 (هدف غير موجب ⇒ صفر، لا قسمة على صفر) */
export function goalRatio(saved: number, target: number): number {
  const goal = safeMinor(target);
  if (goal <= 0) return 0;
  return Math.max(0, Math.min(1, safeMinor(saved) / goal));
}

/** هل بلغ الهدف؟ (الهدف الصفري ليس هدفاً منجزاً) */
export function goalCompleted(saved: number, target: number): boolean {
  const goal = safeMinor(target);
  return goal > 0 && safeMinor(saved) >= goal;
}
