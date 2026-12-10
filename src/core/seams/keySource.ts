/**
 * مصدر المفاتيح الافتراضي (Default KeySource) — WS-0
 *
 * يقرأ مفاتيح التشفير من SecureStore باستخدام `spaceCryptoKeyNames(spaceId)`.
 * العقد: `mahfazati.profile.${spaceId}.sqlite.enc.v1` و `.mac.v1` و `.keyid.v1`.
 */

import { KeySource, KeyMaterial } from '../contracts';
import { spaceCryptoKeyNames, loadSpaceCryptoKeys } from '../../db/sqlite-crypto';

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
      const keys = await loadSpaceCryptoKeys(spaceId);
      return {
        keyId: keys.keyId,
        enc: keys.enc,
        mac: keys.mac,
        epoch: 0, // يُحدث عبر UnlockEpoch عند التوصيل الكامل
      };
    },
    getKeyEpoch(): number {
      return 0; // placeholder
    },
  };
}

/** إعادة الضبط للاختبارات */
export function __resetKeySourceForTests(): void {
  injectedKeySource = null;
}