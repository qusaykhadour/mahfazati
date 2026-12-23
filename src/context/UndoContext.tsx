import React, { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import { subscribeAppLocked } from '../lib/lock-signal';

/**
 * نظام التراجع العام (Undo) — نافذة واحدة فقط، ٥ ثوانٍ.
 *
 * المشكلة: الحذف في هذا التطبيق نهائي فوري (حركة، حساب، دين، ميزانية، تصنيف…)،
 * وأي نقرة خاطئة تعني فقدان بيانات لا رجعة فيه. الحل: نافذة سماح قصيرة يعيد فيها
 * المستخدم آخر عملية حذف واحدة بضغطة واحدة، ثم يصبح الحذف نهائياً بصمت.
 *
 * قيود التصميم:
 *  - **تراجع واحد فقط**: حذف جديد يُلغي فرصة استرجاع الحذف السابق (يصبح نهائياً)
 *    بدل تكديس طابور لا يفهمه المستخدم في شريط صغير.
 *  - **العمل من خارج React**: الحذف يحدث داخل `store.tsx` (ليس مكوّناً)، لذلك
 *    `pushUndo` دالة وحدة (module singleton) بلا سياق React — تماماً كأسلوب
 *    `src/lib/lock-trace.ts`: مشتركون في `Set` + لقطة ثابتة عبر `useSyncExternalStore`.
 *    الاستدعاء قبل تركيب `UndoProvider` (أو بلا مزوّد إطلاقاً) آمن ولا يرمي.
 *  - **المؤقّت هنا لا في المكوّن**: النافذة تنتهي حتى لو لم يكن الشريط مركّباً،
 *    وحتى لو أُعيد تركيب الشجرة (فتح القفل، تبديل مستخدم…).
 *  - **استرجاع مرة واحدة فقط**: `undo()` يفرّغ اللقطة **قبل** تنفيذ `restore`،
 *    فأي نداء ثانٍ (نقرة مزدوجة، إعادة تصيير) لا يُعيد التنفيذ.
 */

/** طول نافذة التراجع: ٥ ثوانٍ */
export const UNDO_WINDOW_MS = 5000;

export interface UndoEntry {
  /** معرّف فريد لكل حذف — يُستخدم لإعادة تشغيل حركة شريط التقدّم */
  id: string;
  /** اسم العنصر المحذوف كما يُعرض في «تم الحذف: {name}» */
  label: string;
  /** يُعيد إدراج اللقطة السابقة في قاعدة البيانات — يُنفَّذ مرة واحدة عند التراجع فقط */
  restore: () => void;
  /** نداء اختياري بعد نجاح الاسترجاع (تنبيه، إغلاق نافذة، …) */
  onRestored?: () => void;
  onFinalize?: () => void;
}

export interface UndoPushInput {
  label: string;
  restore: () => void;
  onRestored?: () => void;
  onFinalize?: () => void;
}

export interface UndoApi {
  undo: () => void;
  dismiss: () => void;
  current: UndoEntry | null;
}

/* ------------------------------------------------------------------ */
/* مخزن الوحدة — المصدر الوحيد للحقيقة، خارج شجرة React                */
/* ------------------------------------------------------------------ */

let currentEntry: UndoEntry | null = null;
let expiryTimer: ReturnType<typeof setTimeout> | null = null;
let sequence = 0;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // مشترك معطوب لا يُعطّل بقية المشتركين ولا عملية الحذف
    }
  }
}

function clearExpiry(): void {
  if (expiryTimer !== null) {
    clearTimeout(expiryTimer);
    expiryTimer = null;
  }
}

/** إنهاء النافذة بصمت: العنصر يصبح نهائياً بلا استرجاع */
function finalize(): void {
  clearExpiry();
  if (currentEntry === null) return;
  const entry = currentEntry;
  currentEntry = null;
  try { entry.onFinalize?.(); } catch { /* Best effort cleanup only. */ }
  notify();
}

function scheduleExpiry(): void {
  clearExpiry();
  expiryTimer = setTimeout(() => {
    expiryTimer = null;
    finalize();
  }, UNDO_WINDOW_MS);
  // في Node (اختبارات/SSR) لا نُبقي العملية مستيقظة بسبب مؤقّت واجهة.
  // في React Native لا يوجد unref، والفحص النوعي آمن.
  const maybe = expiryTimer as unknown as { unref?: () => void } | null;
  if (maybe && typeof maybe.unref === 'function') maybe.unref();
}

function getSnapshot(): UndoEntry | null {
  return currentEntry;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/* ------------------------------------------------------------------ */
/* الواجهة العامة للوحدة — تُستدعى من أي مكان (ومن store.tsx)          */
/* ------------------------------------------------------------------ */

/**
 * يسجّل حذفاً قابلاً للتراجع عنه ٥ ثوانٍ.
 *
 * العقد مع `store.tsx`: يُستدعى **قبل** تنفيذ الحذف الفعلي، و`restore` يعيد
 * إدراج اللقطة الكاملة السابقة لقاعدة البيانات (`setDb(snapshot)`)، لأن الحذف
 * في المتجر قد يطال جداول مرتبطة (حساب ⇒ حركاته وإيصالاتها، تصنيف ⇒ حركاته…).
 *
 * حذف جديد يُنهي نافذة الحذف السابق نهائياً (بلا استرجاع) — نافذة واحدة فقط.
 */
export function pushUndo(input: UndoPushInput): void {
  try {
    // الحذف السابق يصبح نهائياً: لا زر ولا استرجاع له بعد الآن
    finalize();
    sequence += 1;
    const entry: UndoEntry = {
      id: `undo-${sequence}`,
      label: input.label,
      restore: input.restore,
    };
    if (input.onRestored) entry.onRestored = input.onRestored;
    if (input.onFinalize) entry.onFinalize = input.onFinalize;
    currentEntry = entry;
    scheduleExpiry();
    notify();
  } catch {
    // نظام التراجع راحة إضافية — فشله لا يجوز أن يُفشل الحذف نفسه
  }
}

/** ينفّذ استرجاع الحذف الحالي مرة واحدة ثم يفرّغ النافذة. بلا عنصر: لا شيء */
export function undo(): void {
  const entry = currentEntry;
  if (entry === null) return;
  // التفريغ أولاً: أي نداء متداخل أو مزدوج يجد اللقطة فارغة فلا استرجاع مكرر
  currentEntry = null;
  clearExpiry();
  notify();
  try {
    entry.restore();
  } catch (error) {
    // الاسترجاع فشل: لا نُظهر الشريط من جديد، ولا نُسقط التطبيق
    console.warn('undo restore failed:', error);
  }
  if (entry.onRestored) {
    try {
      entry.onRestored();
    } catch {
      // نداء المتابعة اختياري — فشله لا أثر له
    }
  }
}

/** يتجاهل الحذف الحالي (إغلاق الشريط يدوياً) بلا استرجاع */
export function dismiss(): void {
  finalize();
}

/** للاختبارات فقط: تصفير اللقطة والمؤقّت (المشتركون يبقون) */
export function __resetUndoForTests(): void {
  clearExpiry();
  currentEntry = null;
  sequence = 0;
  notify();
}

/* ------------------------------------------------------------------ */
/* طبقة React — المزوّد والخطّاف                                       */
/* ------------------------------------------------------------------ */

const UndoContext = createContext<UndoApi | null>(null);

/**
 * مزوّد التراجع: يقرأ لقطة مخزن الوحدة باشتراك، فلا يحتاج أي مكوّن إلى تمرير
 * حالة، ويبقى `pushUndo` قابلاً للنداء من شيفرة غير React.
 */
export function UndoProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  // v4.6.0 / M1 — القفل أو الخلفية يغلق فرصة التراجع فوراً فلا تعود بعد الفتح.
  useEffect(() => subscribeAppLocked(() => dismiss()), []);
  const value = useMemo<UndoApi>(() => ({ undo, dismiss, current }), [current]);
  return <UndoContext.Provider value={value}>{children}</UndoContext.Provider>;
}

export function useUndo(): UndoApi {
  const value = useContext(UndoContext);
  if (!value) throw new Error('useUndo must be used inside UndoProvider');
  return value;
}
