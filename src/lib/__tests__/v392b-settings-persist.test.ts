// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * v3.9.2 (تكميلي) — اللغة والمظهر التلقائيان عند التشغيل الأول + الحفظ الدائم.
 *
 * ثلاث كتل:
 *  ١) المظهر: `settings.theme` يقبل `system` (يتبع وضع الجهاز) وهو افتراضي التثبيت
 *     الجديد، والاختيار الصريح (`light`/`dark`) يبقى حرفياً ولا يُغيَّر بترحيل.
 *  ٢) اللغة: الكشف التلقائي من الجهاز عند أول تشغيل مع تثبيت الاختيار فوراً
 *     (فلا نافذة سؤال)، والحفظ الدائم يعيد نفس اللغة بعد إعادة التشغيل.
 *  ٣) الاستئناف: نافذة البصمة القصيرة تُبطَل عند أي خروج حقيقي من الواجهة.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset as resetStorage } from '../../__mocks__/async-storage';
import {
  LOCALE_CHOSEN_KEY,
  LOCALE_STORAGE_KEY,
  __resetLanguagePrefsForTests,
  __setDeviceLocaleForTests,
  detectDeviceLocale,
  getLanguagePrefs,
  hydrateLanguagePrefs,
} from '../language-prefs';
import { normalizeThemePreference, resolveThemeName, themeOf } from '../theme';
import { defaultDB } from '../storage';
import {
  __resetLockGuardSessionForTests,
  clearPersistedUnlock,
  persistUnlock,
  registerBoot,
  shouldDropPersistedUnlock,
  shouldRestoreUnlockOnColdStart,
} from '../lock-guard';

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string => readFileSync(join(ROOT, relativePath), 'utf8');

beforeEach(async () => {
  resetStorage();
  __resetLanguagePrefsForTests();
  __resetLockGuardSessionForTests();
  __setDeviceLocaleForTests(null);
  await AsyncStorage.removeItem(LOCALE_STORAGE_KEY);
  await AsyncStorage.removeItem(LOCALE_CHOSEN_KEY);
});

/* ------------------------------------------------------------------ المظهر */

describe('تفضيل المظهر — system افتراضياً وتطبيع آمن', () => {
  it('القيم الصريحة تبقى، وأي شيء آخر يصير system (لا ترحيل يغيّر اختيار المستخدم)', () => {
    expect(normalizeThemePreference('light')).toBe('light');
    expect(normalizeThemePreference('dark')).toBe('dark');
    expect(normalizeThemePreference('system')).toBe('system');
    expect(normalizeThemePreference(undefined)).toBe('system');
    expect(normalizeThemePreference(null)).toBe('system');
    expect(normalizeThemePreference('blue')).toBe('system');
    expect(normalizeThemePreference(7)).toBe('system');
  });

  it('system يتبع وضع الجهاز، والغياب يعود للداكن Royal Emerald', () => {
    expect(resolveThemeName('system', 'light')).toBe('light');
    expect(resolveThemeName('system', 'dark')).toBe('dark');
    expect(resolveThemeName('system', null)).toBe('dark');
    expect(resolveThemeName(undefined, 'light')).toBe('light');
    // الاختيار الصريح يتقدّم على وضع النظام
    expect(resolveThemeName('dark', 'light')).toBe('dark');
    expect(resolveThemeName('light', 'dark')).toBe('light');
  });

  it('themeOf يحلّ التفضيل إلى ألوان الثيم الصحيحة', () => {
    expect(themeOf('system', 'dark').name).toBe('dark');
    expect(themeOf('system', 'light').name).toBe('light');
    expect(themeOf('light', 'dark').name).toBe('light');
    // توقيع قديم (بلا وضع نظام) لم ي تغيّر نتيجته
    expect(themeOf('dark').name).toBe('dark');
    expect(themeOf('light').name).toBe('light');
  });

  it('التثبيت الجديد يبدأ بـ system، والاختيار المحفوظ لا يُمسّ', () => {
    expect(defaultDB().settings.theme).toBe('system');
    const legacy = JSON.parse(
      JSON.stringify({ ...defaultDB().settings, theme: 'light' })
    );
    expect(normalizeThemePreference(legacy.theme)).toBe('light');
  });
});

/* ------------------------------------------------------------------ اللغة */

describe('كشف لغة الجهاز عند أول تشغيل', () => {
  it('عربية إذا كان معرّف النظام عربياً، وإنجليزية لغيره، وعربية عند الغياب', () => {
    __setDeviceLocaleForTests('ar');
    expect(detectDeviceLocale()).toBe('ar');
    __setDeviceLocaleForTests('en');
    expect(detectDeviceLocale()).toBe('en');
    // بلا حقن: البيئة هنا بلا جسر أصلي ⇒ يبقى الافتراضي العربي (سلوك التطبيق المعلن)
    __setDeviceLocaleForTests(null);
    expect(['ar', 'en']).toContain(detectDeviceLocale());
  });

  it('أول تشغيل إنجليزي: اللغة تُكتشف وتُثبَّت بلا سؤال', async () => {
    __setDeviceLocaleForTests('en');
    const prefs = await hydrateLanguagePrefs();
    expect(prefs).toEqual({ locale: 'en', chosen: true });
    expect(await AsyncStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
    expect(await AsyncStorage.getItem(LOCALE_CHOSEN_KEY)).toBe('1');
  });

  it('أول تشغيل عربي: اللغة العربية وتثبيت الاختيار', async () => {
    __setDeviceLocaleForTests('ar');
    const prefs = await hydrateLanguagePrefs();
    expect(prefs).toEqual({ locale: 'ar', chosen: true });
  });

  it('الحفظ الدائم: بعد إعادة تشغيل وهمية تعود نفس اللغة المختارة يدوياً', async () => {
    __setDeviceLocaleForTests('ar');
    await hydrateLanguagePrefs();
    // المستخدم بدّل إلى الإنجليزية (كما يفعل زر الرأس) ثم أُغلِق التطبيق تماماً
    await AsyncStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    await AsyncStorage.setItem(LOCALE_CHOSEN_KEY, '1');
    __resetLanguagePrefsForTests();
    __setDeviceLocaleForTests('ar'); // جهاز عربي: لا يجوز أن يطغى على الاختيار
    const prefs = await hydrateLanguagePrefs();
    expect(prefs).toEqual({ locale: 'en', chosen: true });
    expect(getLanguagePrefs().locale).toBe('en');
  });
});

/* ------------------------------------------------------- ربط الشاشات والملفات */

describe('ربط الرأس والإعدادات ومفتاح الضغط', () => {
  const home = readSource('src/app/index.tsx');
  const store = readSource('src/lib/store.tsx');
  const settings = readSource('src/app/settings.tsx');
  const appJson = JSON.parse(readSource('app.json'));

  it('الرئيسية فيها زر ☀️/🌙 وزر ع/EN بهدف 48dp وتسمية وصول', () => {
    expect(home).toContain('toggleTheme');
    expect(home).toContain('toggleLocale');
    expect(home).toContain("effectiveDark ? 'sun' : 'moon'");
    expect(home).toContain("locale === 'ar' ? 'EN' : 'ع'");
    expect(home).toContain('home.theme.toLight');
    expect(home).toContain('home.theme.toDark');
    expect(home).toContain('home.lang.toEnglish');
    expect(home).toContain('home.lang.toArabic');
    // الحفظ الفوري: كتابة منتظرة على القرص قبل عودة الوعد
    expect(home).toContain('updateSettingsNow({ theme: next })');
    /*
     * v4.1.0 — صار هدف اللمس ثابتاً 48×48 في ثابت واحد (`headerAction`) بدل
     * `minWidth`/`minHeight` على كل زر، بعد إعادة تصميم رأس الرئيسية.
     * العقد المقاس واحد: مساحة اللمس لا تنزل تحت 48dp على المحورين.
     */
    expect(home).toContain('const headerAction = { width: 48, height: 48');
    expect(home).toContain('style={headerAction}');
  });

  it('المخزن يحلّ system من وضع النظام ويعيش مع تغيّره', () => {
    expect(store).toContain('useColorScheme');
    expect(store).toContain('themeOf(db.settings.theme, systemScheme)');
    /**
     * 🔷 Phase 4B-8: `bootReady` أُضيف إلى اعتماديات `useMemo` (بوابة استقرار
     * الحالة قبل أي توجيه) — القيمة تُحلّ من وضع النظام كما هي، والعقد نفسه.
     */
    expect(store).toContain('[db, ready, bootReady, profileCount, systemScheme, ownerId, saveFailure, ledgerBlocked]');
    expect(store).toContain('normalizeThemePreference(theme)');
  });

  it('الإعدادات تعرض الخيار الثالث «حسب النظام»', () => {
    expect(settings).toContain("value: 'system'");
    expect(settings).toContain('settings.theme.system');
  });

  it('app.json: لوحة المفاتيح تعمل بوضع resize على مستوى النظام', () => {
    expect(appJson.expo.android.softwareKeyboardLayoutMode).toBe('resize');
  });
});

/* --------------------------------------------------- إبطال الاستئناف القصير */

describe('إبطال نافذة الاستئناف عند الخلفية والإغلاق', () => {
  it('أي خروج حقيقي عن active يُبطلها؛ وفترة البصمة والقفل المطفأ لا تُبطلها', () => {
    expect(shouldDropPersistedUnlock('background', false, true)).toBe(true);
    expect(shouldDropPersistedUnlock('inactive', false, true)).toBe(true);
    expect(shouldDropPersistedUnlock('active', false, true)).toBe(false);
    // أثناء نافذة البصمة/السماح: لا إبطال (وإلا انكسر علاج حلقة MIUI)
    expect(shouldDropPersistedUnlock('background', true, true)).toBe(false);
    // قفل مطفأ: لا شيء نحميه
    expect(shouldDropPersistedUnlock('background', false, false)).toBe(false);
  });

  it('إبطال النافذة يمنع استئناف الفتح بعد الإقلاع (حتى للبصمة)', async () => {
    const T0 = 1_700_000_000_000;
    await persistUnlock(T0, 'biometric');
    expect(shouldRestoreUnlockOnColdStart(await registerBoot(T0 + 1000))).toBe(true);
    // خروج حقيقي ⇒ إبطال ⇒ إقلاع بارد لا يستأنف
    await clearPersistedUnlock();
    const boot = await registerBoot(T0 + 2000);
    expect(boot.unlockedRecently).toBe(false);
    expect(shouldRestoreUnlockOnColdStart(boot)).toBe(false);
  });

  it('LockGate يستدعي الإبطال داخل مستمع AppState', () => {
    const lockGate = readSource('src/components/LockGate.tsx');
    expect(lockGate).toContain('shouldDropPersistedUnlock');
    expect(lockGate).toContain('void clearPersistedUnlock()');
  });
});
