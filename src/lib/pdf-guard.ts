import { Alert } from 'react-native';

/**
 * حارس الخصوصية قبل أي تصدير PDF.
 *
 * ملف PDF نصّي غير مشفّر: من يملكه يقرأ كل الأرقام. ولهذا، إذا كان وضع إخفاء المبالغ
 * (`hideAmounts`) مفعّلاً في التطبيق، لا نُصدّر أرقاماً حقيقية بصمت — نطلب تأكيداً
 * صريحاً من المستخدم أولاً. وبعد موافقته نُصدّر بـ`reveal: true` حتى تكون النسخة مفيدة.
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
  Alert.alert(t('pdf.hideTitle'), t('pdf.hideBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('pdf.hideConfirm'), onPress: onConfirm },
  ]);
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

/** زر داخل نافذة التنبيه — نوع محلي ضيق كي لا نعتمد على تفاصيل أنواع react-native */
interface GuardButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

/**
 * مهلة أمان لبوابة التصدير: إن لم يصل رد من نافذة التنبيه (منصّة بلا Alert حقيقي، أو
 * نافذة لم تُغلق) ينتهي الوعد بالرفض بدل أن يتعلّق للأبد. دقيقتان كافية لتفاعل بشري.
 */
const GUARD_TIMEOUT_MS = 120_000;

/** يعرض تنبيه النظام بلا أن يرمي؛ يعيد false إذا تعذّر العرض أصلاً */
function showAlert(title: string, message: string, buttons?: GuardButton[]): boolean {
  try {
    if (typeof Alert?.alert !== 'function') return false;
    Alert.alert(title, message, buttons);
    return true;
  } catch {
    return false;
  }
}

/**
 * بوابة التصدير الصريح: تعيد true فقط إذا سُمح بالتصدير، ولا ترمي أبداً.
 *
 * المسار:
 *   (١) وضع الإخفاء غير مفعّل → سماح فوري بلا أي سؤال،
 *   (٢) وإلا نافذة تحذير بأن الملف نصّي غير مشفّر (title/body) بزري الإلغاء والتأكيد،
 *   (٣) الإلغاء → رفض، والتأكيد → `await verify()`؛ نجاحها → سماح، وفشلها (أو رميها)
 *       → تنبيه رفض ثم رفض.
 *
 * كل مسار ينتهي بقيمة (سماح/رفض)، وكل الأخطاء مُلتقَطة: الوعد لا يبقى معلّقاً.
 */
export function guardPlaintextExport(opts: ExportGuardOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    /** حارس ذرّي: أول نتيجة فقط تُعتمد، وما بعدها يُهمَل */
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const settle = (allowed: boolean): void => {
      if (settled) return;
      settled = true;
      if (timer !== null) {
        try {
          clearTimeout(timer);
        } catch {
          // لا مؤقتات في هذه البيئة — لا شيء نُنظّفه
        }
        timer = null;
      }
      resolve(allowed === true);
    };

    /** ترجمة محصّنة: مفتاح ناقص أو دالة t مكسورة لا تُفشل البوابة */
    const tr = (key: string): string => {
      try {
        const value = typeof opts?.t === 'function' ? opts.t(key) : key;
        return typeof value === 'string' && value.length > 0 ? value : key;
      } catch {
        return key;
      }
    };

    /** يظهر عند فشل التحقق: «لم يُسمح بالتصدير» بعنوان البوابة نفسه */
    const deny = (): void => {
      try {
        showAlert(tr('export.guardTitle'), tr('export.guardDenied'));
      } catch {
        // فشل عرض التنبيه لا يمنع الرفض
      }
      settle(false);
    };

    /** زر التأكيد: التحقق غير متزامن، والوعد ينتهي بعد نتيجته لا قبلها */
    const onConfirm = (): void => {
      try {
        const proof = Promise.resolve(opts.verify());
        proof.then(
          (ok) => {
            if (ok === true) settle(true);
            else deny();
          },
          () => deny()
        );
      } catch {
        // دالة التحقق رمت بشكل متزامن — رفض صريح
        deny();
      }
    };

    try {
      if (!requiresPlaintextProof(opts?.hideAmounts)) {
        settle(true);
        return;
      }
    } catch {
      // تعذّرت قراءة الإعداد: لا نحجب التصدير بسبب خطأ قراءة (السلوك القديم)
      settle(true);
      return;
    }

    const shown = showAlert(tr('export.guardTitle'), tr('export.guardBody'), [
      { text: tr('common.cancel'), style: 'cancel', onPress: () => settle(false) },
      { text: tr('export.guardConfirm'), style: 'default', onPress: onConfirm },
    ]);

    if (!shown) {
      settle(false);
      return;
    }

    // مؤقت الأمان بعد عرض النافذة بنجاح فقط
    try {
      timer = setTimeout(() => settle(false), GUARD_TIMEOUT_MS);
    } catch {
      timer = null;
    }
  });
}
