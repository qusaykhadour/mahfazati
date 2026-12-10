/**
 * Epoc إلغاء القفل (UnlockEpoch) — WS-0
 *
 * عداد تسلسلي (monotonically increasing) يُطرد عند كل قفل/خلفية/تغيير PIN.
 * يستخدمه `sessionKeyVault` و `staleGuard` لإبطال أي مادة تشفير قديمة.
 */

type Listener = (epoch: number) => void;

let currentEpoch = 0;
const listeners = new Set<Listener>();

/** يحصل على الإيبوك الحالي */
export function current(): number {
  return currentEpoch;
}

/** يرفع الإيبوك ويرسل الإشعار للمستمعين */
export function bump(reason: string): number {
  currentEpoch += 1;
  const epoch = currentEpoch;
  // يلتقط قائمة المستمعين وقت الإرسال حتى لا تفقد الإشعارات
  // إذا ألغى مشترِك اشتراكه قبل تنفيذ الـ microtask
  const snapshot = [...listeners];
  // إرسال غير متزامن لتجنب حجب سلسلة الاستدعاء
  queueMicrotask(() => {
    for (const fn of snapshot) {
      try {
        fn(epoch);
      } catch {
        // تجاهل أخطاء المستمعين
      }
    }
  });
  return epoch;
}

/** يشترك في تغييرات الإيبوك */
export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** للاختبارات فقط: إعادة ضبط الإيبوك */
export function __resetForTests(): void {
  currentEpoch = 0;
  listeners.clear();
}

/**
 * حارس تالف (Stale Guard) — يُستخدم داخل الدوال الطويلة العمر
 * للتحقق من أن الإيبوك لم يتغير منذ بداية العملية.
 *
 * @returns دالة تتحقق من صلاحية الإيبوك؛ ترمي إذا تغير.
 */
export function staleGuard(startEpoch: number): () => void {
  return () => {
    if (currentEpoch !== startEpoch) {
      throw new Error(`epoch-stale:expected-${startEpoch}-got-${currentEpoch}`);
    }
  };
}