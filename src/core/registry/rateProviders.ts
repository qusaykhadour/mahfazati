/**
 * سجل مزوّدي أسعار الصرف (Rate Providers Registry) — WS-0
 *
 * يدير مصادر متعددة لأسعار الصرف بأولويات، مع دعم التبديل والترتيب.
 */

import { LegacyRateProvider, RateQuote } from '../contracts';

const providers = new Map<string, LegacyRateProvider>();

/** يسجل مزوّد أسعار صرف */
export function registerRateProvider(provider: LegacyRateProvider): void {
  if (providers.has(provider.id)) {
    throw new Error(`rate-provider-duplicate: ${provider.id}`);
  }
  providers.set(provider.id, provider);
}

/** يحصل على مزوّد بالمعرف */
export function getRateProvider(id: string): LegacyRateProvider | undefined {
  return providers.get(id);
}

/** يحصل على جميع المزوّدين مرتبة حسب الأولوية (الأعلى أولاً) */
export function getAllRateProviders(): LegacyRateProvider[] {
  return Array.from(providers.values()).sort((a, b) => b.priority - a.priority);
}

/** يحصل على أفضل عرض سعر لعملة معينة */
export async function getBestQuote(currency: string): Promise<RateQuote | null> {
  const providersList = getAllRateProviders();
  for (const provider of providersList) {
    try {
      const quotes = await provider.getQuotes([currency]);
      const quote = quotes.find((q: RateQuote) => q.currency === currency);
      if (quote) return quote;
    } catch {
      // تجاهل أخطاء المزوّد الفردي، نحاول التالي
    }
  }
  return null;
}

/** يحصل على عروض أسعار لعدة عملات من أفضل مزوّد متاح لكل عملة */
export async function getQuotesForCurrencies(currencies: string[]): Promise<RateQuote[]> {
  const results: RateQuote[] = [];
  for (const currency of currencies) {
    const quote = await getBestQuote(currency);
    if (quote) results.push(quote);
  }
  return results;
}

/** للاختبارات فقط: إعادة الضبط */
export function __resetRateProvidersForTests(): void {
  providers.clear();
}