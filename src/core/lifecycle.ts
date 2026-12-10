/**
 * دورة حياة الأمان (Security Lifecycle) — WS-0
 *
 * يربط `AppState` من React Native بـ `UnlockEpoch` و `sessionKeyVault`
 * لمسح مفاتيح الجلسة فوراً عند انتقال التطبيق للخلفية.
 */

import { AppState, AppStateStatus } from 'react-native';
import { bump } from './epoch';
import { sessionKeyVault } from './seams/sessionKeyVault';

let subscription: { remove: () => void } | null = null;
let isInstalled = false;

/**
 * يثبّت مستمع حالة التطبيق.
 * عند الانتقال من `active` إلى أي حالة أخرى (background/inactive):
 *  - يُمسح `sessionKeyVault` للسبب `background` (متزامن، بلا await)
 *  - يُرفع `UnlockEpoch` بالسبب `background` (متزامن، بلا await)
 *
 * ملاحظة: لا نستخدم `await` هنا عمداً — المسح والرفع يجب أن يكونا فوريين
 * ولا يحجبان سلسلة أحداث `AppState`.
 */
export function installSecurityLifecycle(): void {
  if (isInstalled) return;

  const handleChange = (nextState: AppStateStatus) => {
    if (nextState !== 'active') {
      // مسح فوري لمخزن مفاتيح الجلسة
      sessionKeyVault.clear('background');
      // رفع الإيبوك فوراً
      bump('background');
    }
  };

  subscription = AppState.addEventListener('change', handleChange);
  isInstalled = true;
}

/** يزيل المستمع (للتنظيف أو الاختبارات) */
export function uninstallSecurityLifecycle(): void {
  if (subscription) {
    subscription.remove();
    subscription = null;
  }
  isInstalled = false;
}

/** للاختبارات فقط */
export function __isInstalledForTests(): boolean {
  return isInstalled;
}