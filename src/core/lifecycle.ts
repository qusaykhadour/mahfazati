import { subscribeAppLocked } from '../lib/lock-signal';
import { getActiveSpaceId, invalidateSpaceCache } from '../cache/sessionRecordCache';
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
let offLock: (() => void) | null = null;

/**
 * يثبّت مستمع حالة التطبيق.
 * عند الانتقال من `active` إلى أي حالة أخرى (background/inactive):
 *  - يُمسح `sessionKeyVault` مسحًا شاملًا (`clearAll`) للسبب `background`
 *    (متزامن، بلا await) — كل المساحات وكل الأغراض، لا مساحة باسم الحالة
 *  - يُرفع `UnlockEpoch` بالسبب `background` (متزامن، بلا await)
 *
 * ملاحظة: لا نستخدم `await` هنا عمداً — المسح والرفع يجب أن يكونا فوريين
 * ولا يحجبان سلسلة أحداث `AppState`.
 */
export function installSecurityLifecycle(): void {
  if (isInstalled) return;

  const handleChange = (nextState: AppStateStatus) => {
    if (nextState !== 'active') {
      // مسح فوري شامل لمخزن مفاتيح الجلسة (كل المساحات والأغراض)
      // إصلاح أمني WS-G: كان `clear('background')` يمسح مساحة اسمها
      // 'background' بدل المسح الفعلي — الصيغة الصحيحة clearAll(reason)
      sessionKeyVault.clearAll('background');
      // رفع الإيبوك فوراً
      const active = getActiveSpaceId();
      if (active) invalidateSpaceCache(active);
      bump('background');
    }
  };

  offLock = subscribeAppLocked(() => {
    sessionKeyVault.clearAll('lock');
    const active = getActiveSpaceId();
    if (active) invalidateSpaceCache(active);
    bump('lock');
  });
  subscription = AppState.addEventListener('change', handleChange);
  isInstalled = true;
}

/** يزيل المستمع (للتنظيف أو الاختبارات) */
export function uninstallSecurityLifecycle(): void {
  offLock?.();
  offLock = null;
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