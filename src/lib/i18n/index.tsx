import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { I18nManager } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setMoneyLocale } from '../money';
import { setTranslateLocale } from './translate';
import { adoptLanguagePrefs, hydrateLanguagePrefs, persistLanguageChoice } from '../language-prefs';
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
    /**
     * 🈯 v3.9.2 — اللغة الأولى تُكتشف تلقائياً من الجهاز عبر `hydrateLanguagePrefs`
     * (عربية إذا كانت لغة النظام عربية، وإنجليزية لغيرها) وتُثبَّت فوراً، فلا نافذة
     * سؤال لغة عند أول تشغيل ولا بعد اختيار يدوي. الافتراضي الاحتياطي يبقى العربية.
     */
    let alive = true;
    hydrateLanguagePrefs()
      .then((prefs) => {
        if (!alive) return;
        /**
         * 🔷 v4.0.0 / Phase 4A-3 — مزامنة فورية: `moneyLocale` متغيّر وحدة يقرأه
         * `moneyText` **وقت التصيير**، وتأخيره إلى الأثر كان يترك الرمز القديم
         * تصييراً كاملاً بعد أي تغيّر لغة (‎0 SYP‎ بدل ‎0 ل.س‎ في العربية).
         * المزامنة هنا تسبق `setLocaleState` فيرى التصيير التالي الرمز الصحيح.
         */
        setMoneyLocale(prefs.locale);
        setTranslateLocale(prefs.locale);
        setLocaleState(prefs.locale);
      })
      .catch(() => {
        if (alive) setLocaleState('ar');
      });
    return () => {
      alive = false;
    };
  }, []);

  /**
   * مزامنة لغة العملات مع لغة الواجهة.
   *
   * أُزيلت `I18nManager.forceRTL` نهائياً: هي مصدر عطل «الاتجاه المعاكس عند
   * التشغيل الثاني». forceRTL لا يغيّر اتجاه Yoga أثناء الجلسة، بل يُخزَّن
   * ويُطبَّق في التشغيل التالي، فتصبح لغة النظام الأصلية في تشغيل ولغة التطبيق
   * في تشغيل آخر — انعكاس مزدوج. البديل: الجذر في `_layout.tsx` يفرض
   * `direction` صريحاً من لغة التطبيق (`src/lib/rtl.ts`)، والنتيجة نفسها في كل
   * تشغيل ومهما كانت لغة الهاتف. `allowRTL(true)` يبقى حتى تظل المكوّنات
   * الأصلية قادرة على العرض بالاتجاه الصحيح.
   */
  useEffect(() => {
    setMoneyLocale(locale);
    setTranslateLocale(locale);
    // allowRTL فقط: يبقي دعم RTL مفعّلاً بلا تغيير اتجاه التطبيق على القرص
    try {
      I18nManager.allowRTL(true);
    } catch {
      // لا شيء: بعض بيئات الاختبار لا توفّر I18nManager كاملاً
    }
  }, [locale]);

  const setLocale = (next: Locale) => {
    /** 🔷 v4.0.0 — نفس المزامنة الفورية عند التبديل اليدوي (انظر أثر الإقلاع). */
    setMoneyLocale(next);
    setTranslateLocale(next);
    setLocaleState(next);
    // v3.9.1: اللغة تُزامَن مع الذاكرة العالمية كي ترثها أي مساحة جديدة/مقروءة
    adoptLanguagePrefs(next);
    /**
     * 🈯 v3.9.2: الحفظ الدائم الفوري — تُكتب اللغة وعلم الاختيار **معاً** في
     * التخزين الدائم قبل أي انتقال، فتبقى كما اختارها المستخدم بعد الإغلاق
     * الكامل (`Force Close`) والإقلاع البارد. لا انتظار: الكتابة تبدأ فوراً.
     */
    void persistLanguageChoice(next).catch(() => undefined);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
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
