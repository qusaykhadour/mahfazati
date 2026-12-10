/**
 * مخزن مفاتيح الجلسة (Session Key Vault) — WS-0
 *
 * مخزن ذاكري نقي لمواد التشفير المؤقتة، مربوط بـ `UnlockEpoch`:
 * - يُمسح تلقائياً عند تغير الإيبوك (قفل/خلفية/تغيير PIN)
 * - لا يُكتب للقرص أبداً
 * - يدعم أغراض متعددة: encrypt/decrypt/sign/verify
 */

import { current, subscribe, staleGuard } from '../epoch';
import { KeyMaterial, SessionKeyPurpose, ClearReason } from '../contracts';

interface VaultEntry {
  material: KeyMaterial;
  purpose: SessionKeyPurpose;
  createdAt: number;
  epoch: number;
}

const vault = new Map<string, VaultEntry>();
let epochSubscription: (() => void) | null = null;

/** ينشئ مفتاح مخزن مركب */
function makeKey(spaceId: string, purpose: SessionKeyPurpose): string {
  return `${spaceId}:${purpose}`;
}

/** يثبّت الاشتراك في تغييرات الإيبوك */
function ensureEpochSubscription(): void {
  if (epochSubscription) return;
  epochSubscription = subscribe((newEpoch) => {
    // مسح جميع الإدخالات ذات الإيبوك القديم
    for (const [key, entry] of vault.entries()) {
      if (entry.epoch < newEpoch) {
        vault.delete(key);
      }
    }
  });
}

/** يحصل على مادة تشفير من المخزن */
export function get(spaceId: string, purpose: SessionKeyPurpose): KeyMaterial | null {
  ensureEpochSubscription();
  const key = makeKey(spaceId, purpose);
  const entry = vault.get(key);
  if (!entry) return null;
  const guard = staleGuard(entry.epoch);
  try {
    guard();
    return entry.material;
  } catch {
    vault.delete(key);
    return null;
  }
}

/** يضع مادة تشفير في المخزن */
export function set(
  spaceId: string,
  purpose: SessionKeyPurpose,
  material: KeyMaterial
): void {
  ensureEpochSubscription();
  const key = makeKey(spaceId, purpose);
  vault.set(key, {
    material,
    purpose,
    createdAt: Date.now(),
    // يُعتمد إيبوك المادة نفسها: مادة بإيبوك مختلف عن الحالي (مستقبلي/قديم)
    // تصبح غير قابلة للوصول عبر staleGuard في get() — حماية دفاعية
    epoch: material.epoch,
  });
}

/** يمسح مادة تشفير لغرض محدد */
export function clear(spaceId: string, purpose?: SessionKeyPurpose): void {
  if (purpose) {
    vault.delete(makeKey(spaceId, purpose));
  } else {
    // مسح جميع الأغراض للمساحة
    for (const key of vault.keys()) {
      if (key.startsWith(`${spaceId}:`)) {
        vault.delete(key);
      }
    }
  }
}

/** يمسح كل المخزن (للقفل الكامل/تسجيل الخروج) */
export function clearAll(reason: ClearReason = 'lock'): void {
  vault.clear();
  // الإيبوك يُرفع من الخارج عبر UnlockEpoch.bump(reason)
}

/** للاختبارات فقط: فحص محتوى المخزن */
export function __getVaultSizeForTests(): number {
  return vault.size;
}

/** للاختبارات فقط: إعادة ضبط المخزن */
export function __resetVaultForTests(): void {
  vault.clear();
  if (epochSubscription) {
    epochSubscription();
    epochSubscription = null;
  }
}

/** واجهة المخزن المصدرة */
export const sessionKeyVault = {
  get,
  set,
  clear,
  clearAll,
  __getVaultSizeForTests,
  __resetVaultForTests,
};