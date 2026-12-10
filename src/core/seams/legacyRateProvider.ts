/**
 * مزوّد أسعار الصرف القديم (Legacy Rate Provider) — WS-0
 *
 * يغلّف مزوّد الأسعار الحالي من `lib/rates.ts` كدرزة قابلة للاستبدال.
 * الأولوية 0 (الأقل) — المصادر الجديدة تتجاوزها.
 */

import { LegacyRateProvider, RateQuote } from '../contracts';

let injectedProvider: LegacyRateProvider | null = null;

/** يحقن مزوّد بديل للاختبارات */
export function setLegacyRateProviderForTests(
  provider: LegacyRateProvider | null
): void {
  injectedProvider = provider;
}

/** يحصل على مزوّد الأسعار القديم الحالي */
export function getLegacyRateProvider(): LegacyRateProvider {
  if (injectedProvider) return injectedProvider;

  return {
    id: 'legacy',
    priority: 0,
    async getQuotes(_currencies: string[]): Promise<RateQuote[]> {
      // TODO: WS-C - ربط مزوّد الأسعار الفعلي من lib/rates.ts
      return [];
    },
  };
}

/** إعادة الضبط للاختبارات */
export function __resetLegacyRateProviderForTests(): void {
  injectedProvider = null;
}