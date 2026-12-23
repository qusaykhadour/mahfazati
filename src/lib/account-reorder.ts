// Copyright © 2026 Qusay Khadour. All Rights Reserved.

/**
 * إعادة ترتيب الحسابات — v4.6.0 / M1.
 * منطق نقي (worklet حيث يلزم) لا يمسّ الأرصدة ولا المعرّفات ولا مواضع المؤرشفة.
 */

export interface ReorderableAccount {
  id: string;
  archived?: boolean;
}

/** نقل معرّف خطوة واحدة (لأعلى/لأسفل عبر قارئ الشاشة). */
export function moveAccountId(ids: readonly string[], id: string, delta: number): string[] {
  const from = ids.indexOf(id);
  if (from < 0) return ids.slice();
  const to = from + delta;
  if (to < 0 || to >= ids.length) return ids.slice();
  const next = ids.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** ترتيب جديد بعد سحب من فهرس إلى فهرس. */
export function orderAfterDrag(ids: readonly string[], fromIndex: number, toIndex: number): string[] {
  const next = ids.slice();
  if (fromIndex < 0 || fromIndex >= next.length) return next;
  const target = Math.max(0, Math.min(next.length - 1, toIndex));
  if (target === fromIndex) return next;
  const [item] = next.splice(fromIndex, 1);
  next.splice(target, 0, item);
  return next;
}

/**
 * يعيد ملء مواضع الحسابات النشطة فقط داخل المصفوفة الأصلية.
 * - مواضع المؤرشفة وترتيبها يبقيان كما هما.
 * - إن اختلفت مجموعة المعرّفات أو الطول تُعاد المصفوفة نفسها دون تغيير.
 * - إن لم يتغير الترتيب تُعاد نفس المرجع (لا كتابة).
 */
export function accountsWithOrder<T extends ReorderableAccount>(
  accounts: readonly T[],
  orderedActiveIds: readonly string[],
): readonly T[] {
  const activeIds = accounts.filter((account) => !account.archived).map((account) => account.id);
  if (activeIds.length !== orderedActiveIds.length) return accounts;
  if (new Set(orderedActiveIds).size !== orderedActiveIds.length) return accounts;
  const activeSet = new Set(activeIds);
  if (!orderedActiveIds.every((id) => activeSet.has(id))) return accounts;
  const byId = new Map(accounts.map((account) => [account.id, account]));
  let cursor = 0;
  let changed = false;
  const next = accounts.map((account) => {
    if (account.archived) return account;
    const id = orderedActiveIds[cursor++];
    if (id === account.id) return account;
    changed = true;
    return byId.get(id) as T;
  });
  return changed ? next : accounts;
}

/**
 * الفهرس الهدف أثناء السحب: البطاقة التي مركزها أقرب إلى مركز البطاقة المسحوبة.
 * `heights` ارتفاعات البطاقات بالترتيب الحالي و`gap` الفاصل بينها.
 */
export function dragTargetIndex(
  heights: readonly number[],
  fromIndex: number,
  translationY: number,
  gap: number,
): number {
  'worklet';
  const count = heights.length;
  if (count === 0 || fromIndex < 0 || fromIndex >= count) return fromIndex;
  let draggedCenter = 0;
  let acc = 0;
  for (let i = 0; i < count; i++) {
    const height = heights[i] > 0 ? heights[i] : 0;
    if (i === fromIndex) draggedCenter = acc + height / 2 + translationY;
    acc += height + gap;
  }
  acc = 0;
  let best = fromIndex;
  let bestDistance = Infinity;
  for (let i = 0; i < count; i++) {
    const height = heights[i] > 0 ? heights[i] : 0;
    const center = acc + height / 2;
    const distance = Math.abs(center - draggedCenter);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = i;
    }
    acc += height + gap;
  }
  return best;
}
