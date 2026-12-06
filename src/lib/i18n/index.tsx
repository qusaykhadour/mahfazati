import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { I18nManager } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setMoneyLocale } from '../money';
import { setTranslateLocale } from './translate';
import ar from './ar.json';
import en from './en.json';

export type Locale = 'ar' | 'en';

const STORAGE_KEY = 'mahfazati.locale.v1';

const catalogs: Record<Locale, Record<string, string>> = {
  ar: ar as Record<string, string>,
  en: en as Record<string, string>,
};

export function dirOf(locale: Locale): 'rtl' | 'ltr' {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

interface I18nValue {
  locale: Locale;
  dir: 'rtl' | 'ltr';
  isRTL: boolean;
  setLocale: (locale: Locale) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
  categoryName: (cat: { id: string; name: string }) => string;
  currencyLabel: (code: string) => string;
  accountName: (acc: { id: string; name: string }) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('ar');
  // المصدر الوحيد للحقيقة: لغة التطبيق المختارة — فورية بلا انتظار I18nManager
  const isRTL = locale === 'ar';

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (saved === 'ar' || saved === 'en') setLocaleState(saved);
        else setLocaleState('ar'); // العربية افتراضياً عند أول تشغيل
      })
      .catch(() => setLocaleState('ar'));
  }, []);

  /**
   * مزامنة لغة العملات واتجاه المكوّنات الأصلية مع لغة الواجهة.
   *
   * أُزيلت هنا إعادة تحميل التطبيق (reload) التي كانت تُستعمل لدفع `forceRTL` إلى
   * الطبقة الأصلية: صار التخطيط يعتمد على `isRTL` مباشرة عبر `useDir` (مع تعويض
   * انعكاس Yoga في `src/lib/direction.ts`)، فلم تبقَ حاجة لإعادة تشغيل الجلسة —
   * وهي كانت السبب في ظهور التطبيق بالاتجاه المعاكس وبقاء مؤقّتات معلّقة في الاختبارات.
   */
  useEffect(() => {
    setMoneyLocale(locale);
    setTranslateLocale(locale);
    // allowRTL يبقي دعم RTL مفعّلاً، وforceRTL يضبط اتجاه المكوّنات الأصلية
    // (النوافذ المنبثقة والتحديد والنصوص الأصلية). تخطيط شاشاتنا لا يعتمد عليه.
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(isRTL);
  }, [locale, isRTL]);

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  };

  const value = useMemo<I18nValue>(() => {
    const t = (key: string, vars?: Record<string, string | number>): string => {
      const template = catalogs[locale][key] ?? catalogs.ar[key] ?? key;
      if (!vars) return template;
      return template.replace(/\{(\w+)\}/g, (_, name) =>
        vars[name] !== undefined ? String(vars[name]) : `{${name}}`
      );
    };
    const categoryName = (cat: { id: string; name: string }) =>
      catalogs[locale][`category.${cat.id}`] ?? cat.name;
    const currencyLabel = (code: string) =>
      catalogs[locale][`currency.${code}`] ?? code;
    const accountName = (acc: { id: string; name: string }) =>
      catalogs[locale][`account.${acc.id}`] ?? acc.name;
    return { locale, dir: dirOf(locale), isRTL, setLocale, t, categoryName, currencyLabel, accountName };
  }, [locale, isRTL]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside I18nProvider');
  return value;
}
