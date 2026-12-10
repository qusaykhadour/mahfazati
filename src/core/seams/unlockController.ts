/**
 * متحكم إلغاء القفل الافتراضي (Default Unlock Controller) — WS-0/WS-A
 *
 * يفوض للتحقق من PIN عبر `pin-crypto.ts` الحالي (المجمّد)، مع خطوة جديدة:
 * تطبيع الرمز عبر `normalizePin` **قبل** التحقق — حتى يقبل الرمز الذي يُكتب
 * بأرقام عربية-هندية (٠١٢٣٤٥٦٧٨٩) أو فارسية (۰۱۲۳۴۵۶۷۸۹).
 * خرائط الأخطاء تبقى كما هي (`wrong-pin`, `locked-out`, `keys-unavailable`...).
 */

import { UnlockResult } from '../contracts';
import { verifyPin } from '../../lib/pin-crypto';
import { normalizePin } from '../../security/pin/normalizePin';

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
      // تطبيع الأرقام العربية-الهندية/الفارسية + NFC قبل التحقق
      const normalized = normalizePin(pin);
      const ok = await verifyPin(normalized);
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