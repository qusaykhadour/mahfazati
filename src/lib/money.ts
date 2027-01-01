import type { AppliedRate, Currency, RateMarket, RateQuote, Settings } from './types';
import { HIDDEN_AMOUNT } from './privacy';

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

export function safeMinor(value: number): number {
  if (!Number.isSafeInteger(value)) throw new RangeError('money-unsafe-integer');
  return value;
}

export function addMinor(a: number, b: number): number {
  return safeMinor(safeMinor(a) + safeMinor(b));
}

/** Totals without a partial-price indicator must be fully priced. */
export function addPricedMinor(a: number | null, b: number | null): number | null {
  return a === null || b === null ? null : addMinor(a, b);
}

// Parse the decimal representation, including scientific notation, without multiplying floats.
function decimalParts(text: string): [bigint, number] | null {
  if (text.length > 350 || !Number.isFinite(Number(text))) return null;
  const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);
  if (!match || !(match[2] || match[3])) return null;
  const fraction = match[3] ?? '';
  const exponent = Number(match[4] ?? 0);
  if (Math.abs(exponent) > 324) return null;
  return [BigInt(match[1] + match[2] + fraction), fraction.length - exponent];
}

export function decimalRatio(value: number): [bigint, bigint] {
  if (Number.isSafeInteger(value)) return [BigInt(value), 1n];
  const parts = decimalParts(String(value));
  if (!parts) throw new RangeError('money-invalid-decimal');
  const [digits, scale] = parts;
  return scale < 0 ? [digits * 10n ** BigInt(-scale), 1n] : [digits, 10n ** BigInt(scale)];
}

function roundHalfUpBigInt(n: bigint, d: bigint): bigint {
  const magnitude = ((n < 0n ? -n : n) + d / 2n) / d;
  return n < 0n ? -magnitude : magnitude;
}

function roundHalfUp(n: bigint, d: bigint): number {
  return safeMinor(Number(roundHalfUpBigInt(n, d)));
}

export function numberToMinor(value: number, currency: Currency): number {
  const [n, d] = decimalRatio(value);
  return roundHalfUp(n * BigInt(minorFactor(currency)), d);
}

function atRates(amount: bigint, from: Currency, to: Currency, buy: number, target: number): bigint {
  const [n, d] = decimalRatio(buy);
  const [tn, td] = decimalRatio(target);
  return roundHalfUpBigInt(
    amount * n * td * BigInt(minorFactor(to)),
    d * tn * BigInt(minorFactor(from))
  );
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
  // Intentional sanitization: keep rejected values single-line and log-safe.
  // eslint-disable-next-line no-control-regex -- the control range is the security boundary being removed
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
  const parts = decimalParts(normalizeDigits(input));
  if (!parts) return 0;
  const [digits, scale] = parts;
  const shift = CURRENCIES[currency].decimals - scale;
  if (shift < 0) return 0;
  const minor = digits * 10n ** BigInt(shift);
  const cap = BigInt(MAX_AMOUNT_MINOR);
  return Number(minor > cap ? cap : minor < -cap ? -cap : minor);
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
  const parts = moneyParts(minor, currency, opts);
  if (parts.hidden) return HIDDEN_AMOUNT;
  return `${parts.body} ${parts.symbol}`;
}

/**
 * أجزاء مبلغ منسّق — أساسٌ واحد لكل صيغ العرض في التطبيق.
 *
 * السبب (v4.0.0 / Phase 4A-1): كانت كل شاشة تُركّب المبلغ بنفسها، فظهرت صيغ
 * متعارضة (رمز قبل الرقم في موضع، بعده في موضع آخر، ورمزان معاً في الحبّات).
 * الصيغة المنطقية واحدة هنا، والمستهلكون يختارون الغلاف الاتجاهي فقط:
 *   - `formatMoney` للنصّ الخام (تصدير CSV/PDF وتخزين): `body` ثم مسافة ثم `symbol`.
 *   - `moneyText` للعرض في الواجهة: يضيف عزل اتجاه (LRI…PDI) كما سيأتي.
 */
export interface MoneyParts {
/** هل المبلغ مقنّع (`•••••`)؟ عندها لا معنى للأجزاء الأخرى */
  hidden: boolean;
  /** الرقم بالأرقام اللاتينية مع الإشارة إن طُلبت (بلا رمز عملة) */
  body: string;
  /** رمز العملة بلغة العرض الحالية */
  symbol: string;
  /** هل الرمز كلمة بحروف عربية (ل.س)؟ — يحدّد اتجاه التركيب في `moneyText` */
  arabicSymbol: boolean;
  /** هل الرمز رمز نقدي لاتيني ($ € ¥ ₺) لا كود ولا كلمة عربية؟ */
  symbolSign: boolean;
}

export function moneyParts(
  minor: number,
  currency: Currency,
  opts?: { sign?: boolean; hidden?: boolean; locale?: 'ar' | 'en' }
): MoneyParts {
  const symbol = currencySymbolOf(currency, opts?.locale ?? moneyLocale);
  const arabicSymbol = /[\u0600-\u06FF]/.test(symbol);
  const symbolSign = !arabicSymbol && !/^[A-Za-z]/.test(symbol);
  if (opts?.hidden) return { hidden: true, body: '', symbol, arabicSymbol, symbolSign };
  const { decimals } = CURRENCIES[currency];
  const value = minor / Math.pow(10, decimals);
  const digits = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const negative = value < 0;
  const prefix = negative ? '-' : opts?.sign ? '+' : '';
  return { hidden: false, body: `${prefix}${digits}`, symbol, arabicSymbol, symbolSign };
}

/** حدود عزل ثنائي الاتجاه: LRI…PDI — كتلةٌ واحدة لا يعيد bidi ترتيبها */
const LRI = '\u2066';
const PDI = '\u2069';

/**
 * مسافة غير قابلة للكسر (U+00A0) بين الرقم ورمز العملة العربية.
 * v4.6.0 / M4: تمنع التصاق «0» بـ«ل.س» في الوزن العريض، ولا تسمح لكسر
 * المبلغ على سطرين بين الرقم ورمزه. لا تُستخدم في `formatMoney` الخام للتصدير.
 */
export const MONEY_NBSP = '\u00A0';

/**
 * 🔷 v4.0.0 / Phase 4A-4 — عزل كتلة بصيغة LTR.
 *
 * يُستعمل لأي تركيب عربي مختلط (شهر + سنة، نسبة مئوية، كود لاتيني) كي يُرسم
 * **بترتيبه المكتوب** بلا تدخّل محرّك bidi في المتصفح. لا يعتمد على العزل وحده:
 * النصّ نفسه يُكتب دائماً بالترتيب البصري المطلوب (الرقم أولاً ثم مسافة صريحة).
 */
export function isolateLtr(text: string): string {
  return `${LRI}${text}${PDI}`;
}

const ENGLISH_COUNT_NOUNS: ReadonlyArray<readonly [string, string]> = [
  ['account', 'accounts'],
  ['person', 'people'],
  ['transaction', 'transactions'],
  ['goal', 'goals'],
  ['category', 'categories'],
];

function countUnit(count: number, unit: string, locale: 'ar' | 'en'): string {
  const word = typeof unit === 'string' ? unit.trim() : '';
  if (locale !== 'en') return word;
  const forms = ENGLISH_COUNT_NOUNS.find(([one, many]) => word === one || word === many);
  return forms ? forms[count === 1 ? 0 : 1] : word;
}

/**
 * عدّاد عربي موحّد: رقم + **مسافة صريحة** + الكلمة، داخل عزل LTR.
 *
 * العطل الميداني (4A-4): `{n} حساب` كانت تُرسم «حساب 0» أو «0حساب» حسب سياق
 * السطر، لأن الأرقام في فقرة عربية تُعاد ترتيبها حول الكلمة. الدالة تضمن الشكل
 * `0 حساب` · `13 تصنيفاً` في كل شاشة بلا استثناء، وبلا أي محرف غير مرئي في الكتلوج.
 */
export function countLabel(
  count: number,
  unit: string,
  locale: 'ar' | 'en' = moneyLocale
): string {
  const safe = Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0;
  const word = countUnit(safe, unit, locale);
  const text = word ? `${safe} ${word}` : String(safe);
  return locale === 'en' ? text : isolateLtr(text);
}

/**
 * 💱 v4.0.0 / Phase 4A-1 — صيغة العرض الاتجاهية للمبلغ (للواجهة فقط).
 *
 * العطل الميداني: في نصّ عربي (writingDirection: rtl) كان المبلغ `0 ل.س` يظهر
 * معكوساً `ل.س 0` لأن محرّك bidi يعيد ترتيب الأرقام (مستوى LTR) حول الكلمة
 * العربية، وكذلك `≈ $0.00` كان ينقلب. الحلّ: تُبنى الكتلة كوحدة معزولة ثم
 * تُغلَّف بـLRI…PDI، فتُعرض حرفياً كما كُتبت بلا تدخّل السياق العربي حولها.
 *
 * قاعدة التركيب (واحدة في كل الشاشات — 🔷 4A-4: **الرقم أولاً ثم مسافة صريحة ثم
 * رمز العملة**، ولا يُعتمد على ترتيب bidi الداخلي):
 *  - رمز عربي (ل.س): `0\u00A0ل.س` · `125,000\u00A0ل.س` · `+125,000\u00A0ل.س`
 *  - رمز نقدي لاتيني ($ € ¥ ₺): يُكتب قبل الرقم بلا مسافة ⇒ `$0.00`
 *  - كود لاتيني (SYP في الإنجليزية): يُكتب بعد الرقم بمسافة ⇒ `0 SYP`
 *  - وضع الإخفاء: `••••` وحده بلا أي رمز عملة (لا تسريب للعملة أيضاً)
 *
 * لا تُستخدم هذه الدالة في CSV/PDF: النصّ الخام هناك يبقى `formatMoney` كي
 * يُقرأ كمحتوى بيانات، والمحارف غير المرئية لا تدخل ملفاً منسّقاً.
 */
export function moneyText(
  minor: number,
  currency: Currency,
  opts?: {
    sign?: boolean;
    hidden?: boolean;
    locale?: 'ar' | 'en';
    /**
     * إشارة حركة صريحة (+ دخل / − مصروف) تُلصق بالرقم **داخل** العزل، فلا تقفز
     * إلى طرف السطر بعيداً عن المبلغ. لا تُستخدم لقيمة سالبة أصلاً (السالب يحمل -).
     */
    forceSign?: '+' | '-';
    /** بادئة داخل العزل نفسه (مثل `≈ `) فتبقى ملتصقة بالكتلة ولا ينقلها bidi */
    prefix?: string;
  }
): string {
  const parts = moneyParts(minor, currency, opts);
  const lead = opts?.prefix ?? '';
  if (parts.hidden) return `${lead}${HIDDEN_AMOUNT}`;
  /** الرقم بلا إشارة — الإشارة تُضاف مرة واحدة في التركيب أدناه */
  const absDigits = parts.body.replace(/^[-+]/, '');
  /** الإشارة الفعلية: السالب أولاً، ثم الإشارة الصريحة، ثم `sign` الاختياري */
  const negative = parts.body.startsWith('-');
  const sign = negative ? '-' : (opts?.forceSign ?? (opts?.sign ? '+' : ''));
  const inner = parts.arabicSymbol
    // 🔷 4A-4: الرقم أولاً ثم مسافة صريحة ثم الرمز ⇒ يُرسم «1,250 ل.س» دائماً،
    // ولا يُعتمد على قلب bidi للكتلة كي يظهر الترتيب الصحيح.
    // v4.6.0 / M4: NBSP غير قابل للكسر بين الرقم والرمز العربي داخل العزل.
    ? `${sign}${absDigits}${MONEY_NBSP}${parts.symbol}`
    : parts.symbolSign
      // رمز نقدي لاتيني يُكتب قبل الرقم بلا مسافة ⇒ «-$1,250.00»
      ? `${sign}${parts.symbol}${absDigits}`
      // كود لاتيني (SYP) يُكتب بعد الرقم بمسافة ⇒ «1,250.00 SYP»
      : `${sign}${absDigits} ${parts.symbol}`;
  return `${LRI}${lead}${inner}${PDI}`;
}

/** مبلغ بدون رمز العملة — للاستخدام داخل جملة */
export function formatNumber(minor: number, currency: Currency): string {
  const { decimals } = CURRENCIES[currency];
  return (minor / Math.pow(10, decimals)).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * 🧩 v4.0.0 / Phase 4B-1 — أجزاء المبلغ **لرسم مكوّنَين منفصلين** (`MoneyText`).
 *
 * لماذا: الدستور يمنع الاعتماد على محارف العزل `U+2066/U+2069` وحدها، لأن Chrome
 * يعيد ترتيب الكتلة رغمها في بعض السياقات. الحلّ الفيزيائي: رقمٌ في `<Text>` ورمزٌ
 * في `<Text>` آخر داخل `<View>` صفّي، فيضمن Flexbox ترتيبهما بلا أي محرف خفي.
 *
 * العقد الفيزيائي (نفس النتيجة البصرية في العربية لكل الأنواع):
 *   - `ل.س`:  الرقم يميناً والرمز يساره ⇒ يُقرأ «0 ل.س» صحيحاً.
 *   - `$`:    الرمز يسار الرقم (كما في `$0.00`) — نفس الموضع الفيزيائي أعلاه.
 *   - `SYP` (إنجليزية): الرقم يساراً ثم الكود يمينه ⇒ «0 SYP».
 * لذلك يكفي في العربية ترتيب `[number, symbol]` مع `row-reverse` دائماً.
 */
export interface MoneySplitParts {
  /** هل المبلغ مقنّع؟ عندها لا يُرسم رمزٌ ولا رقم */
  hidden: boolean;
  /** الرقم مع الإشارة والبادئة (`+125,000` · `≈1,250.00`) */
  number: string;
  /** رمز العملة وحده (`ل.س` · `$` · `SYP`) */
  symbol: string;
  /** الرمز النقدي اللاتيني يُرسم **قبل** الرقم في اللغات اللاتينية فقط */
  symbolFirst: boolean;
}

export function moneyTextParts(
  minor: number,
  currency: Currency,
  opts?: {
    sign?: boolean;
    hidden?: boolean;
    locale?: 'ar' | 'en';
    forceSign?: '+' | '-';
    prefix?: string;
  }
): MoneySplitParts {
  const parts = moneyParts(minor, currency, opts);
  if (parts.hidden) return { hidden: true, number: '', symbol: '', symbolFirst: false };
  const absDigits = parts.body.replace(/^[-+]/, '');
  const negative = parts.body.startsWith('-');
  const sign = negative ? '-' : (opts?.forceSign ?? (opts?.sign ? '+' : ''));
  return {
    hidden: false,
    number: `${opts?.prefix ?? ''}${sign}${absDigits}`,
    symbol: parts.symbol,
    symbolFirst: parts.symbolSign,
  };
}

export interface MoneyDisplayParts extends MoneySplitParts {
  /**
   * الفاصل غير القابل للكسر بين الرقم والرمز العربي. يُرسم عقدة نصية مستقلة
   * في `MoneyText`؛ فارغ للرموز اللاتينية وللوضع المخفي.
   */
  separator: string;
}

/**
 * v4.6.0 / M4 — أجزاء `MoneyText` المرسومة كعقدتين منفصلتين مع عزل اتجاه لكلٍّ:
 * الرقم داخل LRI…PDI والرمز داخل LRI…PDI، وبينهما U+00A0 لرمز عربي.
 * العزل المزدوج يمنع محرّك bidi من ضمّ «0» إلى «ل.س» في الخط العريض على الويب
 * وأندرويد، والفاصل غير القابل للكسر يحفظ فراغاً حقيقياً بين الكتلتين.
 * لا تغيير على `moneyTextParts` أو على النصّ الخام للتصدير (`formatMoney`).
 */
export function moneyDisplayParts(parts: MoneySplitParts): MoneyDisplayParts {
  if (parts.hidden) {
    return { hidden: true, number: '', symbol: '', symbolFirst: false, separator: '' };
  }
  const arabicSymbol = /[\u0600-\u06FF]/.test(parts.symbol);
  return {
    hidden: false,
    number: `${LRI}${parts.number}${PDI}`,
    symbol: `${LRI}${parts.symbol}${PDI}`,
    separator: arabicSymbol && !parts.symbolFirst ? MONEY_NBSP : '',
    symbolFirst: parts.symbolFirst,
  };
}

/**
 * 🔢 v4.0.0 / Phase 4B-1 — أجزاء العدّاد العربي للرسم بمكوّنين منفصلين.
 *
 * يضمن بالفيزياء (`Flexbox`) أن يظهر `0 حساب` · `0 حركة` · `13 تصنيفاً`
 * بترتيب صحيح في كل شاشة، بدل الاعتماد على عزل `LRI…PDI` وحده.
 */
export interface CountSplitParts {
  /** الرقم وحده */
  number: string;
  /** الكلمة وحدها (`حساب` · `حركة` · `تصنيفاً`) */
  unit: string;
}

export function countTextParts(count: number, unit: string, locale: 'ar' | 'en' = moneyLocale): CountSplitParts {
  const safe = Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0;
  const word = countUnit(safe, unit, locale);
  return { number: String(safe), unit: word };
}

export function percent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((part / total) * 100)));
}

function isPositiveRate(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function validRateQuote(quote: RateQuote | undefined): quote is RateQuote {
  return !!quote && isPositiveRate(quote.buy) && isPositiveRate(quote.sell);
}

/** سعر عملة مقابل الليرة — الليرة نفسها سعرها 1/1 دائماً */
export function rateQuote(settings: Settings, currency: Currency, market?: RateMarket): RateQuote {
  if (currency === 'SYP') return { buy: 1, sell: 1, source: moneyLocale === 'en' ? 'official' : 'أصل' };
  const quote = settings.rates[currency]?.[market ?? settings.preferredMarket];
  if (validRateQuote(quote)) return quote;
  // The empty quote is a lookup sentinel, never a price or a converted amount.
  return { buy: 0, sell: 0, source: moneyLocale === 'en' ? 'unavailable' : 'غير متوفر' };
}

/** كم ليرة (أصغر وحدة) تساوي مبلغاً بأي عملة — حسب السوق المعتد */
export function toSypMinor(
  amountMinor: number,
  currency: Currency,
  settings: Settings,
  market?: RateMarket
): number | null {
  return convertMinor(amountMinor, currency, 'SYP', settings, market);
}

/** كم يساوي مبلغ ليري (أصغر وحدة) بعملة أخرى — حسب السوق المعتد */
export function fromSypMinor(
  sypMinor: number,
  currency: Currency,
  settings: Settings,
  market?: RateMarket
): number | null {
  return convertMinor(sypMinor, 'SYP', currency, settings, market);
}

type ConversionQuotes = { sourceBuy: number; targetBuy: number };

/** Value an integer bucket without narrowing it; null means no usable conversion quote. */
export function convertBigMinor(
  amount: bigint, from: Currency, to: Currency, pricing: Settings | ConversionQuotes, market?: RateMarket
): bigint | null {
  if (amount === 0n || from === to) return amount;
  const source = 'sourceBuy' in pricing ? pricing.sourceBuy : rateQuote(pricing, from, market).buy;
  const target = 'targetBuy' in pricing ? pricing.targetBuy : rateQuote(pricing, to, market).buy;
  if (!isPositiveRate(source) || !isPositiveRate(target)) return null;
  return atRates(amount, from, to, source, target);
}

/** Preserve unpriced amounts through conversion; a genuine or rounded zero is still a number. */
export function tryConvertMinor(
  amountMinor: number,
  from: Currency,
  to: Currency,
  pricing: Settings | ConversionQuotes,
  market?: RateMarket
): number | null {
  const converted = convertBigMinor(BigInt(safeMinor(amountMinor)), from, to, pricing, market);
  return converted === null ? null : safeMinor(Number(converted));
}

/** Both entry points preserve the distinction between unavailable and zero. */
export const convertMinor = tryConvertMinor;

/** A zero-only bucket cannot make a missing foreign amount look like a priced subtotal. */
export class PricedTotal {
  private sum = 0;
  private priced = false;
  private readonly missing = new Set<Currency>();

  add(currency: Currency, nativeMinor: number, converted: number | null): void {
    if (converted === null) {
      this.missing.add(currency);
      return;
    }
    this.sum = addMinor(this.sum, converted);
    if (nativeMinor !== 0) this.priced = true;
  }

  get value(): number | null { return this.missing.size && !this.priced ? null : this.sum; }
  get missingCurrencies(): Currency[] { return CURRENCY_ORDER.filter(code => this.missing.has(code)); }
  get isPartialTotal(): boolean { return this.missing.size > 0; }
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
export function minorAtRate(amountMinor: number, currency: Currency, rate: AppliedRate): number | null {
  return convertMinor(amountMinor, currency, 'SYP', { sourceBuy: rate.buy, targetBuy: 1 });
}
