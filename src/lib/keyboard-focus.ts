// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * ⌨️ ناقل حدث «حقل صار مركَّزاً» (v3.9.2) — وحدة صغيرة بلا React.
 *
 * لماذا: `AppKeyboardContainer` كان يستمع إلى `keyboardDidShow` وحده، فإذا كانت
 * اللوحة مفتوحة أصلاً وانتقل المستخدم إلى حقل آخر (أو استُدعي `focus()` برمجياً)
 * لم يصل أي حدث، فلا يُمرَّر الحقل الجديد — فيبقى زر «متابعة»/«حفظ» تحت اللوحة.
 *
 * الحل: `Field` في `components/ui.tsx` يُعلن التركيز هنا، والحاوية تشترك في هذا
 * الناقل وتُمرّر المقدار الناقص بنفس منطق `revealScrollOffset`. لا حالة عامة ولا
 * تخزين: مشتركون فقط، والوحدة آمنة في أي بيئة (لا استيراد أصلي).
 */

type FocusListener = () => void;

const listeners = new Set<FocusListener>();

/** يُستدعى من الحقل عند التركيز — بلا رمي وبلا أي أثر في بيئة الاختبار */
export function notifyFieldFocus(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      // مشترك واحد رمى: بقية المشتركين يكملون، والواجهة لا تنكسر
    }
  }
}

/** اشتراك: يعيد دالة إلغاء اشتراك آمنة للتكرار */
export function onFieldFocus(listener: FocusListener): () => void {
  if (typeof listener !== 'function') return () => undefined;
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** للاختبارات: عدد المشتركين الحالي */
export function fieldFocusListenerCount(): number {
  return listeners.size;
}

/** للاختبارات: تفريغ الناقل بين الحالات */
export function __resetFieldFocusForTests(): void {
  listeners.clear();
}
