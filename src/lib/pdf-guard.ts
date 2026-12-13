// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { requestConfirm, requestNotice } from './confirm-queue';

/**
 * حارس الخصوصية قبل أي تصدير PDF.
 *
 * ملف PDF نصّي غير مشفّر: من يملكه يقرأ كل الأرقام. ولهذا، إذا كان وضع إخفاء المبالغ
 * (`hideAmounts`) مفعّلاً في التطبيق، لا نُصدّر أرقاماً حقيقية بصمت — نطلب تأكيداً
 * صريحاً من المستخدم أولاً. وبعد موافقته نُصدّر بـ`reveal: true` حتى تكون النسخة مفيدة.
 *
 * v3.9.1: النافذة صارت `ThemedConfirmDialog` (طابور `requestConfirm`) لا `Alert`
 * النظامية. العقد العام لم يتغيّر، والمسار الاحتياطي داخل الطابور ما زال `Alert`
 * (اختبارات/بيئة بلا جذر) فلا تنكسر أي بيئة.
 */
export function confirmPdfReveal(
  hideAmounts: boolean,
  t: (key: string, params?: Record<string, string | number>) => string,
  onConfirm: () => void
): void {
  if (!hideAmounts) {
    onConfirm();
    return;
  }
  void requestConfirm({
    title: t('pdf.hideTitle'),
    message: t('pdf.hideBody'),
    confirmLabel: t('pdf.hideConfirm'),
    cancelLabel: t('common.cancel'),
    danger: true,
    icon: '🙈',
  })
    .then((ok) => {
      if (ok) onConfirm();
    })
    .catch(() => {
      // فشل عرض النافذة = لا تصدير (السلوك الآمن)
    });
}

/* =====================================================================
 * البوابة الصريحة للتصدير النصّي (PDF/CSV)
 * ===================================================================== */

/** نوع الملف النصّي الذي قد يُصدَّر: كشف PDF أو ملف CSV */
export type PlaintextExportKind = 'pdf' | 'csv';

/** خيارات بوابة التصدير — يوفّرها المستدعي لأنه يملك واجهة التحقق */
export interface ExportGuardOptions {
  kind: PlaintextExportKind;
  hideAmounts: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
  /** يتحقّق من PIN أو البصمة — يوفّره المستدعي (واجهة التحقق) */
  verify: () => Promise<boolean>;
}

/**
 * هل يحتاج هذا التصدير إلى إثبات هوية؟ نعم فقط عندما يكون وضع إخفاء المبالغ مفعّلاً،
 * أي حين يكون المستخدم قد طلب صراحةً ألا تُرى أرقامه على الشاشة.
 */
export function requiresPlaintextProof(hideAmounts: boolean): boolean {
  return hideAmounts === true;
}

/**
 * بوابة التصدير الصريح: تعيد true فقط إذا سُمح بالتصدير، ولا ترمي أبداً.
 *
 * المسار:
 *   (١) وضع الإخفاء غير مفعّل → سماح فوري بلا أي سؤال،
 *   (٢) وإلا نافذة تحذير (ThemedConfirmDialog) بأن الملف نصّي غير مشفّر،
 *   (٣) الإلغاء → رفض، والتأكيد → `await verify()`؛ نجاحها → سماح، وفشلها (أو رميها)
 *       → تنبيه رفض ثم رفض.
 *
 * كل مسار ينتهي بقيمة (سماح/رفض)، وكل الأخطاء مُلتقَطة: الوعد لا يبقى معلّقاً.
 */
export async function guardPlaintextExport(opts: ExportGuardOptions): Promise<boolean> {
  /** ترجمة محصّنة: مفتاح ناقص أو دالة t مكسورة لا تُفشل البوابة */
  const tr = (key: string): string => {
    try {
      const value = typeof opts?.t === 'function' ? opts.t(key) : key;
      return typeof value === 'string' && value.length > 0 ? value : key;
    } catch {
      return key;
    }
  };

  try {
    if (!requiresPlaintextProof(opts?.hideAmounts)) return true;
  } catch {
    // تعذّرت قراءة الإعداد: لا نحجب التصدير بسبب خطأ قراءة (السلوك القديم)
    return true;
  }

  let confirmed = false;
  try {
    confirmed = await requestConfirm({
      title: tr('export.guardTitle'),
      message: tr('export.guardBody'),
      confirmLabel: tr('export.guardConfirm'),
      cancelLabel: tr('common.cancel'),
      danger: true,
      icon: '🔓',
    });
  } catch {
    return false;
  }
  if (!confirmed) return false;

  try {
    const proof = await opts.verify();
    if (proof === true) return true;
  } catch {
    // فشل/رمي التحقق = رفض صريح (لا سماح بالشك)
  }

  // تنبيه الرفض: «لم يُسمح بالتصدير» بعنوان البوابة نفسه
  try {
    await requestNotice(tr('export.guardDenied'), {
      title: tr('export.guardTitle'),
      icon: '⛔',
      closeLabel: tr('confirm.ok'),
    });
  } catch {
    // فشل عرض التنبيه لا يمنع الرفض
  }
  return false;
}
