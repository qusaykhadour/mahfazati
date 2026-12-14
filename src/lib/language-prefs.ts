// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * 🈯 تفضيلات اللغة على مستوى **التطبيق/المستخدم** لا على مستوى المساحة (v3.9.1).
 *
 * العطل الذي أُصلح هنا:
 *  - علم «اختيار اللغة» (`hasChosenLanguage`) كان يُحفظ داخل مخزون **المساحة** المشفّر.
 *    مساحة جديدة تبدأ من `defaultDB()` حيث العلم `false`، فتعود نافذة اللغة للظهور
 *    عند إنشاء أول مستخدم (تبديل النطاق إلى المساحة الجديدة) وعند كل «إضافة مساحة».
 *  - الحل: مصدر حقيقة **عالمي** (RAM + مفتاح صغير مستقل في AsyncStorage) يُقرأ قبل
 *    أي تحميل لمخزون، ويُدمج في كل مخزون يُقرأ أو يُنشأ. فالمساحة تلث لغة المستخدم
 *    تلقائياً ولا تُسأل أبداً مرة ثانية.
 *
 * المفاتيح:
 *  - `mahfazati.locale.v1`        — اللغة المختارة (يكتبه `I18nProvider` أيضاً).
 *  - `mahfazati.locale.chosen.v1` — علم «تم الاختيار» العالمي (يكتبه هذا الملف فقط).
 *
 * هذا الملف **لا يعتمد على React ولا على التشفير**: قراءة/كتابة مفتاحين نصّيين فقط،
 * لذا يُستدعى من `storage.ts` و`boot.ts` والاختبارات بلا أي دورة اعتماديات.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules } from 'react-native';

export type AppLocale = 'ar' | 'en';

/** مفتاح اللغة نفسه الذي يقرأه `I18nProvider` — مصدر واحد لكلمة السر هذه */
export const LOCALE_STORAGE_KEY = 'mahfazati.locale.v1';
/** علم عالمي: اختار المستخدم لغته صراحةً (مرة واحدة في عمر التثبيت) */
export const LOCALE_CHOSEN_KEY = 'mahfazati.locale.chosen.v1';

export interface LanguagePrefs {
  locale: AppLocale;
  /** true = اختيار محفوظ، فلا تُعرض نافذة اللغة إطلاقاً */
  chosen: boolean;
}

const DEFAULT_PREFS: LanguagePrefs = { locale: 'ar', chosen: false };

let prefs: LanguagePrefs = { ...DEFAULT_PREFS };
let hydrated = false;

/**
 * 🈯 v3.9.2 — كشف لغة الجهاز عند **التشغيل الأول**.
 *
 * القواعد:
 *  - المصدر الأول: `I18nManager.localeIdentifier` (أندرويد) ثم إعدادات المنصّة
 *    (iOS) ثم `Intl` كملاذ أخير. كل قراءة محمية: أي فشل لا يرمي.
 *  - لغة تبدأ بـ`ar` ⇒ العربية، وأي لغة أخرى ⇒ الإنجليزية.
 *  - لا معرّف متاح إطلاقاً ⇒ `ar` (لغة التطبيق المعلنة، والسلوك السابق).
 *  - الحقن للاختبارات (`__setDeviceLocaleForTests`) يجعل النتيجة حتمية.
 */
let deviceLocaleOverride: AppLocale | null = null;

/** للاختبارات فقط: تثبيت معرّف جهاز وهمي (أو null لإلغاء التثبيت) */
export function __setDeviceLocaleForTests(locale: AppLocale | null): void {
  deviceLocaleOverride = locale;
}

/** معرّف لغة الجهاز الخام (بلا تطبيع) — أو null إن تعذّرت قراءته */
function rawDeviceLocaleIdentifier(): string | null {
  try {
    const modules = NativeModules as unknown as {
      I18nManager?: { localeIdentifier?: unknown };
      SettingsManager?: { settings?: { AppleLocale?: unknown; AppleLanguages?: unknown } };
    };
    const android = modules?.I18nManager?.localeIdentifier;
    if (typeof android === 'string' && android.trim()) return android;
    const appleSettings = modules?.SettingsManager?.settings;
    const appleLocale = appleSettings?.AppleLocale;
    if (typeof appleLocale === 'string' && appleLocale.trim()) return appleLocale;
    const appleLanguages = appleSettings?.AppleLanguages;
    if (Array.isArray(appleLanguages) && typeof appleLanguages[0] === 'string') {
      return appleLanguages[0];
    }
  } catch {
    // منصّة بلا جسر (ويب/اختبار): ننتقل إلى Intl
  }
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function') {
      const resolved = Intl.DateTimeFormat().resolvedOptions().locale;
      if (typeof resolved === 'string' && resolved.trim()) return resolved;
    }
  } catch {
    // لا Intl في هذه البيئة
  }
  return null;
}

/** لغة جهاز المستخدم: `ar` لأي معرّف يبدأ بالعربية، و`en` لغيرها، و`ar` عند الغياب */
export function detectDeviceLocale(): AppLocale {
  if (deviceLocaleOverride) return deviceLocaleOverride;
  const identifier = rawDeviceLocaleIdentifier();
  if (!identifier) return 'ar';
  return /^ar(?:[_-]|$)/i.test(identifier.trim()) ? 'ar' : 'en';
}

/** لغة صالحة فقط — أي قيمة أخرى تُرفض (لا نثق بمحتوى تخزين خارجي) */
function normalizeLocale(raw: unknown): AppLocale | null {
  return raw === 'en' ? 'en' : raw === 'ar' ? 'ar' : null;
}

export function getLanguagePrefs(): LanguagePrefs {
  return { locale: prefs.locale, chosen: prefs.chosen };
}

/** هل اختار المستخدم لغته؟ (البوابة تقرأ هذا وحده مع العلم المخزَّن للمساحة) */
export function isLanguageChosen(): boolean {
  return prefs.chosen;
}

/** اللغة الحالية في الذاكرة (تُستخدم عند إنشاء مساحة جديدة قبل أي تحميل) */
export function currentAppLocale(): AppLocale {
  return prefs.locale;
}

/** للاختبارات فقط: تصفير الحالة والسماح بإعادة التهيئة */
export function __resetLanguagePrefsForTests(): void {
  prefs = { ...DEFAULT_PREFS };
  hydrated = false;
}

/**
 * يقرأ التفضيلات من التخزين مرة واحدة لكل عملية (idempotent).
 * لا يرمي أبداً: أي فشل قراءة = «لم يُختر بعد» (الافتراضي الآمن: اعرض النافذة).
 */
export async function hydrateLanguagePrefs(): Promise<LanguagePrefs> {
  if (hydrated) return getLanguagePrefs();
  try {
    const [savedLocale, chosenFlag] = await Promise.all([
      AsyncStorage.getItem(LOCALE_STORAGE_KEY).catch(() => null),
      AsyncStorage.getItem(LOCALE_CHOSEN_KEY).catch(() => null),
    ]);
    const stored = normalizeLocale(savedLocale);
    const chosen = chosenFlag === '1';
    if (stored) {
      /**
       * لغة محفوظة = اختيار سابق (كان يُكتب فقط من `setLocale`). نعتبرها مختارة
       * ونُثبّت العلم العالمي كي لا يعود أي سؤال لغة بعد التحديث.
       */
      prefs = { locale: stored, chosen: true };
      if (!chosen) {
        await AsyncStorage.setItem(LOCALE_CHOSEN_KEY, '1').catch(() => undefined);
      }
    } else if (chosen) {
      prefs = { locale: 'ar', chosen: true };
    } else {
      /**
       * 🈯 v3.9.2 — أول تشغيل: نكتشف لغة الجهاز تلقائياً ونثبّت الاختيار فوراً،
       * فلا تظهر نافذة اللغة أبداً لمستخدم جديد، ولا تتكرر بعد الاختيار اليدوي.
       * الترتيب مقصود: الذاكرة أولاً ثم Language ثم العلم (كما في `persistLanguageChoice`).
       */
      const detected = detectDeviceLocale();
      prefs = { locale: detected, chosen: true };
      await AsyncStorage.setItem(LOCALE_STORAGE_KEY, detected).catch(() => undefined);
      await AsyncStorage.setItem(LOCALE_CHOSEN_KEY, '1').catch(() => undefined);
    }
  } catch {
    // فشل القراءة: نحاول الكشف من الجهاز بدل تثبيت العربية على الجميع
    prefs = { locale: detectDeviceLocale(), chosen: true };
  }
  hydrated = true;
  return getLanguagePrefs();
}

/**
 * تثبيت الاختيار: الذاكرة فوراً، ثم اللغة، ثم العلم — **`await` إلزامي**.
 * الترتيب مقصود: لو انقطع الحفظ بعد كتابة اللغة فقط، بقيت اللغة صحيحة والعلم
 * `false` فتُعاد النافذة (أفضل من العكس: علم `true` بلا لغة محفوظة).
 */
export async function persistLanguageChoice(locale: AppLocale): Promise<void> {
  const next = normalizeLocale(locale) ?? 'ar';
  prefs = { locale: next, chosen: true };
  hydrated = true;
  await AsyncStorage.setItem(LOCALE_STORAGE_KEY, next);
  await AsyncStorage.setItem(LOCALE_CHOSEN_KEY, '1');
}

/**
 * مزامنة اللغة في الذاكرة عندما تُغيَّر من شاشة الإعدادات (I18nProvider يتولّى الحفظ).
 * لا يغيّر علم الاختيار: من اختار مرة يبقى مختاراً.
 */
export function adoptLanguagePrefs(locale: AppLocale): void {
  prefs = { locale: normalizeLocale(locale) ?? 'ar', chosen: prefs.chosen };
  hydrated = true;
}

/**
 * ترقية صامتة لمستخدم قائم (v3.9.0 وأقدم): العلم محفوظ داخل مخزون مساحته
 * (`settings.hasChosenLanguage === true`) لكن المفتاح العالمي غير موجود بعد.
 * نرفع العلم العالمي مرة واحدة كي لا تُسأل مساحاته الجديدة عن اللغة من جديد.
 */
export async function backfillLanguageChosenFrom(settings: {
  hasChosenLanguage?: boolean;
} | null | undefined): Promise<void> {
  if (prefs.chosen) return;
  if (settings?.hasChosenLanguage !== true) return;
  prefs = { ...prefs, chosen: true };
  try {
    await AsyncStorage.setItem(LOCALE_CHOSEN_KEY, '1');
  } catch {
    // فشل الكتابة لا يمنع الجلسة: الذاكرة صحيحة، والترقية تُعاد في الإقلاع القادم
  }
}

/**
 * يدمج تفضيلات اللغة العالمية في إعدادات أي مخزون (مساحة قائمة أو جديدة).
 * يعيد **نفس الكائن** إن لم يكن هناك ما يُضاف، فلا تكلفة ولا تغيير في الهوية.
 */
export function applyLanguagePrefsToSettings<T extends { hasChosenLanguage?: boolean }>(
  settings: T
): T {
  if (!prefs.chosen) return settings;
  if (settings.hasChosenLanguage === true) return settings;
  return { ...settings, hasChosenLanguage: true };
}
