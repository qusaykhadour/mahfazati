import ar from './ar.json';
import en from './en.json';

export type Locale = 'ar' | 'en';

const catalogs: Record<Locale, Record<string, string>> = { ar, en };

let current: Locale = 'ar';

/** تُستدعى من I18nProvider عند تغيّر اللغة — تُبقي الترجمات خارج React متسقة */
export function setTranslateLocale(locale: Locale): void {
  current = locale;
}

export function t(key: string, params?: Record<string, string | number>): string {
  let out = catalogs[current][key] ?? catalogs.en[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) out = out.replaceAll(`{${k}}`, String(v));
  }
  return out;
}
