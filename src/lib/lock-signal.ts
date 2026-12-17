/**
 * 📡 قناة إشعار «قفل التطبيق» — وحدة نقية صغيرة (بلا React وبلا تخزين).
 *
 * السبب: بعض الواجهات تحمل **بيانات حساسة في حالة الواجهة** لا في المخزون —
 * أهمّها نص البحث في شاشة «الحركات». لو قفل التطبيق وترك المستخدم الجهاز، يعود
 * نص البحث عند أول فتح ويُظهر لأي ناظر ما كان يبحث عنه المستخدم (اسم حساب،
 * ملاحظة، مبلغ...). لذلك تُبلَّغ الشاشات لحظة القفل فتُفرّغ ما تحمله.
 *
 * `LockGate` هو المنتج الوحيد (`locked` صار `true`)، والمستهلكون يشتركون عبر
 * `subscribeAppLocked`. لا يمسّ هذا الملف منطق القفل ولا حارساته إطلاقاً — مجرّد
 * إشعار للقراءة، وأي مستمع يرمي لا يكسر مسار القفل.
 */

type Listener = () => void;

const listeners = new Set<Listener>();

/** اشتراك: يعيد دالة إلغاء الاشتراك (نظّم الإلغاء في `useEffect`) */
export function subscribeAppLocked(listener: Listener): () => void {
  if (typeof listener !== 'function') return () => undefined;
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * إشعار كل المستمعين بأن التطبيق قُفل الآن. نسخة من القائمة قبل المرور حتى
 * يستطيع المستمع إلغاء اشتراكه داخل نفسه بلا تعديل المجموعة أثناء التكرار.
 */
export function notifyAppLocked(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      // لا يكسر إشعار القفل مسار القفل نفسه — الشاشات تُغلّف عملها بنفسها
    }
  }
}

/** عدد المستمعين — للاختبارات فقط (لا يقرأه أي كود إنتاجي) */
export function appLockedListenerCount(): number {
  return listeners.size;
}

/** تفريغ كل الاشتراكات — للاختبارات فقط */
export function resetAppLockedListeners(): void {
  listeners.clear();
}

const pinListeners = new Set<Listener>();
export function subscribePinChanged(listener: Listener) {
  pinListeners.add(listener);
  return () => { pinListeners.delete(listener); };
}
export function notifyPinChanged() {
  for (const listener of pinListeners) listener();
}
