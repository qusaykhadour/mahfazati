import {
  RATE_WINDOWS,
  appendRateHistory,
  hasRateChanged,
  latestRatePoint,
  rateSeries,
  seriesChangePct,
} from '../rate-history';
import { MAX_RATE_POINTS } from '../storage';
import type { Currency, CurrencyRates, RateMarket, RatePoint, Settings } from '../types';

/* ============ أدوات الاختبار ============ */

// تاريخ ثابت بتوقيت الجهاز المحلي — يضمن أن مفتاح اليوم هو نفسه في كل منطقة زمنية
const NOW = new Date(2026, 11, 6, 10, 0, 0);
const TODAY = '2026-12-06';
const AT = NOW.toISOString();

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function dayOf(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function shift(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** نقطة سجل بسعرين ووقت لقطة افتراضيين */
function point(partial: Partial<RatePoint> & { day: string }): RatePoint {
  return {
    currency: 'USD',
    market: 'parallel',
    buy: 15000,
    sell: 15200,
    at: `${partial.day}T00:00:00.000Z`,
    ...partial,
  };
}

/** جدول أسعار مبني بسهولة من قيم مختصرة */
function ratesOf(map: Partial<Record<Currency, Partial<Record<RateMarket, [number, number]>>>>): Settings['rates'] {
  const out: Settings['rates'] = {};
  for (const key of Object.keys(map) as Currency[]) {
    const entry = map[key];
    if (!entry) continue;
    const build = (pair?: [number, number]): CurrencyRates['parallel'] => ({
      buy: pair ? pair[0] : 0,
      sell: pair ? pair[1] : 0,
    });
    out[key] = { parallel: build(entry.parallel), official: build(entry.official) };
  }
  return out;
}

/* ============ appendRateHistory ============ */

describe('appendRateHistory', () => {
  it('ينشئ نقطة واحدة لكل عملة وسوق في اليوم ويتجاهل الليرة والصفر', () => {
    const rates = ratesOf({
      USD: { parallel: [15000, 15200], official: [14000, 14200] },
      EUR: { parallel: [16000, 16300] },
      TRY: { parallel: [0, 0] }, // صفر — يُتجاهل
      // CNY غائب كلياً
    });
    const history = appendRateHistory([], rates, NOW);

    expect(history).toHaveLength(3);
    expect(history.map((p) => `${p.currency}/${p.market}`).sort()).toEqual([
      'EUR/parallel',
      'USD/official',
      'USD/parallel',
    ]);
    expect(history.every((p) => p.day === TODAY)).toBe(true);
    expect(history.every((p) => p.at === AT)).toBe(true);
    expect(history.some((p) => p.currency === 'SYP')).toBe(false);
    expect(history.some((p) => p.currency === 'TRY')).toBe(false);

    const usdParallel = history.find((p) => p.currency === 'USD' && p.market === 'parallel');
    expect(usdParallel?.buy).toBe(15000);
    expect(usdParallel?.sell).toBe(15200);
  });

  it('ينقل حقل المصدر كما هو في جدول الأسعار', () => {
    const rates = ratesOf({ USD: { parallel: [15000, 15200] } });
    rates.USD!.parallel.source = 'س بي توداي';
    const history = appendRateHistory([], rates, NOW);
    expect(history[0].source).toBe('س بي توداي');
  });

  it('يعيد نفس المرجع عندما لا يوجد سعر صالح (لا اهتزاز لحالة React)', () => {
    const before: RatePoint[] = [point({ day: '2026-12-05' })];
    const after = appendRateHistory(before, ratesOf({ USD: { parallel: [0, 0] } }), NOW);
    expect(after).toBe(before);
  });

  it('يحدّث نقطة نفس اليوم في مكانها دون زيادة الطول', () => {
    const first = appendRateHistory([], ratesOf({ USD: { parallel: [15000, 15200] } }), NOW);
    expect(first).toHaveLength(1);

    const later = new Date(NOW.getTime() + 60 * 60 * 1000); // نفس اليوم، بعد ساعة
    const second = appendRateHistory(first, ratesOf({ USD: { parallel: [15500, 15700] } }), later);

    expect(second).toHaveLength(1);
    expect(second).not.toBe(first);
    expect(second[0].buy).toBe(15500);
    expect(second[0].sell).toBe(15700);
    expect(second[0].day).toBe(TODAY);
    expect(second[0].at).toBe(later.toISOString());
    // الأصل لم يُعدَّل (لا طفرة على مدخلات المنادي)
    expect(first[0].buy).toBe(15000);
  });

  it('يعيد نفس المرجع عند إعادة الإضافة بأسعار لم تتغير', () => {
    const rates = ratesOf({ USD: { parallel: [15000, 15200] } });
    const first = appendRateHistory([], rates, NOW);
    const again = appendRateHistory(first, rates, NOW);
    expect(again).toBe(first);
  });

  it('يضيف نقطة يوم جديد فوق السجل السابق', () => {
    const yesterday = [point({ day: '2026-12-05', buy: 14000, sell: 14200 })];
    const history = appendRateHistory(yesterday, ratesOf({ USD: { parallel: [15000, 15200] } }), NOW);
    expect(history).toHaveLength(2);
    expect(history[0].day).toBe('2026-12-05');
    expect(history[1].day).toBe(TODAY);
  });

  it('يبقي السجل مرتّباً تصاعدياً باليوم حتى مع نقطة مستقبلية', () => {
    const future = [point({ day: '2026-12-20', buy: 15500, sell: 15700 })];
    const history = appendRateHistory(future, ratesOf({ USD: { parallel: [15000, 15200] } }), NOW);
    expect(history.map((p) => p.day)).toEqual([TODAY, '2026-12-20']);
  });

  it('يقصّ السجل على أحدث MAX_RATE_POINTS نقطة', () => {
    const filled: RatePoint[] = [];
    for (let i = MAX_RATE_POINTS; i >= 1; i -= 1) {
      // أقدم نقطة أولاً حتى يبقى المصدر مرتّباً تصاعدياً
      filled.push(point({ day: dayOf(shift(NOW, -i)), buy: 1000 + i, sell: 1001 + i }));
    }
    expect(filled).toHaveLength(MAX_RATE_POINTS);

    const history = appendRateHistory(filled, ratesOf({ USD: { parallel: [15000, 15200] } }), NOW);

    expect(history).toHaveLength(MAX_RATE_POINTS);
    expect(history[history.length - 1].day).toBe(TODAY);
    // أقدم نقطة سقطت، والتي تليها صارت الأولى
    expect(history[0].day).toBe(filled[1].day);
    expect(history.some((p) => p.day === filled[0].day)).toBe(false);
  });
});

/* ============ rateSeries ============ */

describe('rateSeries', () => {
  const history: RatePoint[] = [
    point({ day: '2026-11-01', buy: 14000, sell: 14200 }), // قبل النافذة — يرحّل للأمام
    point({ day: '2026-11-20', buy: 14500, sell: 14700 }),
    point({ day: TODAY, buy: 15000, sell: 15200 }),
    point({ day: '2026-11-25', market: 'official', buy: 13000, sell: 13200 }), // سوق آخر
    point({ day: '2026-11-26', currency: 'EUR', buy: 16000, sell: 16300 }), // عملة أخرى
  ];

  it('يرحّل آخر سعر معروف على نافذة ٣٠ يوماً بنقاط متباعدة', () => {
    const series = rateSeries(history, 'USD', 'parallel', 30, NOW);

    expect(series).toHaveLength(30);
    expect(series[0]).toEqual({ day: '2026-11-07', buy: 14000, sell: 14200 });
    expect(series[12]).toEqual({ day: '2026-11-19', buy: 14000, sell: 14200 });
    expect(series[13]).toEqual({ day: '2026-11-20', buy: 14500, sell: 14700 });
    expect(series[28]).toEqual({ day: '2026-12-05', buy: 14500, sell: 14700 });
    expect(series[29]).toEqual({ day: TODAY, buy: 15000, sell: 15200 });
    // أيام النافذة متصاعدة ومتتالية بلا فجوات
    for (let i = 1; i < series.length; i += 1) {
      expect(series[i].day > series[i - 1].day).toBe(true);
    }
  });

  it('نافذة أقصر من السجل تأخذ آخر ٧ أيام فقط', () => {
    const series = rateSeries(history, 'USD', 'parallel', 7, NOW);
    expect(series).toHaveLength(7);
    expect(series[0].day).toBe('2026-11-30');
    expect(series[0].buy).toBe(14500);
    expect(series[6]).toEqual({ day: TODAY, buy: 15000, sell: 15200 });
  });

  it('يحذف الأيام قبل أول نقطة معروفة بدل تمديدها', () => {
    const sparse: RatePoint[] = [point({ day: '2026-12-03', buy: 14800, sell: 15000 })];
    const series = rateSeries(sparse, 'USD', 'parallel', 30, NOW);
    expect(series).toHaveLength(4);
    expect(series.map((p) => p.day)).toEqual(['2026-12-03', '2026-12-04', '2026-12-05', TODAY]);
    expect(series.every((p) => p.buy === 14800)).toBe(true);
  });

  it('تاريخ فارغ أو عملة بلا نقاط يعطي سلسلة فارغة', () => {
    expect(rateSeries([], 'USD', 'parallel', 30, NOW)).toEqual([]);
    // السوق الرسمي فيه نقطة واحدة (٢٥ تشرين الثاني) ترحّل حتى اليوم: ١٢ يوماً
    expect(rateSeries(history, 'USD', 'official', 30, NOW)).toHaveLength(12);
    expect(rateSeries(history, 'CNY', 'parallel', 30, NOW)).toEqual([]);
  });

  it('أيام صفرية أو سالبة تعطي سلسلة فارغة', () => {
    expect(rateSeries(history, 'USD', 'parallel', 0, NOW)).toEqual([]);
    expect(rateSeries(history, 'USD', 'parallel', -5, NOW)).toEqual([]);
  });
});

/* ============ seriesChangePct ============ */

describe('seriesChangePct', () => {
  it('يحسب نسبة الزيادة على سعر الشراء', () => {
    const series = [
      { day: '2026-12-04', buy: 100, sell: 100 },
      { day: '2026-12-05', buy: 110, sell: 95 },
    ];
    expect(seriesChangePct(series)).toBe(10);
    expect(seriesChangePct(series, 'sell')).toBe(-5);
  });

  it('يحسب الانخفاض حتى ما يقارب الصفر', () => {
    const series = [
      { day: '2026-12-04', buy: 100, sell: 100 },
      { day: '2026-12-05', buy: 1, sell: 0.5 },
    ];
    expect(seriesChangePct(series)).toBe(-99);
  });

  it('يقرّب النتيجة لخانة عشرية واحدة', () => {
    const series = [
      { day: '2026-12-04', buy: 3, sell: 3 },
      { day: '2026-12-05', buy: 4, sell: 4 },
    ];
    expect(seriesChangePct(series)).toBe(33.3);
  });

  it('نقطة واحدة أو قيمة أولى صفر تعطي null', () => {
    expect(seriesChangePct([{ day: '2026-12-05', buy: 15000, sell: 15200 }])).toBeNull();
    expect(seriesChangePct([])).toBeNull();
    expect(
      seriesChangePct([
        { day: '2026-12-04', buy: 0, sell: 0 },
        { day: '2026-12-05', buy: 15000, sell: 15200 },
      ])
    ).toBeNull();
  });
});

/* ============ latestRatePoint و hasRateChanged ============ */

describe('latestRatePoint', () => {
  it('يعيد undefined لسجل فارغ أو عملة غير موجودة', () => {
    expect(latestRatePoint([], 'USD', 'parallel')).toBeUndefined();
    expect(latestRatePoint([point({ day: '2026-12-05' })], 'EUR', 'parallel')).toBeUndefined();
    expect(latestRatePoint([point({ day: '2026-12-05' })], 'USD', 'official')).toBeUndefined();
  });

  it('يعيد صاحب أحدث يوم ويقدّم المتأخر في نفس اليوم', () => {
    const history: RatePoint[] = [
      point({ day: '2026-12-04', buy: 14000, sell: 14200 }),
      point({ day: '2026-12-05', buy: 14500, sell: 14700 }),
      point({ day: '2026-12-05', buy: 14600, sell: 14800 }),
      point({ day: '2026-12-06', market: 'official', buy: 13000, sell: 13200 }),
    ];
    expect(latestRatePoint(history, 'USD', 'parallel')?.buy).toBe(14600);
    expect(latestRatePoint(history, 'USD', 'official')?.buy).toBe(13000);
    expect(latestRatePoint(history, 'USD', 'parallel')?.day).toBe('2026-12-05');
  });
});

describe('hasRateChanged', () => {
  it('يعيد true عندما لا توجد نقطة سابقة', () => {
    expect(hasRateChanged([], 'USD', 'parallel', 15000, 15200)).toBe(true);
  });

  it('يعيد false عندما يطابق السعر آخر نقطة محفوظة', () => {
    const history: RatePoint[] = [point({ day: '2026-12-05', buy: 15000, sell: 15200 })];
    expect(hasRateChanged(history, 'USD', 'parallel', 15000, 15200)).toBe(false);
  });

  it('يعيد true عند تغيّر الشراء أو البيع', () => {
    const history: RatePoint[] = [point({ day: '2026-12-05', buy: 15000, sell: 15200 })];
    expect(hasRateChanged(history, 'USD', 'parallel', 15500, 15200)).toBe(true);
    expect(hasRateChanged(history, 'USD', 'parallel', 15000, 15700)).toBe(true);
  });
});

/* ============ النوافذ ============ */

describe('RATE_WINDOWS', () => {
  it('يعرض نافذتي ٧ و٣٠ يوماً فقط', () => {
    expect(RATE_WINDOWS).toEqual([7, 30]);
  });
});
