import { __reset as resetAsyncStorage } from '../../__mocks__/async-storage';
import { __reset as resetSecureStore } from '../../__mocks__/expo-secure-store';
import {
  clearCryptState,
  decryptRecovery,
  decryptText,
  demoteToFallback,
  encryptRecovery,
  encryptText,
  __resetCryptStateForTests,
} from '../crypt';
import {
  LEGACY_KEY,
  defaultDB,
  getActiveDataKey,
  getProfileScope,
  setProfileScope,
} from '../storage';
import {
  buildCandidates,
  candidatesToTxs,
  guessColumnMap,
  parseCsv,
  type ImportContext,
} from '../csv-import';
import { notificationSignature } from '../notifications';
import type { DB, Debt, RecurringRule, Settings } from '../types';

/**
 * اختبارات الإغلاق النهائي 3.1.0 — ثلاث ملاحظات مراجعة:
 *  1) لا بقايا في الذاكرة (نطاق الشخصية + مفاتيح التشفير) بعد المسح الشامل.
 *  2) الاستيراد من CSV يجمّد سعر الصرف للحركات بعملة أجنبية مثل الإدخال اليدوي.
 *  3) بصمة التنبيهات تمنع إعادة الجدولة المكرّرة.
 */

beforeEach(() => {
  resetAsyncStorage();
  resetSecureStore();
  __resetCryptStateForTests();
  setProfileScope(null);
});

function settingsWithUsd(buy: number, sell: number): Settings {
  const settings = defaultDB().settings;
  settings.rates.USD = {
    parallel: { buy, sell, manual: true, source: 'test' },
    official: { buy: 0, sell: 0, manual: true },
  };
  return settings;
}

function contextWith(settings: Settings): ImportContext {
  const base = defaultDB();
  return {
    accounts: base.accounts,
    categories: base.categories,
    settings,
    txs: [],
    locale: 'ar',
  };
}

describe('١) المسح الشامل لا يترك بقايا في الذاكرة', () => {
  it('تصفير نطاق الشخصية يعيد المفتاح الأساسي القديم ويُلغي المعرّف', () => {
    setProfileScope('prof-abc');
    expect(getProfileScope()).toBe('prof-abc');
    expect(getActiveDataKey()).not.toBe(LEGACY_KEY);

    // ما يفعله resetAll بعد المسح
    setProfileScope(null);

    expect(getProfileScope()).toBeNull();
    expect(getActiveDataKey()).toBe(LEGACY_KEY);
  });

  it('clearCryptState لا يكسر التشفير: الحالة تُشتق من جديد وتُفك البيانات القديمة', async () => {
    const payload = await encryptText('سرّ مالي');
    expect(await decryptText(payload)).toBe('سرّ مالي');

    // تصفير كل مفاتيح الجلسة (المشتقة + مفتاح بطاقة الاسترجاع)
    clearCryptState();

    // البيانات المشفّرة سابقاً تبقى مقروءة بعد إعادة الاشتقاق
    expect(await decryptText(payload)).toBe('سرّ مالي');
    // والتشفير الجديد يعمل بلا حالة قديمة
    const fresh = await encryptText('بعد المسح');
    expect(await decryptText(fresh)).toBe('بعد المسح');
  });

  it('clearCryptState يعيد بناء مفتاح بطاقة الاسترجاع بعد تصفيره', async () => {
    const card = await encryptRecovery('{"accounts":[]}');
    expect(await decryptRecovery(card)).toBe('{"accounts":[]}');

    clearCryptState();

    expect(await decryptRecovery(card)).toBe('{"accounts":[]}');
    await demoteToFallback();
    const card2 = await encryptRecovery('{"accounts":[1]}');
    expect(await decryptRecovery(card2)).toBe('{"accounts":[1]}');
  });
});

describe('٢) استيراد CSV يجمّد سعر الصرف للعملات الأجنبية', () => {
  const csv = ['date,kind,amount,currency,note', '2026-03-15,expense,100,USD,غداء', '2026-03-16,expense,5000,SYP,مواصلات'].join('\n');

  function candidatesWith(settings: Settings) {
    const parsed = parseCsv(csv);
    const map = guessColumnMap(parsed.header);
    expect(map).not.toBeNull();
    return buildCandidates(parsed, map!, contextWith(settings));
  }

  it('الحركة بالدولار تحمل لقطة السعر، والليرة لا تحتاج لقطة', () => {
    const candidates = candidatesWith(settingsWithUsd(15000, 15100));
    expect(candidates).toHaveLength(2);

    const usd = candidates[0];
    expect(usd.currency).toBe('USD');
    expect(usd.appliedRate).toBeDefined();
    expect(usd.appliedRate?.buy).toBe(15000);
    expect(usd.appliedRate?.sell).toBe(15100);
    expect(usd.appliedRate?.market).toBe('parallel');

    const syp = candidates[1];
    expect(syp.currency).toBe('SYP');
    expect(syp.appliedRate).toBeUndefined();
  });

  it('اللقطة تنتقل إلى الحركة الجاهزة للحفظ', () => {
    const txs = candidatesToTxs(candidatesWith(settingsWithUsd(15000, 15100)));
    expect(txs).toHaveLength(2);
    expect(txs[0].appliedRate?.buy).toBe(15000);
    expect(txs[1].appliedRate).toBeUndefined();
  });

  it('تغيير الجدول بعد الاستيراد لا يمسّ اللقطة الملتصقة بالحركة', () => {
    const txs = candidatesToTxs(candidatesWith(settingsWithUsd(15000, 15100)));
    // المستخدم يحدّث السعر لاحقاً — اللقطة المحفوظة تبقى كما هي
    const laterSettings = settingsWithUsd(40000, 40100);
    expect(txs[0].appliedRate?.buy).toBe(15000);
    expect(laterSettings.rates.USD?.parallel.buy).toBe(40000);
  });
});

describe('٣) بصمة التنبيهات تمنع الجدولة المكرّرة', () => {
  function dbWith(debts: Debt[], recurring: RecurringRule[]): DB {
    const db = defaultDB();
    db.debts = debts;
    db.recurring = recurring;
    return db;
  }

  const debt = (partial: Partial<Debt> = {}): Debt => ({
    id: 'd1',
    direction: 'owing',
    person: 'أبو أحمد',
    amount: 500000,
    paid: 0,
    currency: 'SYP',
    date: '2026-12-01',
    dueDate: '2026-12-08',
    ...partial,
  });

  const rule = (partial: Partial<RecurringRule> = {}): RecurringRule => ({
    id: 'r1',
    kind: 'expense',
    name: 'إيجار',
    amount: 300000,
    currency: 'SYP',
    accountId: 'acc-cash',
    dayOfMonth: 1,
    lastRun: null,
    ...partial,
  });

  it('نفس البيانات = نفس البصمة (لا إعادة جدولة)', () => {
    const a = notificationSignature(dbWith([debt()], [rule()]));
    const b = notificationSignature(dbWith([debt()], [rule()]));
    expect(a).toBe(b);
  });

  it('تغيير تاريخ الاستحقاق أو المبلغ أو التنفيذ يغيّر البصمة', () => {
    const base = notificationSignature(dbWith([debt()], [rule()]));
    expect(notificationSignature(dbWith([debt({ dueDate: '2026-12-20' })], [rule()]))).not.toBe(base);
    expect(notificationSignature(dbWith([debt({ amount: 600000 })], [rule()]))).not.toBe(base);
    expect(notificationSignature(dbWith([debt()], [rule({ lastRun: '2026-12-02' })]))).not.toBe(base);
    expect(notificationSignature(dbWith([debt()], [rule({ dayOfMonth: 5 })]))).not.toBe(base);
  });

  it('الديون المؤرشفة لا تؤثر على البصمة، وقاعدة فارغة مستقرة', () => {
    const empty = notificationSignature(defaultDB());
    const withArchived = notificationSignature(dbWith([debt({ archived: true })], []));
    expect(withArchived).toBe(empty);
    expect(empty).toBe('d:#r:');
  });

  it('إضافة دين جديد أو حذفه يغيّر البصمة', () => {
    const one = notificationSignature(dbWith([debt()], []));
    const two = notificationSignature(dbWith([debt(), debt({ id: 'd2', dueDate: '2026-12-09' })], []));
    expect(two).not.toBe(one);
    expect(notificationSignature(dbWith([], []))).not.toBe(one);
  });
});
