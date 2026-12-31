/**
 * 🔷 v4.0.0 / Phase 4B-8 — بوابة انحدار «حذف المساحة الذرّي» + «قفل الشبكة المتزامن».
 *
 * تحرس إصلاحين ميدانيين فقط، بلا شبكة وبلا متصفح:
 *  ١) حذف مساحة فرعية **لا يعيد** التطبيق إلى `/onboarding` ما دامت هناك مساحة
 *     واحدة أو أكثر — حتى مع بيانات محلية قديمة تحمل `welcomed: false`.
 *  ٢) `rates-auto.ts` لا يُطلق أكثر من طلب واحد متزامن، ولا طلباً ثانياً قبل
 *     انقضاء نافذة الثلاثين دقيقة (الحجز المتزامن قبل أول `await`).
 */

jest.mock('react-native', () => ({
  PixelRatio: { getFontScale: jest.fn(() => 1) },
  Platform: {
    OS: 'android',
    select: (options: Record<string, unknown>) => options.android ?? options.default,
  },
}));

import fs from 'fs';
import path from 'path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset as resetAsyncStorage } from '../../__mocks__/async-storage';
import * as SecureStoreMock from '../../__mocks__/expo-secure-store';
import { __resetCryptStateForTests } from '../crypt';
import { defaultDB, loadDB, saveDB, setProfileScope } from '../storage';
import {
  createProfile,
  deleteSpace,
  getActiveProfileId,
  listProfiles,
  profileDataKey,
  setActiveProfileId,
} from '../profiles';
import {
  onboardingAllowedAfterLoad,
  planSpaceDelete,
  settleDatabaseAfterDelete,
} from '../space-delete';
import {
  AUTO_RATES_TTL_MS,
  __resetAutoRatesLockForTests,
  claimAutoRatesAttempt,
  maybeAutoRefreshRates,
} from '../rates-auto';
import type { ProfileMeta } from '../profiles';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const space = (id: string): ProfileMeta => ({
  id,
  name: id,
  createdAt: '2026-01-01T00:00:00.000Z',
  lastUsedAt: '2026-01-01T00:00:00.000Z',
  userId: 'u-default',
});

beforeEach(async () => {
  resetAsyncStorage();
  await SecureStoreMock.__reset();
  __resetCryptStateForTests();
  setProfileScope(null);
  __resetAutoRatesLockForTests();
});

// ────────────────────────────────────────────────────────────
// ١) قرار الحذف — نقي بلا تخزين
// ────────────────────────────────────────────────────────────

describe('حذف مساحة: القرار النقي', () => {
  it('الفرعية تُحذف والأولى تبقى نشِطة — بلا ترحيب', () => {
    const profiles = [space('a'), space('b')];
    const plan = planSpaceDelete(profiles, 'a', 'b');
    expect(plan.remaining.map((item) => item.id)).toEqual(['a']);
    expect(plan.nextActiveId).toBe('a');
    expect(plan.stayInApp).toBe(true);
    expect(plan.welcomed).toBe(true);
    expect(plan.target).toBe('/');
  });

  it('حذف المساحة النشِطة يبدّل المعرّف إلى المتبقية', () => {
    const plan = planSpaceDelete([space('a'), space('b')], 'b', 'b');
    expect(plan.nextActiveId).toBe('a');
    expect(plan.remainingCount).toBe(1);
    expect(plan.target).toBe('/');
  });

  it('حذف المساحة الوحيدة: قائمة فارغة وترحيب حقيقي', () => {
    const plan = planSpaceDelete([space('a')], 'a', 'a');
    expect(plan.remaining).toEqual([]);
    expect(plan.nextActiveId).toBeNull();
    expect(plan.stayInApp).toBe(false);
    expect(plan.target).toBe('/onboarding');
  });

  it('مدخلات تالفة لا تُسقط الدالة (صلابة)', () => {
    expect(planSpaceDelete(null, null, 'x').remaining).toEqual([]);
    expect(planSpaceDelete(undefined, 'x', 'x').target).toBe('/onboarding');
  });

  it('المخزون الناتج يُفرض عليه welcomed: true ما دامت هناك مساحة', () => {
    const plan = planSpaceDelete([space('a'), space('b')], 'a', 'b');
    // بيانات محلية قديمة تحمل welcomed: false (السبب الميداني للعطل)
    const stale = defaultDB();
    stale.settings.welcomed = false;
    const settled = settleDatabaseAfterDelete(stale, plan);
    expect(settled.settings.welcomed).toBe(true);
    // ولا يُعدّل الكائن الأصلي في المكان
    expect(stale.settings.welcomed).toBe(false);
  });

  it('بلا مساحات متبقية: المخزون يبقى كما هو (ترحيب حقيقي)', () => {
    const plan = planSpaceDelete([space('a')], 'a', 'a');
    const db = defaultDB();
    expect(settleDatabaseAfterDelete(db, plan)).toBe(db);
  });
});

describe('بوابة التوجيه إلى الترحيب', () => {
  it('لا ترحيب قبل استقرار الحالة (bootReady = false)', () => {
    expect(onboardingAllowedAfterLoad(false, 0, false)).toBe(false);
  });

  it('بقاء مساحة واحدة يمنع الترحيب مهما قال العلم', () => {
    expect(onboardingAllowedAfterLoad(false, 1, true)).toBe(false);
    expect(onboardingAllowedAfterLoad(true, 3, true)).toBe(false);
  });

  it('الترحيب فقط: صفر مساحات + تحميل مكتمل + علم غير مرفوع', () => {
    expect(onboardingAllowedAfterLoad(false, 0, true)).toBe(true);
    expect(onboardingAllowedAfterLoad(true, 0, true)).toBe(false);
  });
});

// ────────────────────────────────────────────────────────────
// ٢) السيناريو الميداني كاملاً على التخزين الحقيقي (بلا React)
// ────────────────────────────────────────────────────────────

describe('السيناريو الميداني: مساحتان، النشِطة الثانية، نحذف الفرعية', () => {
  it('البيانات تبقى والمعرّف سليم — لا عودة إلى الترحيب', async () => {
    const first = await createProfile('مصروف شخصي');
    const second = await createProfile('البالا');

    setProfileScope(first.id);
    const dbFirst = defaultDB();
    dbFirst.settings.welcomed = true;
    dbFirst.settings.userName = 'قصي';
    await saveDB(dbFirst);

    setProfileScope(second.id);
    const dbSecond = defaultDB();
    // بيانات «قديمة» ناقصة العلم عمداً — السيناريو الذي كان يقلب الشاشة
    dbSecond.settings.welcomed = false;
    await saveDB(dbSecond);

    await setActiveProfileId(second.id);

    // قرار الحذف كما تنفّذه الشاشة: نحذف «البالا» لأنها الفرعية
    const all = await listProfiles();
    const plan = planSpaceDelete(all, await getActiveProfileId(), second.id);
    expect(plan.nextActiveId).toBe(first.id);

    setProfileScope(plan.nextActiveId);
    await deleteSpace(second.id);

    const remaining = await listProfiles();
    expect(remaining.map((item) => item.id)).toEqual([first.id]);
    const activeId = await getActiveProfileId();
    expect(activeId).toBe(first.id);
    // ولا تبقى مفاتيح بيانات المساحة المحذوفة
    const orphan = await AsyncStorage.getItem(profileDataKey(second.id, 'db.v2'));
    expect(orphan).toBeNull();

    setProfileScope(activeId);
    const { db, ok } = await loadDB();
    expect(ok).toBe(true);
    expect(db.settings.userName).toBe('قصي');
    expect(db.settings.welcomed).toBe(true);
    // البوابة: مساحة واحدة باقية ⇒ لا ترحيب إطلاقاً
    expect(onboardingAllowedAfterLoad(db.settings.welcomed === true, remaining.length, true)).toBe(false);
  });

  it('بيانات باقية بعلم welcomed=false تُصلَّح بالذرّية فلا ترحيب', async () => {
    const only = await createProfile('الوحيدة');
    setProfileScope(only.id);
    const stale = defaultDB();
    stale.settings.welcomed = false;
    await saveDB(stale);
    await setActiveProfileId(only.id);

    const all = await listProfiles();
    const plan = planSpaceDelete([...all, space('ghost')], only.id, 'ghost');
    const { db } = await loadDB();
    const settled = settleDatabaseAfterDelete(db, plan);
    expect(settled.settings.welcomed).toBe(true);
    expect(onboardingAllowedAfterLoad(settled.settings.welcomed === true, plan.remainingCount, true)).toBe(
      false
    );
  });
});

// ────────────────────────────────────────────────────────────
// ٣) قفل الشبكة المتزامن — طلب واحد لا غير
// ────────────────────────────────────────────────────────────

describe('rates-auto: الحجز المتزامن يمنع الطلبات المكرّرة', () => {
  const fetched = {
    quotes: { USD: { buy: 15000, sell: 15100 } },
    found: ['USD'] as never[],
    source: 'test',
    rejected: [],
  };

  it('نداءان في نفس النوبة ⇒ طلب شبكة واحد فقط', async () => {
    let now = 1_000_000;
    const fetchSafe = jest.fn(async () => fetched);
    const empty = defaultDB().settings;

    const [first, second] = await Promise.all([
      maybeAutoRefreshRates(empty, { now: () => now, fetchSafe }),
      maybeAutoRefreshRates(empty, { now: () => now, fetchSafe }),
    ]);

    expect(fetchSafe).toHaveBeenCalledTimes(1);
    // واحد فقط نجح، والثاني تُخطّي بلا شبكة
    expect([first, second].filter((value) => value !== null)).toHaveLength(1);
  });

  it('خمس نداءات متتابعة فوراً ⇒ طلب واحد (نافذة ٣٠ دقيقة)', async () => {
    let now = 2_000_000;
    const fetchSafe = jest.fn(async () => fetched);
    const empty = defaultDB().settings;
    for (let i = 0; i < 5; i += 1) {
      now += 500;
      await maybeAutoRefreshRates(empty, { now: () => now, fetchSafe });
    }
    expect(fetchSafe).toHaveBeenCalledTimes(1);
  });

  it('الحجز نفسه متزامن: claim مرتين بلا await ⇒ مرة واحدة true', () => {
    expect(claimAutoRatesAttempt(5_000_000)).toBe(true);
    expect(claimAutoRatesAttempt(5_000_001)).toBe(false);
    expect(claimAutoRatesAttempt(5_000_999)).toBe(false);
    __resetAutoRatesLockForTests();
  });

  it('بعد انقضاء نافذة الثلاثين دقيقة يُسمح بمحاولة واحدة جديدة', async () => {
    let now = 6_000_000;
    const fetchSafe = jest.fn(async () => fetched);
    const empty = defaultDB().settings;
    await maybeAutoRefreshRates(empty, { now: () => now, fetchSafe });
    expect(fetchSafe).toHaveBeenCalledTimes(1);
    // داخل النافذة: لا محاولة
    expect(claimAutoRatesAttempt(now + AUTO_RATES_TTL_MS - 1)).toBe(false);
    __resetAutoRatesLockForTests();
    now += AUTO_RATES_TTL_MS;
    expect(claimAutoRatesAttempt(now)).toBe(true);
  });

  it('الحجز يقع قبل فحص «الأسعار حديثة» — لا طلب ولا استهلاك مزدوج', async () => {
    const now = 9_000_000;
    const db = defaultDB();
    const updatedAt = new Date(now).toISOString();
    const official = { buy: 0, sell: 0, manual: true };
    db.settings.rates = {
      ...db.settings.rates,
      USD: { parallel: { buy: 150, sell: 151, updatedAt }, official },
      EUR: { parallel: { buy: 170, sell: 171, updatedAt }, official },
      TRY: { parallel: { buy: 3, sell: 3.1, updatedAt }, official },
    };
    const fetchSafe = jest.fn(async () => fetched);
    await maybeAutoRefreshRates(db.settings, { now: () => now, fetchSafe });
    expect(fetchSafe).not.toHaveBeenCalled();
    // ومع ذلك الحجز مستهلك: لا محاولة أخرى فوراً
    await maybeAutoRefreshRates(db.settings, { now: () => now + 1000, fetchSafe });
    expect(fetchSafe).not.toHaveBeenCalled();
  });

  it('فشل الشبكة لا يرمي ويعيد null', async () => {
    const failing = jest.fn(async () => {
      throw new Error('cors');
    });
    await expect(
      maybeAutoRefreshRates(defaultDB().settings, { now: () => 7_000_000, fetchSafe: failing as never })
    ).resolves.toBeNull();
  });

  it('فشل الشبكة أو CORS يستهلك محاولة الجلسة ولا يعيد الطلب خلال ٣٠ دقيقة', async () => {
    let now = 8_000_000;
    const failing = jest.fn(async () => {
      throw new Error('cors');
    });
    const settings = defaultDB().settings;

    await expect(maybeAutoRefreshRates(settings, { now: () => now, fetchSafe: failing as never })).resolves.toBeNull();
    now += 1_000;
    await expect(maybeAutoRefreshRates(settings, { now: () => now, fetchSafe: failing as never })).resolves.toBeNull();

    expect(failing).toHaveBeenCalledTimes(1);
    expect(claimAutoRatesAttempt(8_000_000 + AUTO_RATES_TTL_MS - 1)).toBe(false);
  });

  it('مصدر الملف: الحجز قبل أي await داخل المحاولة', () => {
    const source = read('src/lib/rates-auto.ts');
    const start = source.indexOf('export async function maybeAutoRefreshRates');
    expect(start).toBeGreaterThan(-1);
    const body = source.slice(start);
    const claimAt = body.indexOf('claimAutoRatesAttempt(');
    const firstAwait = body.indexOf('await ');
    expect(claimAt).toBeGreaterThan(-1);
    // الحجز يسبق أول `await` في الدالة نفسها
    expect(claimAt).toBeLessThan(firstAwait);
  });
});

// ────────────────────────────────────────────────────────────
// ٤) عقود الواجهة النصّية للمحطات السبع (بلا تصيير React)
// ────────────────────────────────────────────────────────────

describe('عقود الشاشات — بلا نصّ مقلوب ولا زرّ متداخل', () => {
  const ar = JSON.parse(read('src/lib/i18n/ar.json')) as Record<string, string>;
  const home = read('src/app/index.tsx');
  const onboarding = read('src/app/onboarding.tsx');
  const profiles = read('src/app/profiles.tsx');
  const accounts = read('src/app/accounts.tsx');
  const budgets = read('src/app/budgets.tsx');
  const transactions = read('src/app/transactions.tsx');

  it('الترحيب: التذييل مثبَّت بـmarginTop auto ودون مقترحات المساحات', () => {
    expect(onboarding.includes("marginTop: 'auto'")).toBe(true);
    expect(onboarding.includes('alignItems: \'center\'')).toBe(true);
    expect(onboarding.includes('flexGrow: 1')).toBe(true);
    expect(onboarding).not.toContain('QUICK_NAMES.map');
  });

  it('الرئيسية: تذييل بكتلتين وبوابة استقرار قبل الترحيب', () => {
    expect(home.includes("t('home.footerPercent')")).toBe(true);
    expect(home.includes('onboardingAllowedAfterLoad(')).toBe(true);
    expect(ar['home.footer']).toBe('محفظتي · بيانات محلية');
    expect(ar['home.footerPercent']).toBe('100%');
    // مؤشر التعرض لم يبقَ جملةً واحدة مختلطة
    expect(home.includes("t('exposure.shareSuffix')")).toBe(true);
    expect(home.includes("t('exposure.impactLead'")).toBe(true);
  });

  it('الحسابات: لا Pressable يحيط السطح الملكي (لا زرّ داخل زرّ)', () => {
    expect(
      accounts.includes('<Pressable key={account.id} onPress={() => pressAccount(account)}')
    ).toBe(false);
    // أزرار الإجراءات صارت أشقّاء للكتلة القابلة للنقر لا أبناءها
    expect(accounts.includes('accessibilityLabel={t(\'accounts.options\')}')).toBe(true);
  });

  it('الموازنات: مبالغ منفصلة بدل القالب المدمج', () => {
    expect(budgets.includes("t('budgets.row'")).toBe(false);
    expect(budgets.includes("t('budgets.ofCap')")).toBe(true);
    // ثلاثة مبالغ صريحة: المصروف · السقف · المتبقّي (كلها كتلتان رقم/رمز)
    expect((budgets.match(/<MoneyText/g) ?? []).length).toBe(3);
  });

  it('الحركات: «مسح المرشِّحات» شرطية بحالة فلتر فعلية', () => {
    expect(transactions.includes('const hasActiveFilters = active > 0;')).toBe(true);
    const start = transactions.indexOf("t('txList.clear')");
    expect(start).toBeGreaterThan(-1);
    // الزر مشروط: `hasActiveFilters ? (` يسبق نصّ الزر
    expect(transactions.includes('{hasActiveFilters ? (')).toBe(true);
    expect(ar['txList.filtersNone']).toBe('لا توجد مرشِّحات مُطبَّقة');
  });

  it('المساحات: الترويسة تُطوّع الأسماء الافتراضية الإنجليزية القديمة', () => {
    expect(profiles.includes('localizeLegacyName(user.name, locale)')).toBe(true);
    expect(profiles.includes('localizeLegacyName(space.name, locale)')).toBe(true);
    expect(profiles.includes('await deleteSpaceAtomic(space.id);')).toBe(true);
  });

  it('الإعدادات: نصوص فصيحة وقفل «فوري» بكلمة واحدة', () => {
    expect(ar['settings.subtitle']).toBe('جميع بياناتك محلية ومشفّرة على جهازك');
    expect(ar['backup2.note'].includes('بصيغة mfz')).toBe(true);
    expect(ar['backup2.note'].includes('(.mfz)')).toBe(false);
    expect(ar['security.autoLock.immediate']).toBe('فوري');
    expect(ar['security.autoLock.note'].includes('«فوري»')).toBe(true);
  });
});
