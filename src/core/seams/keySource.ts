/**
 * مصدر المفاتيح الافتراضي (Default KeySource) — WS-0/WS-A
 *
 * السلوك الافتراضي (العلم `keyEnvelopeV1` مطفأ) **لم يتغير**: يقرأ مفاتيح
 * التشفير من SecureStore باستخدام `spaceCryptoKeyNames(spaceId)`.
 * العقد: `mahfazati.profile.${spaceId}.sqlite.enc.v1` و `.mac.v1` و `.keyid.v1`.
 *
 * عند تفعيل العلم (في الاختبارات عبر `__setFlagsForTests` فقط حالياً):
 * إذا فُتحت جلسة مغلّف لهذه المساحة (`unlockEnvelopeSession` تخزّن المادة في
 * كاش ذاكري) تُقدَّم المادة من المغلّف بعد فكّها بـ K_pin/K_dev، وإلا يسقط
 * السلوك إلى المسار القديم كما هو (المفاتيح القديمة تبقى تعمل قبل S3).
 * لا يوجد أي اعتماد على المصادقة الحيوية — أجهزة بلا بصمة (Redmi Pad 2)
 * مدعومة بالكامل.
 */

import { KeySource, KeyMaterial } from '../contracts';
import { loadSpaceCryptoKeys } from '../../db/sqlite-crypto';
import { flags } from '../flags';
import { current } from '../epoch';
import { getCachedUnlockedKeys, clearUnlockedKeyCache } from '../../security/envelope/keyEnvelope';

let injectedKeySource: KeySource | null = null;

/** يحقن بديلاً للاختبارات */
export function setKeySourceForTests(source: KeySource | null): void {
  injectedKeySource = source;
}

/** يحصل على مصدر المفاتيح الحالي */
export function getKeySource(): KeySource {
  if (injectedKeySource) return injectedKeySource;

  return {
    async getActiveKeyMaterial(spaceId: string): Promise<KeyMaterial> {
      // مسار المغلّف: فقط مع العلم مفعلاً وجلسة مفتوحة فعلاً لهذه المساحة
      if (flags.keyEnvelopeV1) {
        const cached = getCachedUnlockedKeys(spaceId);
        if (cached) {
          return {
            keyId: cached.keyId,
            enc: cached.enc,
            mac: cached.mac,
            epoch: current(), // مربوط بإيبوك الجلسة الحالية
          };
        }
        // لا جلسة بعد (قبل S3 أو قبل unlockEnvelopeSession): السلوك القديم
      }
      const keys = await loadSpaceCryptoKeys(spaceId);
      return {
        keyId: keys.keyId,
        enc: keys.enc,
        mac: keys.mac,
        epoch: 0, // يُحدث عبر UnlockEpoch عند التوصيل الكامل
      };
    },
    getKeyEpoch(): number {
      return flags.keyEnvelopeV1 ? current() : 0;
    },
  };
}

/** إعادة الضبط للاختبارات */
export function __resetKeySourceForTests(): void {
  injectedKeySource = null;
  clearUnlockedKeyCache();
}