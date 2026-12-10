/**
 * سجل الترجمة (i18n Registry) — WS-0
 *
 * يدير حزم الترجمة للأسماءpaces المختلفة، مع دعم التحميل الكسول.
 */

import { TranslationBundle } from '../contracts';

const bundles = new Map<string, TranslationBundle>();

/** يسجل حزمة ترجمة */
export function registerTranslationBundle(bundle: TranslationBundle): void {
  const key = `${bundle.locale}:${bundle.namespace}`;
  if (bundles.has(key)) {
    throw new Error(`translation-bundle-duplicate: ${key}`);
  }
  bundles.set(key, bundle);
}

/** يحصل على حزمة ترجمة */
export function getTranslationBundle(locale: string, namespace: string): TranslationBundle | undefined {
  return bundles.get(`${locale}:${namespace}`);
}

/** يحصل على جميع حزم الترجمة للغة معينة */
export function getBundlesForLocale(locale: string): TranslationBundle[] {
  return Array.from(bundles.values()).filter((b) => b.locale === locale);
}

/** للاختبارات فقط: إعادة الضبط */
export function __resetTranslationBundlesForTests(): void {
  bundles.clear();
}