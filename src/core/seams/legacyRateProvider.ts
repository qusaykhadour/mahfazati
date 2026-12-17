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
    async getQuotes(currencies: string[]): Promise<RateQuote[]> {
      const { fetchRates } = require('../../lib/rates') as typeof import('../../lib/rates');
      const result = await fetchRates();
      const quotes: RateQuote[] = [];
      for (const currency of result.found) {
        const quote = result.quotes[currency];
        if (!quote || !currencies.includes(currency)) continue;
        quotes.push({ currency, market:'parallel', buy:quote.buy, sell:quote.sell,
          source:'sp-today', manual:false, at:Date.now() as RateQuote['at'] });
      }
      return quotes;
    },
  };
}

/** إعادة الضبط للاختبارات */
export function __resetLegacyRateProviderForTests(): void {
  injectedProvider = null;
}