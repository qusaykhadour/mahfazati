// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * 🪟 طابور النوافذ المنبثقة الموحّدة (v3.9.1) — منطق نقي بلا واجهة.
 *
 * فصل مقصود عن المكوّن: `src/lib/pdf-guard.ts` يحتاج طلب تأكيد من طبقة المنطق،
 * ولو استورد مكوّناً لجرّ معه شجرة React Native كاملة (وكان سيُسقط اختبارات
 * `rate-guard` التي تُمثّل `react-native` كائناً مصغّراً). هذا الملف يعتمد على
 * `Alert` فقط كمسار احتياطي، ولا يعتمد على React إطلاقاً.
 *
 * العقد:
 *  - `requestButtons` تُضيف طلباً وتُعيد وعداً لا يُحلّ إلا بضغط زر.
 *  - إن لم يكن مضيف `ThemedConfirmDialogHost` مركَّباً (اختبارات/بيئة بلا جذر)
 *    يُعرض الطلب بـ`Alert.alert` بنفس عقد اللوحة والأزرار — فلا تعليق.
 *  - فشل عرض النافذة النظامية = `null` فوراً (لا حبس للمستخدم).
 */

import { Alert } from 'react-native';

export interface ConfirmButton {
  /** معرّف يعود كنتيجة للطلب */
  id: string;
  label: string;
  /** `danger` أحمر، `cancel` محايد، `default` زر رئيسي */
  tone?: 'default' | 'danger' | 'cancel';
}

export interface ConfirmRequest {
  /** رقم داخل الطابور */
  id: number;
  title?: string;
  message: string;
  /** أيقونة سياقية (افتراضي ⚠️) */
  icon?: string;
  buttons: ConfirmButton[];
  /** true = الحالة تحذيرية (إطار أحمر) */
  danger?: boolean;
  /** معرّف الزر الذي يُعاد عند الإغلاق الخارجي — null/undefined = لا إغلاق خارجي */
  dismissId?: string | null;
  resolve: (id: string | null) => void;
}

export interface ConfirmOptions {
  title?: string;
  message: string;
  icon?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

let nextId = 1;
const queue: ConfirmRequest[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of Array.from(listeners)) {
    try {
      listener();
    } catch {
      // مستمع تالف لا يُسقط الطابور
    }
  }
}

/** يشترك المضيف في تغيّر الطابور — يعيد دالة إلغاء اشتراك */
export function subscribeConfirmQueue(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** هل هناك مضيف مركَّب؟ (يُحسب من عدد المستمعين) */
export function hasConfirmHost(): boolean {
  return listeners.size > 0;
}

/** الطلب الحالي (أول الطابور) أو null */
export function currentConfirmRequest(): ConfirmRequest | null {
  return queue.length > 0 ? queue[0] : null;
}

/** عدد الطلبات المنتظرة — لتشخيص الاختبارات */
export function pendingConfirmCount(): number {
  return queue.length;
}

/** يُنهي الطلب الحالي بالمعرّف المختار ثم يُشعر المضيف */
export function resolveConfirmRequest(id: string | null): void {
  const request = queue.shift();
  if (request) {
    try {
      request.resolve(id);
    } catch {
      // مستدعٍ تالف لا يعلّق الطابور
    }
  }
  emit();
}

/** A newly displayed lock invalidates decisions requested by the previous screen. */
export function cancelPendingConfirmRequests(): void {
  const pending = queue.splice(0);
  for (const request of pending) {
    try {
      request.resolve(null);
    } catch {
      // One failed consumer must not retain another screen's pending request.
    }
  }
  if (pending.length > 0) emit();
}

/** للاختبارات فقط: تفريغ الطابور والمستمعين بلا أي نافذة */
export function __resetConfirmQueueForTests(): void {
  while (queue.length > 0) {
    const request = queue.shift();
    try {
      request?.resolve(null);
    } catch {
      // تجاهل
    }
  }
  listeners.clear();
  nextId = 1;
}

/**
 * المسار الاحتياطي: `Alert` النظامي بنفس الأزرار (اختبارات/بيئة بلا جذر).
 * يُحلّ الطلب مباشرةً (لا عبر الطابور) لأن هذا الطلب **لم يُدرَج** في الطابور.
 */
function alertPresent(request: ConfirmRequest): void {
  const buttons = request.buttons.map((button) => ({
    text: button.label,
    style:
      button.tone === 'cancel'
        ? ('cancel' as const)
        : button.tone === 'danger'
          ? ('destructive' as const)
          : ('default' as const),
    onPress: () => request.resolve(button.id),
  }));
  Alert.alert(request.title ?? '', request.message, buttons);
}

/**
 * الطلب الأساسي: وعد لا يُحلّ إلا بضغط زر. لا يرمي أبداً.
 *
 *  - إن كان المضيف مركَّباً: الطلب يُدرَج في الطابور ويُعرض بهوية التطبيق.
 *  - وإلا: يُعرض عبر `Alert` (احتياطي) ولا يُدرَج إطلاقاً — فلا تبقى طلبات
 *    معلّقة تسدّ الطابور.
 *  - `fireAndForget`: للتنبيهات الإخبارية فقط — يُنهى الوعد بعد العرض مباشرةً
 *    (سلوك `Alert.alert` القديم: لا انتظار لضغط زر).
 */
export function requestButtons(
  options: Omit<ConfirmRequest, 'id' | 'resolve'>,
  behaviour?: { fireAndForget?: boolean }
): Promise<string | null> {
  return new Promise<string | null>((resolve) => {
    const request: ConfirmRequest = { ...options, id: nextId, resolve };
    nextId += 1;

    if (!hasConfirmHost()) {
      try {
        alertPresent(request);
        if (behaviour?.fireAndForget === true) request.resolve(null);
      } catch {
        // نافذة النظام متعذّرة: يُنهى الطلب بلا تعليق
        request.resolve(null);
      }
      return;
    }

    queue.push(request);
    emit();
  });
}

/** تأكيد ثنائي: true = أكّد، false = ألغى أو أغلق */
export async function requestConfirm(options: ConfirmOptions): Promise<boolean> {
  const id = await requestButtons({
    title: options.title,
    message: options.message,
    icon: options.icon ?? (options.danger ? '⚠️' : 'ℹ️'),
    danger: options.danger === true,
    dismissId: 'cancel',
    buttons: [
      { id: 'cancel', label: options.cancelLabel ?? '✕', tone: 'cancel' },
      {
        id: 'confirm',
        label: options.confirmLabel ?? '✓',
        tone: options.danger ? 'danger' : 'default',
      },
    ],
  });
  return id === 'confirm';
}

/** إخبار بلا قرار: زر إغلاق واحد */
export async function requestNotice(
  message: string,
  options?: { title?: string; icon?: string; closeLabel?: string }
): Promise<void> {
  await requestButtons(
    {
      title: options?.title,
      message,
      icon: options?.icon ?? 'ℹ️',
      dismissId: 'close',
      buttons: [{ id: 'close', label: options?.closeLabel ?? '✓', tone: 'default' }],
    },
    // تنبيه إخباري: لا داعي لتعليق الوعد بانتظار ضغطة عند غياب المضيف
    { fireAndForget: true }
  );
}
