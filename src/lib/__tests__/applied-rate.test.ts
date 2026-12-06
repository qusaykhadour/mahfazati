import { __reset } from '../../__mocks__/async-storage';
import { defaultDB, parseImportedDB, MAX_RATE_POINTS } from '../storage';
import { minorAtRate, snapshotRate } from '../money';
import { monthTotals, monthlySeries, txSypMinor } from '../selectors';
import type { Settings, Tx } from '../types';

/**
 * اختبارات «لقطة سعر الصرف المجمّدة» (appliedRate):
 * الهدف الأمني/المالي أن أرقام التقارير التاريخية لا تتغير بأثر رجعي بعد تحديث جدول الأسعار.
 */

function settingsWithUsd(buy: number, sell: number): Settings {
  const settings = defaultDB().settings;
  settings.rates.USD = {
    parallel: { buy, sell, manual: true, source: 'test' },
    official: { buy: 0, sell: 0, manual: true },
  };
  return settings;
}

/** 100 دولار = 10000 بأصغر وحدة (هللتين) */
function usdTx(partial: Partial<Tx> = {}): Tx {
  return {
    id: 'tx-usd',
    kind: 'expense',
    amount: 10000,
    currency: 'USD',
    accountId: 'acc-cash-usd',
    date: '2026-11-08T10:00:00.000Z',
    ...partial,
  };
}

beforeEach(() => __reset());

describe('snapshotRate — التقاط السعر لحظة التسجيل', () => {
  it('لا يلتقط لقطة لليرة السورية (سعرها 1/1 دائماً)', () => {
    expect(snapshotRate(settingsWithUsd(15000, 15100), 'SYP')).toBeUndefined();
  });

  it('يلتقط buy/sell والسوق المعتد ووقت الالتقاط', () => {
    const now = new Date('2026-12-06T10:00:00.000Z');
    const snapshot = snapshotRate(settingsWithUsd(15000, 15100), 'USD', 'parallel', now);
    expect(snapshot).toEqual({ buy: 15000, sell: 15100, market: 'parallel', at: now.toISOString() });
  });

  it('لا يلتقط لقطة لعملة بلا سعر صالح', () => {
    expect(snapshotRate(defaultDB().settings, 'EUR')).toBeUndefined();
  });
});

describe('txSypMinor — قيمة الحركة التاريخية', () => {
  it('يستخدم اللقطة المجمّدة ولو تغيّر السعر الحالي', () => {
    const frozen = usdTx({ appliedRate: { buy: 15000, sell: 15100, market: 'parallel', at: '2026-11-08T10:00:00.000Z' } });
    const settings = settingsWithUsd(30000, 30100); // السعر تضاعف لاحقاً
    expect(txSypMinor(frozen, settings)).toBe(1_500_000);
  });

  it('يعود للسعر الحالي حين لا توجد لقطة (حركات قديمة)', () => {
    const legacy = usdTx();
    expect(txSypMinor(legacy, settingsWithUsd(15000, 15100))).toBe(1_500_000);
    expect(txSypMinor(legacy, settingsWithUsd(20000, 20100))).toBe(2_000_000);
  });

  it('الليرة السورية تبقى كما هي بلا أي تحويل', () => {
    const syp = usdTx({ currency: 'SYP', amount: 500 });
    expect(txSypMinor(syp, settingsWithUsd(15000, 15100))).toBe(500);
  });

  it('لقطة تالفة (buy = 0) تُتجاهل ويعود الحساب للسعر الحالي', () => {
    const broken = usdTx({ appliedRate: { buy: 0, sell: 0, market: 'parallel', at: '2026-11-08T10:00:00.000Z' } });
    expect(txSypMinor(broken, settingsWithUsd(15000, 15100))).toBe(1_500_000);
  });

  it('minorAtRate يحوّل بدقة اللقطة', () => {
    expect(minorAtRate(10000, 'USD', { buy: 15000, sell: 15100, market: 'parallel', at: '' })).toBe(1_500_000);
    expect(minorAtRate(777, 'SYP', { buy: 1, sell: 1, market: 'parallel', at: '' })).toBe(777);
  });
});

describe('التقارير الشهرية تحترم اللقطة المجمّدة', () => {
  it('monthTotals لا يتغير بعد مضاعفة السعر', () => {
    const tx = usdTx({ appliedRate: { buy: 15000, sell: 15100, market: 'parallel', at: '2026-11-08T10:00:00.000Z' } });
    const db = defaultDB();
    db.txs = [tx];
    db.settings = settingsWithUsd(15000, 15100);
    const before = monthTotals(db, '2026-11');

    db.settings = settingsWithUsd(30000, 30100);
    const after = monthTotals(db, '2026-11');

    expect(before.expense).toBe(1_500_000);
    expect(after.expense).toBe(1_500_000);
  });

  it('monthlySeries يستخدم اللقطة لكل شهر', () => {
    const priced = usdTx({
      appliedRate: { buy: 15000, sell: 15100, market: 'parallel', at: '2026-11-08T10:00:00.000Z' },
    });
    const db = defaultDB();
    db.txs = [priced];
    db.settings = settingsWithUsd(40000, 40100);
    const series = monthlySeries(db, 2, new Date('2026-11-20T00:00:00.000Z'));
    const november = series.find((point) => point.month === '2026-11');
    expect(november?.expenseMinor).toBe(1_500_000);
  });
});

describe('تنقية الحقول الجديدة عند تحميل/استيراد قاعدة بيانات', () => {
  it('تحفظ اللقطة الصالحة وتُسقط غير الصالحة', () => {
    const base = defaultDB();
    const payload = {
      ...base,
      txs: [
        usdTx({ id: 'a', appliedRate: { buy: 15000, sell: 15100, market: 'official', at: '2026-11-08T10:00:00.000Z' } }),
        usdTx({ id: 'b', appliedRate: { buy: -5, sell: 10, market: 'parallel', at: '2026-11-08T10:00:00.000Z' } }),
      ],
    };
    const db = parseImportedDB(JSON.stringify(payload));
    expect(db.txs[0].appliedRate).toEqual({
      buy: 15000,
      sell: 15100,
      market: 'official',
      at: '2026-11-08T10:00:00.000Z',
    });
    expect(db.txs[1].appliedRate).toBeUndefined();
  });

  it('مرجع الإيصال: اسم ملف مسطّح فقط ويُرفض أي مسار', () => {
    const base = defaultDB();
    const good = { fileName: 'tx-1.enc', mime: 'image/jpeg', bytes: 1234, addedAt: '2026-11-08T10:00:00.000Z' };
    const evil = { fileName: '../secret.enc', mime: 'image/jpeg', bytes: 10, addedAt: '2026-11-08T10:00:00.000Z' };
    const spaced = { fileName: 'a b.enc', mime: 'image/jpeg', bytes: 10, addedAt: '2026-11-08T10:00:00.000Z' };
    const db = parseImportedDB(
      JSON.stringify({ ...base, txs: [usdTx({ id: 'g', receipt: good }), usdTx({ id: 'e', receipt: evil }), usdTx({ id: 's', receipt: spaced })] })
    );
    expect(db.txs[0].receipt).toEqual(good);
    expect(db.txs[1].receipt).toBeUndefined();
    expect(db.txs[2].receipt).toBeUndefined();
  });

  it('سجل الأسعار: يقبل النقاط الصالحة فقط ويقصّ على السقف', () => {
    const base = defaultDB();
    const points = [
      { day: '2026-12-01', currency: 'USD', market: 'parallel', buy: 15000, sell: 15100, at: '2026-12-01T09:00:00.000Z' },
      { day: 'bad-day', currency: 'USD', market: 'parallel', buy: 1, sell: 1, at: '' },
      { day: '2026-12-02', currency: 'USD', market: 'parallel', buy: 0, sell: 0, at: '' },
      { day: '2026-12-03', currency: 'EUR', market: 'official', buy: 16000, sell: 16100, at: '2026-12-03T09:00:00.000Z' },
    ];
    const db = parseImportedDB(JSON.stringify({ ...base, rateHistory: points }));
    expect(db.rateHistory).toHaveLength(2);
    expect(db.rateHistory[0].day).toBe('2026-12-01');
    expect(db.rateHistory[1].market).toBe('official');
  });

  it('لا ينفجر عند غياب السجل تماماً (قواعد بيانات قديمة)', () => {
    const base = defaultDB();
    const legacy = { ...base } as Record<string, unknown>;
    delete legacy.rateHistory;
    const db = parseImportedDB(JSON.stringify(legacy));
    expect(db.rateHistory).toEqual([]);
    expect(MAX_RATE_POINTS).toBeGreaterThan(0);
  });
});
