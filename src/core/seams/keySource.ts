import { committedEnvelope } from '../../security/migration/envelopeMigration';
/** لا يمحو التفعيل المفاتيح القديمة. بعد الالتزام لا يُقبل إلا مفتاح الجلسة المطابق. */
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
        const committed = await committedEnvelope(spaceId);
        const cached = getCachedUnlockedKeys(spaceId);
        if (committed && (!cached || cached.keyId !== committed.envelope?.kid)) {
          throw Error('envelope-locked');
        }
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