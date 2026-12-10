/**
 * متحكم إلغاء القفل الافتراضي (Default Unlock Controller) — WS-0
 *
 * يفوض للتحقق من PIN عبر `pin-crypto.ts` الحالي.
 * يُستخدم كدرزة (seam) لاستبدال المنطق في الاختبارات أو ميزات مستقبلية.
 */

import { UnlockResult, UnlockFailure } from '../contracts';
import { verifyPin } from '../../lib/pin-crypto';

let injectedController: ((pin: string) => Promise<UnlockResult>) | null = null;

/** يحقن متحكم بديل للاختبارات */
export function setUnlockControllerForTests(
  controller: ((pin: string) => Promise<UnlockResult>) | null
): void {
  injectedController = controller;
}

/** يحصل على متحكم إلغاء القفل الحالي */
export function getUnlockController() {
  if (injectedController) return injectedController;

  return async (pin: string): Promise<UnlockResult> => {
    try {
      const ok = await verifyPin(pin);
      if (ok) {
        return { ok: true, epoch: 0 }; // الإيبوك يُحدث من الخارج
      }
      return { ok: false, reason: 'wrong-pin' };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('locked-out') || msg.includes('lockout')) {
        return { ok: false, reason: 'locked-out', retryAfterMs: 30000 };
      }
      if (msg.includes('keys-unavailable') || msg.includes('secure-store')) {
        return { ok: false, reason: 'keys-unavailable' };
      }
      return { ok: false, reason: 'wrong-pin' };
    }
  };
}

/** إعادة الضبط للاختبارات */
export function __resetUnlockControllerForTests(): void {
  injectedController = null;
}