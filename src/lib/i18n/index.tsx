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

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (saved === 'ar' || saved === 'en') setLocaleState(saved);
        else setLocaleState('ar'); // العربية افتراضياً عند أول تشغيل
      })
      .catch(() => setLocaleState('ar'));
  }, []);

  // مزامنة اتجاه النظام الأصلي + لغة العملات مع لغة الواجهة.
  // تغيير الاتجاه في RN يتطلب إعادة تحميل الواجهة — نستخدم Updates.reload للبناء الإنتاجي فقط.
  // علامة الرحلة تُحفظ في AsyncStorage (لا في ref): كل reloadAsync يبدأ جلسة JS جديدة
  // تُصفّر الـ refs — وبدون علامة دائمة تكرّر الحلقة إلى ما لا نهاية على أندرويد
  // (إعادة تحميل لا تغيّر isRTL => محاولة reload من جديد => سبلاش للأبد).
  useEffect(() => {
    setMoneyLocale(locale);
    setTranslateLocale(locale);
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(locale === 'ar');
    const nativeRTL = I18nManager.getConstants().isRTL as unknown as boolean;
    // بيئة بلا معلومات اتجاه أصلية (الويب/بيئة الاختبار) لا تعيد التحميل إطلاقاً:
    // هذا يمنع مؤقتات معلّقة ويجنّب محاولة reload بلا معنى.
    if (typeof nativeRTL !== 'boolean') return;
    if (nativeRTL !== (locale === 'ar')) {
      const RELOAD_FLAG = `${STORAGE_KEY}.rtlReloaded`;
      AsyncStorage.getItem(RELOAD_FLAG)
        .then((raw) => {
          if (raw === '1') return;
          AsyncStorage.setItem(RELOAD_FLAG, '1')
            .then(() => {
              // في Expo: إعادة التحميل الطبيعية تطبّق forceRTL الجديد (سلوك Reload المعروف)
              setTimeout(() => {
                // eslint-disable-next-line @typescript-eslint/no-var-requires
                const Updates = require('expo-updates') as { reloadAsync?: () => Promise<void> };
                Updates.reloadAsync?.().catch(() => {});
              }, 150);
            })
            .catch(() => {});
        })
        .catch(() => {
          // بلا تخزين: لا نعيد التحميل إطلاقاً — الاتجاه يُصحّح في التشغيل القادم
        });
    }
  }, [locale]);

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
    return { locale, dir: dirOf(locale), isRTL: locale === 'ar', setLocale, t, categoryName, currencyLabel, accountName };
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside I18nProvider');
  return value;
}
