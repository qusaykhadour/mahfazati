import {
  CURRENCIES,
  amountToInput,
  convertMinor,
  formatMoney,
  formatNumber,
  fromSypMinor,
  normalizeDigits,
  numberToMinor,
  parseAmount,
  percent,
  rateQuote,
  toSypMinor,
} from '../money';
import type { Settings } from '../types';

const settings: Settings = {
  preferredMarket: 'official',
  rates: {
    USD: { official: { buy: 15000, sell: 15100 }, parallel: { buy: 16000, sell: 16100 } },
    EUR: { official: { buy: 16000, sell: 16100 } },
    TRY: {},
    CNY: {},
  },
} as unknown as Settings;

describe('normalizeDigits', () => {
  it('يحوّل الأرقام العربية والفارسية والفواصل', () => {
    expect(normalizeDigits('١٢٣٫٤٥')).toBe('123.45');
    expect(normalizeDigits('۱۲۳')).toBe('123');
    expect(normalizeDigits('1,234.5')).toBe('1234.5');
    expect(normalizeDigits('1٬234')).toBe('1234');
  });
});

describe('parseAmount / numberToMinor (أعداد صحيحة بالأصغر وحدة)', () => {
  it('rounds decimal ties once in minor units', () => {
    const fx = { ...settings, rates: { ...settings.rates, USD: { parallel: { buy: 29, sell: 29 }, official: { buy: 29, sell: 29 } } } };
    expect(convertMinor(50, 'USD', 'SYP', fx)).toBe(15);
    fx.rates.USD.official.buy = 50;
    expect(convertMinor(29, 'USD', 'SYP', fx)).toBe(15);
    expect(numberToMinor(1.005, 'USD')).toBe(101);
    expect(numberToMinor(-1.005, 'USD')).toBe(-101);
  });

  it('rejects excess input precision before rounding', () => {
    expect(parseAmount('1.005', 'USD')).toBe(0);
    expect(parseAmount('١٫٠', 'SYP')).toBe(0);
    expect(parseAmount('1.000', 'USD')).toBe(0);
  });

  it('يقرأ المبالغ بالعملات الصحيحة', () => {
    expect(parseAmount('12.5', 'USD')).toBe(1250);
    expect(parseAmount('١٢', 'SYP')).toBe(12); // SYP بدون كسور
    expect(parseAmount('0.001', 'USD')).toBe(0);
  });
  it('يقيّد الأرقام الخيالية بالسقف', () => {
    // 1e16 دولار × 100 = 1e18 فوق السقف → يُقيَّد بـ 1e15
    expect(parseAmount('1e16', 'USD')).toBe(1_000_000_000_000_000);
    // 1e12 يبقى تحت السقف: 1e12 × 100 = 1e14
    expect(parseAmount('1e12', 'USD')).toBe(100_000_000_000_000);
  });
  it('المدخلات الفارغة/اللانهاية → 0', () => {
    expect(parseAmount('', 'USD')).toBe(0);
    expect(parseAmount('.', 'USD')).toBe(0);
    expect(parseAmount('abc', 'USD')).toBe(0);
  });
  it('numberToMinor/amountToInput عكسان لبعضهما', () => {
    const cur = 'TRY';
    expect(amountToInput(numberToMinor(12.34, cur), cur)).toBe('12.34');
  });
});

describe('formatMoney / formatNumber / percent', () => {
  it('يطابق مخرجات مونتير الخيال والأرقام', () => {
    expect(formatMoney(125000, 'USD')).toBe('1,250.00 $');
    expect(formatMoney(1500, 'SYP', { hidden: true })).toBe('•••••');
    expect(formatMoney(500, 'USD', { sign: true })).toBe('+5.00 $');
    expect(formatNumber(125000, 'USD')).toBe('1,250.00');
  });
  it('percent مقيّد 0..100 وصفر على قسمة صفر', () => {
    expect(percent(50, 100)).toBe(50);
    expect(percent(150, 100)).toBe(100);
    expect(percent(10, 0)).toBe(0);
  });
  it('رموز العملات الخمس معرفة', () => {
    expect(Object.keys(CURRENCIES).sort()).toEqual(['CNY', 'EUR', 'SYP', 'TRY', 'USD']);
  });
});

describe('التحويل عبر الليرة', () => {
  it('SYP تبقى كما هي', () => {
    expect(toSypMinor(5000, 'SYP', settings)).toBe(5000);
    expect(fromSypMinor(5000, 'SYP', settings)).toBe(5000);
  });
  it('يستعمل السوق المعتد (الرسمي) ومبلغ USD 10', () => {
    // 10 USD بالأصغر وحدة = 1000 → (1000/100) × 15000 = 150,000 ل.س
    expect(toSypMinor(1000, 'USD', settings)).toBe(150_000);
  });
  it('لا يستبدل السوق المفضّل إذا غاب سعره', () => {
    expect(toSypMinor(100, 'TRY', settings)).toBeNull();
    const s: Settings = { ...settings, preferredMarket: 'parallel' };
    expect(toSypMinor(1000, 'USD', s)).toBe(160_000);
    expect(toSypMinor(100, 'EUR', s)).toBeNull();
    expect(fromSypMinor(16000, 'EUR', s)).toBeNull();
    expect(toSypMinor(100, 'EUR', s, 'official')).toBe(16000);
  });
  it('convertMinor ذهاباً وعودة عبر الليرة (بفقد تقريب ≤ وحدة واحدة)', () => {
    const usd = 1000; // 10 USD
    const eur = convertMinor(usd, 'USD', 'EUR', settings);
    expect(eur).toBeGreaterThan(0);
    if (eur === null) throw new Error('Missing EUR conversion');
    const back = convertMinor(eur, 'EUR', 'USD', settings);
    if (back === null) throw new Error('Missing USD conversion');
    expect(Math.abs(back - usd)).toBeLessThanOrEqual(1);
  });
  it('rateQuote: بلا سعر → صفر ومصدر غير متوفر', () => {
    const q = rateQuote(settings, 'TRY');
    expect(q).toEqual({ buy: 0, sell: 0, source: 'غير متوفر' });
  });
});
