// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { __reset as resetAsyncStorage } from '../../__mocks__/async-storage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  LOCALE_CHOSEN_KEY,
  LOCALE_STORAGE_KEY,
  __setDeviceLocaleForTests,
  __resetLanguagePrefsForTests,
  adoptLanguagePrefs,
  applyLanguagePrefsToSettings,
  backfillLanguageChosenFrom,
  getLanguagePrefs,
  hydrateLanguagePrefs,
  isLanguageChosen,
  persistLanguageChoice,
} from '../language-prefs';
import { defaultDB, freshDB, loadDB, setProfileScope } from '../storage';

/**
 * v3.9.1 — عقد «اللغة تُطلب مرة واحدة في عمر التثبيت» عبر **كل** المساحات.
 *
 * العطل الأصلي: العلم `hasChosenLanguage` كان يُحفظ في مخزون المساحة المشفّر فقط،
 * فمساحة جديدة (`defaultDB`) تعيده `false` فتُفتح نافذة اللغة من جديد عند إنشاء
 * أول مستخدم وعند كل «إضافة مساحة».
 *
 * الإصلاح: مصدر حقيقة عالمي (`mahfazati.locale.chosen.v1`) + دمج في كل مخزون.
 * الاختبارات هنا تغطي: الاختيار، الوراثة لمساحة جديدة، وعدم إعادة السؤال.
 */

beforeEach(async () => {
  resetAsyncStorage();
  __resetLanguagePrefsForTests();
  // 🈯 v3.9.2: نتيجة الكشف التلقائي حتمية في الاختبارات (بلا جهاز حقيقي)
  __setDeviceLocaleForTests('ar');
  setProfileScope(null);
  await AsyncStorage.removeItem(LOCALE_STORAGE_KEY);
  await AsyncStorage.removeItem(LOCALE_CHOSEN_KEY);
});

describe('hydrateLanguagePrefs — قراءة التفضيلات من التخزين', () => {
  it('تثبيت جديد بلا مفاتيح ⇒ كشف تلقائي (عربي هنا) وتثبيت الاختيار بلا سؤال', async () => {
    const prefs = await hydrateLanguagePrefs();
    expect(prefs).toEqual({ locale: 'ar', chosen: true });
    expect(isLanguageChosen()).toBe(true);
    // الحفظ الفوري: المفتاحان مكتوبان كي لا يُسأل المستخدم أبداً (v3.9.2)
    expect(await AsyncStorage.getItem(LOCALE_STORAGE_KEY)).toBe('ar');
    expect(await AsyncStorage.getItem(LOCALE_CHOSEN_KEY)).toBe('1');
  });

  it('مفتاح اللغة وحده (v3.9.0) = اختيار سابق ⇒ يُثبَّت العلم ولا سؤال', async () => {
    await AsyncStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    const prefs = await hydrateLanguagePrefs();
    expect(prefs.locale).toBe('en');
    expect(prefs.chosen).toBe(true);
    expect(await AsyncStorage.getItem(LOCALE_CHOSEN_KEY)).toBe('1');
  });

  it('العلم العالمي + اللغة يقرآن كما هما', async () => {
    await AsyncStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    await AsyncStorage.setItem(LOCALE_CHOSEN_KEY, '1');
    const prefs = await hydrateLanguagePrefs();
    expect(prefs).toEqual({ locale: 'en', chosen: true });
  });

  it('قيمة لغة فاسدة تُرفض وتعود العربية (لا نثق بمحتوى التخزين)', async () => {
    await AsyncStorage.setItem(LOCALE_STORAGE_KEY, 'fr');
    await AsyncStorage.setItem(LOCALE_CHOSEN_KEY, '1');
    const prefs = await hydrateLanguagePrefs();
    expect(prefs.locale).toBe('ar');
    expect(prefs.chosen).toBe(true);
  });
});

describe('persistLanguageChoice — تثبيت فوري قبل أي انتقال', () => {
  it('يكتب اللغة والعلم معاً ويُحدّث الذاكرة قبل عودة الوعد', async () => {
    await persistLanguageChoice('en');
    expect(getLanguagePrefs()).toEqual({ locale: 'en', chosen: true });
    expect(await AsyncStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
    expect(await AsyncStorage.getItem(LOCALE_CHOSEN_KEY)).toBe('1');
  });

  it('الاختيار يبقى محفوظاً بعد إعادة تهيئة الذاكرة (محاكاة إعادة تشغيل)', async () => {
    await persistLanguageChoice('ar');
    __resetLanguagePrefsForTests();
    const prefs = await hydrateLanguagePrefs();
    expect(prefs).toEqual({ locale: 'ar', chosen: true });
  });
});

describe('applyLanguagePrefsToSettings — كل مساحة ترث لغة المستخدم', () => {
  it('قبل الاختيار: الإعدادات لا تتغيّر (تثبيت جديد يرى النافذة)', () => {
    const settings = defaultDB().settings;
    expect(applyLanguagePrefsToSettings(settings)).toBe(settings);
  });

  it('بعد الاختيار: مساحة جديدة (defaultDB) تُقرأ كأنها اختارت — فلا نافذة', async () => {
    await persistLanguageChoice('ar');
    const merged = applyLanguagePrefsToSettings(defaultDB().settings);
    expect(merged.hasChosenLanguage).toBe(true);
    expect(defaultDB().settings.hasChosenLanguage).toBe(false); // الأصل لم يُمسّ
  });

  it('مساحة قائمة بعلم true لا تتغيّر هويتها (نفس الكائن)', async () => {
    await persistLanguageChoice('en');
    const settings = { ...defaultDB().settings, hasChosenLanguage: true };
    expect(applyLanguagePrefsToSettings(settings)).toBe(settings);
  });

  it('freshDB — مخزون مساحة بلا بيانات يرث علم الاختيار', async () => {
    await persistLanguageChoice('en');
    expect(freshDB().settings.hasChosenLanguage).toBe(true);
  });
});

describe('backfillLanguageChosenFrom — ترقية مستخدم v3.9.0', () => {
  it('علم داخل المخزون القديم يرفع العلم العالمي مرة واحدة', async () => {
    await backfillLanguageChosenFrom({ hasChosenLanguage: true });
    expect(isLanguageChosen()).toBe(true);
    expect(await AsyncStorage.getItem(LOCALE_CHOSEN_KEY)).toBe('1');
  });

  it('لا أثر لعلم false أو إعدادات غائبة', async () => {
    await backfillLanguageChosenFrom({ hasChosenLanguage: false });
    expect(isLanguageChosen()).toBe(false);
    await backfillLanguageChosenFrom(null);
    expect(isLanguageChosen()).toBe(false);
  });
});

describe('loadDB — مساحة جديدة لا تعيد طلب اللغة', () => {
  it('مخزون مساحة بلا بيانات يحمل hasChosenLanguage: true بعد الاختيار', async () => {
    await persistLanguageChoice('ar');
    setProfileScope('p-0123456789abcdef0123456789abcdef');
    const { db, ok } = await loadDB();
    expect(ok).toBe(true);
    expect(db.settings.hasChosenLanguage).toBe(true);
  });

  it('بلا اختيار (تثبيت جديد) يبقى false فتُعرض النافذة مرة واحدة', async () => {
    setProfileScope(null);
    const { db } = await loadDB();
    expect(defaultDB().settings.hasChosenLanguage).toBe(false);
    expect(db.settings.hasChosenLanguage).toBe(false);
  });
});

describe('adoptLanguagePrefs — تغيير اللغة من الإعدادات لا يُلغي الاختيار', () => {
  it('يحدّث اللغة ويُبقي chosen كما هو', async () => {
    await persistLanguageChoice('ar');
    adoptLanguagePrefs('en');
    expect(getLanguagePrefs()).toEqual({ locale: 'en', chosen: true });
  });
});
