import {
  RATE_STALE_MS,
  convertDirect,
  directRate,
  isStale,
  lastRateUpdate,
} from '../rates';
import { defaultDB } from '../storage';
import type { Currency, RateMarket, RateQuote, Settings } from '../types';

/** نقطة زمنية ثابتة — الاختبار يجب ألا يعتمد على ساعة الجهاز */
const NOW = new Date('2026-12-07T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;

function hoursAgo(hours: number): string {
  return new Date(NOW.getTime() - hours * HOUR).toISOString();
}

/** سعر واحد — الحقول الاختيارية تُضاف فقط عند تمريرها */
function quote(buy: number, sell: number, updatedAt?: string, manual?: boolean): RateQuote {
  const q: RateQuote = { buy, sell };
  if (updatedAt) q.updatedAt = updatedAt;
  if (manual) q.manual = true;
  return q;
}

/** إعدادات حقيقية من قاعدة البيانات الافتراضية مع جدول أسعار مُعدَّل */
function makeSettings(
  rates: Partial<Settings['rates']>,
  preferredMarket: RateMarket = 'parallel'
): Settings {
  const db = defaultDB();
  return { ...db.settings, preferredMarket, rates: { ...db.settings.rates, ...rates } };
}

/** جدول الاختبار الأساسي: دولار ١٥٠٠٠ (سودا) / ١٢٥٠٠ (رسمي)، يورو ١٦٠٠٠، ليرة تركية بلا سعر */
const SETTINGS = makeSettings({
  USD: {
    parallel: quote(15000, 15100, '2026-12-07T09:00:00.000Z'),
    official: quote(12500, 12600, '2026-12-01T08:00:00.000Z'),
  },
  EUR: {
    parallel: quote(16000, 16100, '2026-12-05T10:00:00.000Z'),
    official: quote(0, 0, undefined, true),
  },
  TRY: {
    parallel: quote(0, 0, undefined, true),
    official: quote(0, 0, undefined, true),
  },
});

describe('RATE_STALE_MS', () => {
  it('نافذة القِدَم ٢٤ ساعة بالضبط', () => {
    expect(RATE_STALE_MS).toBe(24 * 60 * 60 * 1000);
  });
});

describe('isStale', () => {
  it('سعر مفقود أو بلا وقت تحديث = قديم', () => {
    expect(isStale(undefined, NOW)).toBe(true);
    expect(isStale(null, NOW)).toBe(true);
    expect(isStale(quote(15000, 15100), NOW)).toBe(true);
    expect(isStale(quote(15000, 15100, 'ليست-تاريخاً'), NOW)).toBe(true);
  });

  it('حدود النافذة: ٢٣:٥٩ حديث و٢٤:٠١ قديم', () => {
    const fresh = quote(15000, 15100, hoursAgo(23 + 59 / 60));
    const old = quote(15000, 15100, hoursAgo(24 + 1 / 60));
    expect(isStale(fresh, NOW)).toBe(false);
    expect(isStale(old, NOW)).toBe(true);
  });

  it('يقبل نافذة مخصّصة (١٢ ساعة)', () => {
    const windowMs = 12 * HOUR;
    expect(isStale(quote(1, 1, hoursAgo(11.5)), NOW, windowMs)).toBe(false);
    expect(isStale(quote(1, 1, hoursAgo(12.5)), NOW, windowMs)).toBe(true);
  });

  it('سعر أحدث من now (ساعة جهاز متأخرة) لا يُعدّ قديماً', () => {
    const future = new Date(NOW.getTime() + HOUR).toISOString();
    expect(isStale(quote(1, 1, future), NOW)).toBe(false);
  });
});

describe('lastRateUpdate', () => {
  it('بلا أسعار → null', () => {
    expect(lastRateUpdate(defaultDB().settings)).toBeNull();
    const bare = makeSettings({ USD: { parallel: quote(0, 0), official: quote(0, 0) } });
    expect(lastRateUpdate(bare)).toBeNull();
  });

  it('يرجع أحدث وقت تحديث بين العملات النشطة بصيغة ISO', () => {
    // الأحدث هو الدولار السودا 2026-12-07T09:00Z، واليورو 2026-12-05
    expect(lastRateUpdate(SETTINGS)).toBe('2026-12-07T09:00:00.000Z');
  });

  it('يتجاهل الليرة حتى لو حملت وقت تحديث', () => {
    const withSyp = makeSettings({
      SYP: {
        parallel: quote(1, 1, '2026-12-07T11:30:00.000Z', true),
        official: quote(1, 1, '2026-12-07T11:30:00.000Z', true),
      },
      USD: { parallel: quote(15000, 15100, '2026-12-02T00:00:00.000Z'), official: quote(0, 0) },
    });
    expect(lastRateUpdate(withSyp)).toBe('2026-12-02T00:00:00.000Z');
  });
});

describe('directRate', () => {
  it('الليرة نفسها ١', () => {
    expect(directRate('SYP', 'SYP', SETTINGS)).toBe(1);
    expect(directRate('USD', 'USD', SETTINGS)).toBe(1);
  });

  it('دولار ↔ ليرة بسعر الشراء', () => {
    expect(directRate('USD', 'SYP', SETTINGS)).toBe(15000);
    expect(directRate('SYP', 'USD', SETTINGS)).toBeCloseTo(1 / 15000, 12);
  });

  it('دولار ↔ يورو عبر الليرة (نسبة واحدة لا مرحلتين)', () => {
    // 15000 / 16000 = 0.9375
    expect(directRate('USD', 'EUR', SETTINGS)).toBeCloseTo(0.9375, 12);
    expect(directRate('EUR', 'USD', SETTINGS)).toBeCloseTo(16000 / 15000, 12);
  });

  it('سعر ناقص → غير متوفر في أي اتجاه', () => {
    expect(directRate('TRY', 'SYP', SETTINGS)).toBeNull();
    expect(directRate('USD', 'TRY', SETTINGS)).toBeNull();
    expect(directRate('TRY', 'USD', SETTINGS)).toBeNull();
  });

  it('يحترم السوق الممرَّر صراحة', () => {
    expect(directRate('USD', 'SYP', SETTINGS, 'official')).toBe(12500);
    expect(directRate('USD', 'SYP', SETTINGS, 'parallel')).toBe(15000);
  });

  it('لا يستعير سعر اليورو الموازي عند غياب الرسمي', () => {
    const officialPref = makeSettings(SETTINGS.rates, 'official');
    expect(directRate('EUR', 'SYP', officialPref, 'official')).toBeNull();
    expect(directRate('EUR', 'SYP', officialPref)).toBeNull();
    expect(directRate('EUR', 'SYP', officialPref, 'parallel')).toBe(16000);
    expect(directRate('USD', 'EUR', officialPref)).toBeNull();
    expect(convertDirect(100, 'EUR', 'USD', officialPref)).toBeNull();
  });
});

describe('convertDirect — تقريب واحد فقط', () => {
  it('١٠ دولار بسعر ١٥٠٠٠ = ١٥٠٠٠٠ ليرة بالضبط', () => {
    // 10 USD = 1000 minor
    expect(convertDirect(1000, 'USD', 'SYP', SETTINGS)).toBe(150_000);
  });

  it('١٥٠٠٠٠ ليرة = ١٠ دولارات', () => {
    expect(convertDirect(150_000, 'SYP', 'USD', SETTINGS)).toBe(1000);
  });

  it('دولار ↔ يورو: ٩٣٧٫٥ سنت يورو → ٩٣٨ (تقريب واحد)', () => {
    // 1000 minor USD = 10 USD → 10 × 0.9375 = 9.375 EUR = 937.5 minor EUR
    expect(convertDirect(1000, 'USD', 'EUR', SETTINGS)).toBe(938);
    // رجوع: 9.38 EUR × (16000/15000) = 10.0053 USD → 1001 سنت (انحراف أقل من وحدة)
    expect(convertDirect(938, 'EUR', 'USD', SETTINGS)).toBe(1001);
  });

  it('يفصل غياب السعر عن المبلغ الصفري', () => {
    expect(convertDirect(1000, 'USD', 'TRY', SETTINGS)).toBeNull();
    expect(convertDirect(1000, 'TRY', 'SYP', SETTINGS)).toBeNull();
    expect(convertDirect(0, 'TRY', 'SYP', SETTINGS)).toBe(0);
  });

  it('نفس العملة: المبلغ كما هو (بلا تقريب)', () => {
    expect(convertDirect(1000, 'USD', 'USD', SETTINGS)).toBe(1000);
    expect(convertDirect(7, 'SYP', 'SYP', SETTINGS)).toBe(7);
  });

  it('مبلغ غير صالح → 0', () => {
    expect(convertDirect(Number.NaN, 'USD', 'SYP', SETTINGS)).toBe(0);
    expect(convertDirect(Number.POSITIVE_INFINITY, 'USD', 'SYP', SETTINGS)).toBe(0);
  });

  it('الانحراف عن الحساب العشري المثالي لا يتجاوز نصف وحدة صغرى', () => {
    const pairs: Array<[Currency, Currency]> = [
      ['USD', 'EUR'],
      ['EUR', 'USD'],
      ['USD', 'SYP'],
      ['SYP', 'USD'],
      ['EUR', 'SYP'],
      ['SYP', 'EUR'],
    ];
    const factors: Record<Currency, number> = { SYP: 1, USD: 100, EUR: 100, TRY: 100, CNY: 100 };
    const amounts = [1, 7, 24, 136, 456, 999, 1234, 12345, 987654];

    for (const [from, to] of pairs) {
      const ratio = directRate(from, to, SETTINGS);
      expect(ratio).toBeGreaterThan(0);
      if (ratio === null) throw new Error('Expected a quoted pair');
      for (const amount of amounts) {
        const ideal = (amount / factors[from]) * ratio * factors[to];
        const got = convertDirect(amount, from, to, SETTINGS);
        if (got === null) throw new Error('Expected a priced conversion');
        // تقريب واحد = خطأ أقصى نصف وحدة صغرى (مع هامش تذبذب الفاصلة العائمة)
        expect(Math.abs(got - ideal)).toBeLessThanOrEqual(0.5001);
        // الشرط الأدنى المطلوب: لا يتجاوز وحدة صغرى واحدة
        expect(Math.abs(got - ideal)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('لا يستعمل سعر البيع بدل الشراء', () => {
    // 1000 minor USD بسعر البيع 15100 = 151000، وبسعر الشراء = 150000
    expect(convertDirect(1000, 'USD', 'SYP', SETTINGS)).toBe(150_000);
    const sellOnly = makeSettings({
      USD: {
        parallel: quote(0, 15100, '2026-12-07T09:00:00.000Z'),
        official: quote(0, 0),
      },
    });
    expect(convertDirect(1000, 'USD', 'SYP', sellOnly)).toBeNull();
  });
});
