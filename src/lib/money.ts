import type { AppliedRate, Currency, RateMarket, RateQuote, Settings } from './types';

export const CURRENCIES: Record<
  Currency,
  { decimals: number; symbol: string; label: string; short: string; flag: string }
> = {
  SYP: { decimals: 0, symbol: 'ل.س', label: 'ليرة سورية', short: 'ل.س', flag: 'ل.س' },
  TRY: { decimals: 2, symbol: '₺', label: 'ليرة تركية', short: 'ل.ت', flag: '🇹🇷' },
  USD: { decimals: 2, symbol: '$', label: 'دولار أمريكي', short: '$', flag: '🇺🇸' },
  EUR: { decimals: 2, symbol: '€', label: 'يورو', short: '€', flag: '🇪🇺' },
  CNY: { decimals: 2, symbol: '¥', label: 'يوان صيني', short: '¥', flag: '🇨🇳' },
};

/** أسماء واختصارات إنجليزية — تُستخدم عندما تكون لغة الواجهة الإنجليزية */
export const CURRENCY_LABELS_EN: Record<Currency, { label: string; short: string }> = {
  SYP: { label: 'Syrian Pound', short: 'SYP' },
  TRY: { label: 'Turkish Lira', short: 'TRY' },
  USD: { label: 'US Dollar', short: '$' },
  EUR: { label: 'Euro', short: '€' },
  CNY: { label: 'Chinese Yuan', short: '¥' },
};

export const CURRENCY_ORDER: Currency[] = ['SYP', 'USD', 'EUR', 'TRY', 'CNY'];

/** لغة عرض العملة الحالية — يضبطها I18nProvider عند تحميل اللغة أو تغييرها */
let moneyLocale: 'ar' | 'en' = 'ar';
export function setMoneyLocale(locale: 'ar' | 'en'): void {
  moneyLocale = locale;
}

/** اسم العملة بلغة الواجهة الحالية (أو اللغة الممرَّرة صراحة) */
export function currencyLabelOf(code: Currency, locale: 'ar' | 'en' = moneyLocale): string {
  return locale === 'en' ? CURRENCY_LABELS_EN[code].label : CURRENCIES[code].label;
}

/** اختصار العملة بلغة الواجهة الحالية — SYP/TRY تُعرض بالحروف اللاتينية في الإنجليزية */
export function currencyShortOf(code: Currency, locale: 'ar' | 'en' = moneyLocale): string {
  return locale === 'en' ? CURRENCY_LABELS_EN[code].short : CURRENCIES[code].short;
}

/** رمز العملة في المبالغ حسب اللغة (ل.س في العربية، SYP في الإنجليزية) */
export function currencySymbolOf(code: Currency, locale: 'ar' | 'en' = moneyLocale): string {
  return locale === 'en' ? CURRENCY_LABELS_EN[code].short : CURRENCIES[code].symbol;
}

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/**
 * محارف اتجاه/عرض صفرية العرض: علامات RTL/LTR التي تُدرجها لوحات المفاتيح العربية
 * أو النسخ من تطبيق آخر داخل الحقل. `Number()` يرفض النص الذي يحملها فيرجع `NaN`،
 * فيُرفض مبلغ صحيح برسالة «أدخل المبلغ» — وهذا عطل v3.9.2 الميداني في نموذج الدين
 * (`أدخل مبلغ الدين` مع 50,000 ظاهر في الحقل).
 */
const INVISIBLE_MARKS = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

/** يحوّل الأرقام العربية/الفارسية والفاصلة العربية إلى صيغة يقرأها Number */
export function normalizeDigits(input: string): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(INVISIBLE_MARKS, '')
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/٬/g, '')
    .replace(/,/g, '')
    .replace(/\s|\u00a0/g, '')
    .trim();
}

export function minorFactor(currency: Currency): number {
  return Math.pow(10, CURRENCIES[currency].decimals);
}

export function numberToMinor(value: number, currency: Currency): number {
  return Math.round(value * minorFactor(currency));
}

export function minorToNumber(minor: number, currency: Currency): number {
  return minor / minorFactor(currency);
}

/**
 * سقف المبلغ بأصغر وحدة (مليون مليار) — يمنع الأرقام الخيالية دون كسر الاستعمال العادي.
 * الرقم الوحيد المعتمد في هذه الوحدة: بوابة الكتابة الصارمة وكاشف الإدخال
 * كلاهما يشير إليه، فلا يتفرّع السقف إلى قيمتين.
 */
export const MAX_MONEY_MINOR = 1_000_000_000_000_000;

/**
 * الاسم القديم للسقف — يبقى مصدَّراً للتوافق الخلفي مع الوحدات التي تعرفه
 * (`storage.ts` تعرّف نفس القيمة محلياً). لا تغيّر القيمة إلا بمزامنة الاثنين.
 */
export const MAX_AMOUNT_MINOR = MAX_MONEY_MINOR;

/** أقصى طول نص يُظهره رمز الخطأ عند وصف قيمة مرفوضة */
const MAX_OFFENDING_TEXT = 40;

/**
 * وصف قصير ومعقّم للقيمة المرفوضة يصلح للوضع في رسالة خطأ/سجل:
 * بلا فواصل أسطر ولا محارف تحكم، وبطول محدود (لا يُفجّر السجل بكائن ضخم).
 */
function describeOffendingValue(value: unknown): string {
  let text: string;
  if (typeof value === 'string') {
    text = JSON.stringify(value.slice(0, MAX_OFFENDING_TEXT));
  } else if (typeof value === 'number') {
    text = String(value); // NaN / Infinity / -0 تظهر بأسمائها بلا لبس
  } else if (typeof value === 'bigint') {
    text = `${value.toString().slice(0, MAX_OFFENDING_TEXT)}n`;
  } else if (value === null) {
    text = 'null';
  } else if (Array.isArray(value)) {
    text = `array(${value.length})`;
  } else if (typeof value === 'object') {
    text = 'object';
  } else {
    text = typeof value; // undefined / symbol / boolean / function
  }
  return text.replace(/[\u0000-\u001F\u007F]/g, '?').slice(0, MAX_OFFENDING_TEXT + 2);
}

/**
 * حارس الكتابة الصارم للمبالغ: **يرمي ولا يُقيّد ولا يُصلح**.
 *
 * يقبل فقط عدداً صحيحاً آمناً `Number.isSafeInteger` داخل ±`MAX_MONEY_MINOR`.
 * السالب مقبول داخل السقف عمداً: الاسترجاعات (refunds) والأرصدة السالبة حالات
 * حقيقية في دفتر الحسابات، ورفضها يفسد الحساب؛ ما يرفضه الحارس هو الكسور
 * (`0.5` minor)، و`NaN`، و`Infinity`، و`bigint`، والنصوص، وما فوق السقف.
 *
 * يُستعمل في كل مسار كتابة مالي (حركة، رصيد افتتاحي، دفعة دين، هدف، موازنة).
 * `label` اسم الحقل يظهر في الرسالة كي يُعرف أي قيمة رُفضت بلا تخمين.
 */
export function assertMoneyMinor(value: unknown, label = 'amount'): number {
  const name = typeof label === 'string' && label.trim() ? label : 'amount';
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    Math.abs(value) > MAX_MONEY_MINOR
  ) {
    throw new RangeError(`money-invalid:${name}:${describeOffendingValue(value)}`);
  }
  return value;
}

/** سقف سعر الصرف اليدوي (ليرة لكل وحدة) */
export const MAX_RATE = 1_000_000_000;

/** يقرأ مبلغ مكتوب بيد المستخدم ويحوّله لأصغر وحدة (عدد صحيح، مقيّد بسقف أعلى) */
export function parseAmount(input: string, currency: Currency): number {
  const normalized = normalizeDigits(input);
  if (!normalized || normalized === '.' || normalized === '-') return 0;
  const value = Number(normalized);
  if (!Number.isFinite(value)) return 0;
  const minor = numberToMinor(value, currency);
  if (minor <= 0) return minor; // السالب يُقرأ كأنه سالب — النماذج ترفضه
  return Math.min(minor, MAX_AMOUNT_MINOR);
}

/** نص مناسب لحقل إدخال (بدون فواصل آلاف) */
export function amountToInput(minor: number, currency: Currency): string {
  if (!minor) return '';
  const factor = minorFactor(currency);
  const value = minor / factor;
  return String(Number(value.toFixed(CURRENCIES[currency].decimals)));
}

export function formatMoney(
  minor: number,
  currency: Currency,
  opts?: { sign?: boolean; hidden?: boolean }
): string {
  if (opts?.hidden) return '••••';
  const { decimals } = CURRENCIES[currency];
  const symbol = currencySymbolOf(currency);
  const value = minor / Math.pow(10, decimals);
  const body = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const negative = value < 0;
  const prefix = negative ? '-' : opts?.sign ? '+' : '';
  return `${prefix}${body} ${symbol}`;
}

/** مبلغ بدون رمز العملة — للاستخدام داخل جملة */
export function formatNumber(minor: number, currency: Currency): string {
  const { decimals } = CURRENCIES[currency];
  return (minor / Math.pow(10, decimals)).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function percent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((part / total) * 100)));
}

/** سعر عملة مقابل الليرة — الليرة نفسها سعرها 1/1 دائماً */
export function rateQuote(settings: Settings, currency: Currency, market?: RateMarket): RateQuote {
  if (currency === 'SYP') return { buy: 1, sell: 1, source: moneyLocale === 'en' ? 'official' : 'أصل' };
  const preferred = market ?? settings.preferredMarket;
  const entry = settings.rates[currency];
  const quote = entry?.[preferred];
  const fallback = entry?.parallel ?? entry?.official;
  if (quote && quote.buy > 0 && quote.sell > 0) return quote;
  if (fallback && fallback.buy > 0 && fallback.sell > 0) return fallback;
  // لا سعر معروف بعد — نتعامل كأن العملة تساوي ربع دولار تقديراً آمناً من التعطيل؟ لا: نرجع صفراً ونترك الشاشات تخفي
  return { buy: 0, sell: 0, source: moneyLocale === 'en' ? 'unavailable' : 'غير متوفر' };
}

/** كم ليرة (أصغر وحدة) تساوي مبلغاً بأي عملة — حسب السوق المعتد */
export function toSypMinor(
  amountMinor: number,
  currency: Currency,
  settings: Settings,
  market?: RateMarket
): number {
  if (currency === 'SYP') return amountMinor;
  const quote = rateQuote(settings, currency, market);
  if (!quote.buy) return 0;
  const value = amountMinor / minorFactor(currency);
  return Math.round(value * quote.buy);
}

/** كم يساوي مبلغ ليري (أصغر وحدة) بعملة أخرى — حسب السوق المعتد */
export function fromSypMinor(
  sypMinor: number,
  currency: Currency,
  settings: Settings,
  market?: RateMarket
): number {
  if (currency === 'SYP') return sypMinor;
  const quote = rateQuote(settings, currency, market);
  if (!quote.buy) return 0;
  const value = sypMinor / quote.buy;
  return Math.round(value * minorFactor(currency));
}

/** تحويل مباشر بين أي عملتين عبر الليرة (العملة الأساس) */
export function convertMinor(
  amountMinor: number,
  from: Currency,
  to: Currency,
  settings: Settings,
  market?: RateMarket
): number {
  if (from === to) return amountMinor;
  return fromSypMinor(toSypMinor(amountMinor, from, settings, market), to, settings, market);
}

/**
 * لقطة سعر مجمّدة لحظة تسجيل حركة — تحفظ القيمة التاريخية فلا تتغير عند تحديث الجدول.
 * ترجع undefined لليرة نفسها أو عندما لا يتوفر سعر صالح.
 */
export function snapshotRate(
  settings: Settings,
  currency: Currency,
  market?: RateMarket,
  now: Date = new Date()
): AppliedRate | undefined {
  if (currency === 'SYP') return undefined;
  const quote = rateQuote(settings, currency, market);
  if (!(quote.buy > 0) || !(quote.sell > 0)) return undefined;
  return {
    buy: quote.buy,
    sell: quote.sell,
    market: market ?? settings.preferredMarket,
    at: now.toISOString(),
  };
}

/** كم ليرة (أصغر وحدة) يساوي مبلغاً بلقطة سعر مجمّدة */
export function minorAtRate(amountMinor: number, currency: Currency, rate: AppliedRate): number {
  if (currency === 'SYP') return amountMinor;
  return Math.round((amountMinor / minorFactor(currency)) * rate.buy);
}
