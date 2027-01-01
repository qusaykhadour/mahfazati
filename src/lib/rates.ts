import { acceptsResponseURL } from './response-origin';
import type { Currency, RateMarket, RatePoint, RateQuote, Settings } from './types';
import { CURRENCY_ORDER, convertMinor, rateQuote } from './money';

const PAGE_URL = 'https://sp-today.com/';
const PARALLEL_SOURCE = 'sp-today.com';
const PREVIOUS_PARALLEL_SOURCE = 'س بي توداي · السوق الموازي';
const OLD_SYP_PER_NEW_SYP = 100;
/** CNY may be parsed if present, but is not a reliable automatic feed. */
export const AUTO_RATE_CURRENCIES = ['USD', 'EUR', 'TRY'] as const;
const PARSED_RATE_CURRENCIES: readonly Currency[] = [...AUTO_RATE_CURRENCIES, 'CNY'];

function inQuoteRange({ buy, sell }: Pick<RateQuote, 'buy' | 'sell'>, min: number, limit: number): boolean {
  return Number.isFinite(buy) && Number.isFinite(sell) && buy > 0 && buy >= min && sell >= buy && sell < limit;
}

function isMajorPair(code: Currency): boolean {
  return code === 'USD' || code === 'EUR';
}

function isDirectAutoQuote(code: Currency, quote: Pick<RateQuote, 'buy' | 'sell'>): boolean {
  return isMajorPair(code) ? inQuoteRange(quote, 50, 1000) : inQuoteRange(quote, 0, 100);
}

function isLegacyAutoQuote(code: Currency, quote: Pick<RateQuote, 'buy' | 'sell'>): boolean {
  if (isMajorPair(code)) return inQuoteRange(quote, 5000, 100000);
  return code === 'TRY' && inQuoteRange(quote, 100, 10000);
}

export function isLegacyProviderQuote(code: Currency, quote?: RateQuote): boolean {
  return !!quote && !quote.manual &&
    (quote.source === PARALLEL_SOURCE || quote.source === PREVIOUS_PARALLEL_SOURCE) &&
    isLegacyAutoQuote(code, quote);
}

/* ================== منافذ التخزين (Ports) ================== */

/**
 * فلتر سجل الأسعار — نفس شكل الاستعلام الذي تحتاجه الشاشات (عملة/سوق/نافذة أيام).
 * العملات والتواريخ كلها قابلة للتركيب: أي حقل غائب يعني «بلا قيد».
 */
export interface RateHistoryFilter {
  currency?: Currency;
  market?: RateMarket;
  /** أول يوم مشمول YYYY-MM-DD (محلي) */
  fromDay?: string;
  /** آخر يوم مشمول YYYY-MM-DD (محلي) */
  toDay?: string;
}

/**
 * منفذ سجل الأسعار — الواجهة الوحيدة التي يعرفها هذا الملف عن طبقة التخزين.
 *
 * التنفيذ الحقيقي (SQLite في v3.5.0) يعيش في `src/db/repositories.ts` ويسجّل نفسه عبر
 * `setRateHistoryStore` (بهذا الشكل) أو `setRateHistoryAdapter` (بشكل `ExchangeRateAdapter`).
 * **هذا الملف لا يستورد `src/db` إطلاقاً**، والشكل هنا مطابق حرفياً للعقد في
 * `docs/08-sqlite-architecture.md` (القسم ٤) كي يتركّب التنفيذ بلا محوّل.
 */
export interface RateHistoryStore {
  /** إضافة نقطة كما هي (قد تكرّر اليوم نفسه) */
  append(spaceId: string, point: RatePoint): Promise<void>;
  /** إضافة/تحديث نقطة واحدة لكل (يوم، عملة، سوق) — المسار الذي يستعمله الجلب الدوري */
  upsertDaily(spaceId: string, point: RatePoint): Promise<void>;
  /** قراءة السجل بترتيب زمني تصاعدي مع فلتر اختياري */
  list(spaceId: string, filter?: RateHistoryFilter): Promise<RatePoint[]>;
}

/**
 * المنفذ الكامل الذي يستبدل طبقة الإعدادات والسجل معاً في بناء SQLite
 * (يطابق `ExchangeRateAdapter` في خطة v3.5.0 دون أن يستوردها).
 */
export interface ExchangeRateAdapter {
  getSettings(spaceId: string): Promise<Settings>;
  updateSettings(spaceId: string, patch: Partial<Settings>): Promise<void>;
  appendRatePoint(spaceId: string, point: RatePoint): Promise<void>;
  upsertDailyRatePoint(spaceId: string, point: RatePoint): Promise<void>;
  getRateHistory(spaceId: string, filter?: RateHistoryFilter): Promise<RatePoint[]>;
}

let rateHistoryStore: RateHistoryStore | null = null;
let rateHistoryAdapter: ExchangeRateAdapter | null = null;
/**
 * المساحة النشطة التي تُنسب إليها النقاط المحفوظة. لا شيء يُحفظ قبل ضبطها:
 * مساحة مجهولة = لا نقطة (أفضل من نقطة في المساحة الخطأ).
 */
let rateHistorySpaceId: string | null = null;

/**
 * يسجّل منفذ سجل الأسعار أو يلغيه بـ`null`.
 * التمرير `null` يُعيد الملف إلى وضع «بلا حفظ» (الحالة الافتراضية في الاختبارات).
 */
export function setRateHistoryStore(store: RateHistoryStore | null): void {
  rateHistoryStore = store ?? null;
}

export function getRateHistoryStore(): RateHistoryStore | null {
  return rateHistoryStore;
}

/**
 * يسجّل ملاءماً كاملاً (`ExchangeRateAdapter`) بدل المنفذ الضيق.
 *
 * السبب العملي: تنفيذ SQLite في `src/db/repositories.ts` يقدّم `ExchangeRateAdapter`
 * (بـ`upsertDailyRatePoint`) لا `RateHistoryStore`. هذه الدالة تسمح له بالتسجيل كما هو
 * بلا محوّل ولا تحويل نوع، وهذا الملف يبقى بلا استيراد لـ`src/db`.
 * آخر ما يُسجَّل (منفذ أو ملاءم) هو المستعمل، ولا يُخلط بينهما.
 */
export function setRateHistoryAdapter(adapter: ExchangeRateAdapter | null): void {
  rateHistoryAdapter = adapter ?? null;
}

export function getRateHistoryAdapter(): ExchangeRateAdapter | null {
  return rateHistoryAdapter;
}

/** يضبط المساحة التي تُكتب فيها النقاط، أو `null` لإيقاف الحفظ */
export function setRateHistorySpace(spaceId: string | null): void {
  rateHistorySpaceId = spaceId ?? null;
}

export function getRateHistorySpace(): string | null {
  return rateHistorySpaceId;
}

/* ================== نقل الشبكة (قابل للحقن) ================== */

/** التوقيع الوحيد الذي يحتاجه هذا الملف من الشبكة — لا أكثر */
export type RatesFetch = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * `null` = استعمل `globalThis.fetch` **وقت النداء** لا وقت تحميل الوحدة.
 *
 * هذا مقصود: لا أثر جانبي عند الاستيراد، واختبار الوحدة يستطيع استبدال الشبكة بلا
 * تسجيل وحدات (module registry) ولا اتصال حقيقي.
 */
let ratesFetchImpl: RatesFetch | null = null;

/** يحقن دالة جلب بديلة (اختبار أو منصة بلا `fetch`)، و`null` يعيد الافتراضي */
export function setRateFetchImpl(fn: RatesFetch | null): void {
  ratesFetchImpl = typeof fn === 'function' ? fn : null;
}

export function getRateFetchImpl(): RatesFetch | null {
  return ratesFetchImpl;
}

/** يحلّ دالة الجلب وقت النداء، ويرمي إن كانت المنصة بلا `fetch` إطلاقاً */
function resolveFetch(): RatesFetch {
  if (ratesFetchImpl) return ratesFetchImpl;
  const globalScope = globalThis as { fetch?: RatesFetch };
  if (typeof globalScope?.fetch !== 'function') {
    throw new Error('rates-fetch-unavailable');
  }
  // نستدعي الخاصية عبر النطاق كي لا نفقد مستقبِل الاستدعاء (Illegal invocation)
  return (input, init) => globalScope.fetch!(input, init);
}


/**
 * صفحة س بي توداي الرئيسية تحمل بيانات السوق السودا (الموازي) داخل حمولة React Server
 * Components: مصفوفة «rates» فيها عنصر لكل عملة بصيغة:
 *   "code":"USD" ... "cities":{"damascus":{"buy":159,"sell":159.5, ...}}
 * Keep direct new SYP, or convert an entire validated old-SYP pair at 100:1.
 * This normalization is exclusive to incoming SP Today quotes, not saved/manual prices.
 * العملات المتوفرة تلقائياً: الدولار واليورو والليرة التركية (وغيرها).
 * اليوان الصيني والسعر الرسمي (المصرف) غير متوفرين في الصفحة — يُدخلان يدوياً.
 */

export interface FetchedRates {
  quotes: Partial<Record<Currency, RateQuote>>;
  /** العملات التي وُجدت أسعارها تلقائياً */
  found: Currency[];
  source: string;
  /** عملات رفضها حارس الشذوذ (قفزة سعرية غير معقولة) — اختياري للتوافق الخلفي */
  rejected?: Currency[];
  /** تعذّر الوصول إلى المصدر: الأسعار فارغة عمداً والمخزَّن هو المرجع — اختياري */
  sourceUnavailable?: boolean;
  /**
   * نتيجة حفظ النقاط المقبولة في سجل الأسعار. يظهر **فقط** حين جُرّب الحفظ فعلاً
   * (منفذ مسجَّل + مساحة نشطة)، فلا يتغيّر شكل النتيجة في أي بناء بلا مستودع.
   */
  persisted?: boolean;
  /** سبب فشل الحفظ (نصّ تشخيصي، لا يُعرض للمستخدم) — لا يُرمى أبداً */
  persistWarning?: string;
}

/**
 * سقف حجم استجابة المصدر: ٢ ميغابايت. الصفحة الحقيقية عشرات الكيلوبايت، والسقف
 * يحمي جهازاً ضعيفاً من استجابة ضخمة تُجمّد الذاكرة قبل أن نرفضها.
 */
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

/**
 * أقصى تذبذب منطقي بين سعرين متتاليين: ٣٥٪. السوق الموازي يتحرك فعلاً، لكن قفزة
 * أكبر من ذلك في يوم واحد تعني خطأ في الصفحة (سعر عملة أخرى أو رقم مشوّه) لا سعراً حقيقياً.
 */
export const MAX_RATE_JUMP_RATIO = 0.35;

function decodePayload(html: string): string {
  return html.replace(/\\"/g, '"');
}

/** Read the row-level timestamp without borrowing it from another city or row. */
function rowUpdatedAt(record: string): string | undefined {
  // The slice starts at the currency's "code" key, just inside its opening brace.
  let depth = 1;
  const tokens = /"(?:[^"\\]|\\.)*"|[{}]/g;
  let match: RegExpExecArray | null;
  while ((match = tokens.exec(record))) {
    const token = match[0];
    if (token === '{') depth += 1;
    else if (token === '}') {
      depth -= 1;
      if (depth === 0) break;
    } else if (depth === 1 && token === '"updated_at"') {
      const timestamp = /^\s*:\s*"([^"]+)"/.exec(record.slice(tokens.lastIndex))?.[1];
      if (timestamp) return timestamp;
    }
  }
  return undefined;
}

/** يستخرج أسعار دمشق لكل عملة معروفة من النص الخام */
export function parseRatesFromHtml(html: string): Partial<Record<Currency, RateQuote>> {
  const clean = decodePayload(html);
  const quotes: Partial<Record<Currency, RateQuote>> = {};
  const legacy: Partial<Record<Currency, RateQuote>> = {};

  const marker = clean.search(/"rates"\s*:\s*\[/);
  const region =
    marker >= 0 ? clean.slice(marker, marker + 40000) : clean.slice(0, 60000);

  // Bound each record by the next currency marker: never borrow another currency's city.
  const entries = [...region.matchAll(/"code"\s*:\s*"([A-Z]{3})"/g)];
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const code = entry[1] as Currency;
    if (!PARSED_RATE_CURRENCIES.includes(code) || quotes[code]) continue;
    const record = region.slice(entry.index, entries[index + 1]?.index ?? region.length);
    const city = /"damascus"\s*:\s*\{([^{}]*)\}/.exec(record)?.[1];
    if (!city) continue;
    const numberOf = (field: 'buy' | 'sell'): number => {
      const token = new RegExp(`"${field}"\\s*:\\s*("[^"\\r\\n]*"|-?\\d+(?:\\.\\d+)?)(?=\\s*[,}])`).exec(`${city}}`)?.[1];
      if (!token) return Number.NaN;
      // Accept plain decimals and correctly grouped thousands before classifying units.
      const text = token.replace(/^"|"$/g, '');
      if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)) return Number.NaN;
      return Number(text.replace(/,/g, ''));
    };
    // Prefer a Damascus-specific timestamp if supplied; the live feed puts it on the row.
    const updatedAt = /"updated_at"\s*:\s*"([^"]+)"/.exec(city)?.[1] ?? rowUpdatedAt(record);
    const quote = { buy: numberOf('buy'), sell: numberOf('sell'), source: PARALLEL_SOURCE, ...(updatedAt ? { updatedAt } : {}) };
    if (isDirectAutoQuote(code, quote)) quotes[code] = quote;
    else if (isLegacyAutoQuote(code, quote)) legacy[code] ??= quote;
  }

  // TRY alone cannot establish the feed's unit. Only use its old-scale values
  // when a valid major pair corroborates the denomination and neither is direct.
  const legacyFeed = !!(legacy.USD || legacy.EUR) && !quotes.USD && !quotes.EUR;
  for (const code of AUTO_RATE_CURRENCIES) {
    const quote = legacy[code];
    if (!quote || quotes[code] || (code === 'TRY' && !legacyFeed)) continue;
    quotes[code] = { ...quote, buy: quote.buy / OLD_SYP_PER_NEW_SYP, sell: quote.sell / OLD_SYP_PER_NEW_SYP };
  }
  return quotes;
}

/**
 * يقرأ ترويسة من الاستجابة بلا انفجار إن غابت واجهة الترويسات أو رمت.
 * يعيد null عند الغياب — والغياب يُقرأ في موضعه (نوع المحتوى: رفض، الحجم: تجاوز).
 */
function headerOf(res: Response, name: string): string | null {
  try {
    const headers = res?.headers;
    if (!headers || typeof headers.get !== 'function') return null;
    const value = headers.get(name);
    return typeof value === 'string' && value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

export async function fetchRates(): Promise<FetchedRates> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    // الشبكة تمر عبر منفذ واحد قابل للحقن: الاختبار لا يحتاج اتصالاً ولا يعتمد على
    // أي أثر جانبي وقت تحميل الوحدة
    const doFetch = resolveFetch();
    const devPreview = typeof __DEV__ !== 'undefined' && __DEV__ && typeof document !== 'undefined'
      && typeof location !== 'undefined' && ['localhost','127.0.0.1'].includes(location.hostname);
    const request = devPreview ? new URL('/__mahfazati_rates', location.origin).href : PAGE_URL;
    const res = await doFetch(request, {
      redirect: 'error',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!acceptsResponseURL(request, res.url, devPreview)) throw new Error('rates-untrusted-origin');
    if (!res.ok) throw new Error(`تعذّر الوصول إلى المصدر (HTTP ${res.status})`);

    // نوع المحتوى: الصفحة يجب أن تعلن HTML؛ غياب الإعلان أو خطؤه يعني صفحة اعتراض
    // (شبكة عامة/بوابة/ملف ثنائي) لا تُقرأ أسعاراً — نرفضها قبل قراءة الجسم
    const contentType = (headerOf(res, 'content-type') ?? '').toLowerCase();
    if (!contentType.includes('text/html') && !contentType.includes('xhtml')) {
      throw new Error('rates-bad-content-type');
    }

    // الحجم المُعلَن: لا نقرأ الجسم إطلاقاً إذا تجاوز السقف
    const declared = Number(headerOf(res, 'content-length'));
    if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
      throw new Error('rates-too-large');
    }

    const html = await res.text();

    // حجم مقرَّب: طول النص بالمحارف ليس حجم البايتات، لكنه حدّ أدنى حتمي له —
    // كل محرف يشغل بايتاً واحداً على الأقل، فالنص الذي يتجاوز السقف محارف يتجاوز
    // السقف بايتات بالضرورة. نرفضه بدل تحليله (توفير ذاكرة على حساب لا شيء).
    if (typeof html === 'string' && html.length > MAX_RESPONSE_BYTES) {
      throw new Error('rates-too-large');
    }

    const quotes = parseRatesFromHtml(html);
    const found = (Object.keys(quotes) as Currency[]).filter(
      (code) => quotes[code] && quotes[code]!.buy > 0
    );
    if (found.length === 0) throw new Error('لم أجد أسعاراً صالحة في صفحة المصدر');
    return { quotes, found, source: PARALLEL_SOURCE };
  } finally {
    clearTimeout(timer);
  }
}

/** توافق خلفي: جلب الدولار فقط (استُخدم في الإصدار السابق) */
export async function fetchUsdRate(): Promise<RateQuote> {
  const result = await fetchRates();
  const quote = result.quotes.USD;
  if (!quote) throw new Error('لم أجد سعر الدولار في صفحة المصدر');
  return quote;
}

/* ================== حارس الشذوذ في الأسعار ================== */

/**
 * هل القفزة بين سعرين غير معقولة؟ جلب سعر مشوّه أخطر من عدم الجلب: سعر خاطئ
 * يُطبَّق على كل حركة جديدة بصمت، أما السعر القديم فمعلوم وقديم فقط.
 *
 * صفر أو سالب = «غير معروف» لا قفزة (لا أساس للمقارنة)، والقفزة تُقاس في الاتجاهين
 * (ارتفاع أو انهيار)، والحدّ مقارنة صارمة: نسبة تساوي الحدّ بالضبط ليست شذوذاً.
 */
export function isAnomalousJump(
  prev: number,
  next: number,
  maxRatio: number = MAX_RATE_JUMP_RATIO
): boolean {
  if (!(prev > 0) || !(next > 0)) return false;
  if (!Number.isFinite(prev) || !Number.isFinite(next)) return false;
  const limit =
    typeof maxRatio === 'number' && Number.isFinite(maxRatio) && maxRatio >= 0
      ? maxRatio
      : MAX_RATE_JUMP_RATIO;
  return Math.abs(next - prev) / prev > limit;
}

/** نتيجة الفلترة: ما قُبل للاستخدام، وما رُفض ومعه سببه الضمني (شذوذ) */
export interface RateGuardResult {
  accepted: Partial<Record<Currency, RateQuote>>;
  rejected: Currency[];
}

/**
 * يفلتر أسعاراً مجلوبة مقابل آخر أسعار محفوظة: يسقط كل سعر قفز شراؤه أو بيعه
 * فوق الحدّ، ويُبقي الباقي كما هو. لا يُعدّل المدخلات إطلاقاً (ينسخ المقبول نسخاً سطحياً).
 */
export function guardFetchedQuotes(
  fetched: Partial<Record<Currency, RateQuote>>,
  previous: Partial<Record<Currency, RateQuote>> | null | undefined,
  maxRatio: number = MAX_RATE_JUMP_RATIO
): RateGuardResult {
  const accepted: Partial<Record<Currency, RateQuote>> = {};
  const rejected: Currency[] = [];
  const incoming = fetched ?? {};

  for (const code of Object.keys(incoming) as Currency[]) {
    const quote = incoming[code];
    if (!quote) continue;
    const before = previous?.[code];
    // A legacy automatic quote is not a valid jump baseline; never rescale it.
    const legacyBaseline = isLegacyProviderQuote(code, before);
    if (before && !legacyBaseline && (
      isAnomalousJump(before.buy, quote.buy, maxRatio) || isAnomalousJump(before.sell, quote.sell, maxRatio)
    )) {
      rejected.push(code);
      continue;
    }
    // نسخة سطحية: لا نُعيد مراجع كائنات المستدعي كي لا يمسّها تعديل لاحق بالخطأ
    accepted[code] = { ...quote };
  }

  return { accepted, rejected };
}

/** مفتاح اليوم بالتوقيت المحلي للجهاز — YYYY-MM-DD (نقطة واحدة لكل يوم) */
function localDayKey(date: Date): string {
  const pad = (value: number): string => (value < 10 ? `0${value}` : String(value));
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** كاتب نقطة اليوم — يعمل مع أي من الشكلين المسجَّلين أدناه */
type RatePointWriter = (spaceId: string, point: RatePoint) => Promise<void>;

/**
 * يحلّ دالة الكتابة اليومية من أي مسجَّل، بلا فرض شكل واحد:
 *  - ملاءم مسجَّل (`ExchangeRateAdapter`) ⇒ `upsertDailyRatePoint`
 *  - أو منفذ سجل (`RateHistoryStore`) ⇒ `upsertDaily`
 * التسامح مقصود: تنفيذ SQLite في `src/db/repositories.ts` يستطيع تسجيل أي من الشكلين
 * بلا محوّل، وهذا الملف يبقى غير مستورد لـ`src/db` إطلاقاً.
 */
function resolveDailyWriter(): RatePointWriter | null {
  if (rateHistoryAdapter) {
    const adapter = rateHistoryAdapter;
    return (spaceId, point) => adapter.upsertDailyRatePoint(spaceId, point);
  }
  const store = rateHistoryStore as (RateHistoryStore & Partial<ExchangeRateAdapter>) | null;
  if (!store) return null;
  if (typeof store.upsertDaily === 'function') {
    return (spaceId, point) => store.upsertDaily(spaceId, point);
  }
  if (typeof store.upsertDailyRatePoint === 'function') {
    return (spaceId, point) => store.upsertDailyRatePoint!(spaceId, point);
  }
  return null;
}

/**
 * يحفظ الأسعار المقبولة كي تُبنى عليها سلسلة الرسم البياني — **ولا يكسر الواجهة أبداً**.
 *
 * قاعدة الحفظ (دقيقة ومقصودة، وهي كل ما يحدث):
 *  - يُحفظ **فقط** ما قبله حارس الشذوذ (`accepted`): لا المرفوض، ولا الأصفار، ولا الليرة (١ ثابت).
 *  - نقطة واحدة لكل (يوم محلي `YYYY-MM-DD`، عملة، سوق). السوق هنا `parallel` لأن المصدر
 *    الوحيد (`sp-today.com`) يعلن سوق الموازي؛ السعر الرسمي يبقى يدوياً ولا يُلفَّق.
 *  - `at` = وقت الالتقاط الفعلي بصيغة ISO، و`source` = مصدر السعر كما جاء.
 *  - تُستعمل الكتابة اليومية (`upsertDaily` / `upsertDailyRatePoint`) فهذه النقطة تُحدَّث في
 *    مكانها لا تتكرر في اليوم نفسه.
 *  - **لا يوجد منفذ مسجَّل أو لا مساحة نشطة ⇒ لا حفظ إطلاقاً** (لا نقطة في مساحة مجهولة).
 *  - أي فشل تخزين (قرص ممتلئ، مستودع مقفل) **يُلتقط** ويُبلَّغ عنه بـ`persisted: false`
 *    و`persistWarning`؛ الواجهة تكمل بأسعارها الجديدة ولو لم تُحفظ النقطة. لا رمي أبداً.
 */
async function persistAcceptedQuotes(
  quotes: Partial<Record<Currency, RateQuote>>,
  source: string,
  spaceId: string | null
): Promise<Pick<FetchedRates, 'persisted' | 'persistWarning'>> {
  if (!spaceId || spaceId !== rateHistorySpaceId) return {};
  const write = resolveDailyWriter();
  if (!write) return {};

  const now = new Date();
  const day = localDayKey(now);
  const at = now.toISOString();
  let saved = 0;
  let failed = 0;

  for (const code of Object.keys(quotes) as Currency[]) {
    if (code === 'SYP') continue;
    const quote = quotes[code];
    if (!quote) continue;
    if (!(quote.buy > 0) || !(quote.sell > 0)) continue;
    const point: RatePoint = {
      day,
      currency: code,
      market: 'parallel',
      buy: quote.buy,
      sell: quote.sell,
      at,
    };
    const label = quote.source ?? source;
    if (label) point.source = label;
    try {
      await write(spaceId, point);
      saved += 1;
    } catch {
      failed += 1;
    }
  }

  if (saved === 0 && failed === 0) return {};
  if (failed === 0) return { persisted: true };
  return { persisted: false, persistWarning: `rate-history-persist-failed:${failed}` };
}

/**
 * الجلب الآمن: لا يرمي أبداً.
 * نجاح → أسعار مقبولة بعد حارس الشذوذ، وفشل (شبكة/HTTP/محتوى/حجم) → نتيجة فارغة
 * تحمل `sourceUnavailable: true`. لا أصفار ولا أسعار مُلفَّقة أبداً: المستدعي يُبقي
 * آخر سعر محفوظ ويعرضه بشارة «قديم» بدل أن يُطبّق صفراً على الحركات.
 *
 * بعد نجاح الحارس تُحفظ النقاط المقبولة في سجل الأسعار إن كان منفذ مسجَّلاً — وفشل
 * الحفظ لا يُفشل الجلب (انظر `persistAcceptedQuotes`).
 */
export async function fetchRatesSafe(
  previous?: Partial<Record<Currency, RateQuote>>
): Promise<FetchedRates> {
  try {
    const requestedSpace = rateHistorySpaceId;
    const fetched = await fetchRates();
    const guarded = guardFetchedQuotes(fetched.quotes, previous);
    const found = (Object.keys(guarded.accepted) as Currency[]).filter((code) => {
      const quote = guarded.accepted[code];
      return !!quote && quote.buy > 0;
    });
    const persisted = await persistAcceptedQuotes(guarded.accepted, fetched.source, requestedSpace);
    return {
      quotes: guarded.accepted,
      found,
      source: fetched.source,
      rejected: guarded.rejected,
      // يظهر فقط إن جُرّب الحفظ فعلاً؛ الحقول الغائبة لا تُضاف (شكل النتيجة لا يتغيّر)
      ...persisted,
    };
  } catch {
    return { quotes: {}, found: [], source: '', sourceUnavailable: true };
  }
}

/* ================== مساعدات العرض والتحويل السريع ================== */

/**
 * عمر السعر بعد الذي يُعتبر فيه قديماً: ٢٤ ساعة.
 * التطبيق يعمل بلا إنترنت، فالسعر المحفوظ يبقى صالحاً للعرض حتى هذه المدة فقط
 * ثم نُظهر للمستخدم شارة «قديم» بدل الإيحاء بأنه سعر اللحظة.
 */
export const RATE_STALE_MS = 24 * 60 * 60 * 1000;

/** Age of the oldest quote used, or unknown if any required quote has no usable timestamp. */
export function rateFreshness(
  quotes: readonly (RateQuote | undefined | null)[],
  now: Date = new Date(),
  maxAgeMs: number = RATE_STALE_MS
): { ageHours: number | null; stale: boolean } {
  const nowMs = now.getTime();
  if (quotes.length === 0 || !Number.isFinite(nowMs)) return { ageHours: null, stale: true };
  let oldest = nowMs;
  for (const quote of quotes) {
    const at = quote?.updatedAt ? Date.parse(quote.updatedAt) : Number.NaN;
    if (!quote || !(Number.isFinite(quote.buy) && Number.isFinite(quote.sell) && quote.buy > 0 && quote.sell > 0) ||
      !Number.isFinite(at)) {
      return { ageHours: null, stale: true };
    }
    // Clamp negative age when the device clock is behind the provider's clock.
    oldest = Math.min(oldest, at);
  }
  const ageMs = nowMs - oldest;
  return { ageHours: Math.floor(ageMs / (60 * 60 * 1000)), stale: ageMs > maxAgeMs };
}

/**
 * هل السعر قديم؟ الغياب وعدم المعرفة يُحسبان قِدَماً: سعر مفقود أو بلا
 * `updatedAt` أو بوقت غير مقروء → true. المقارنة بسيطة (أقدم من النافذة).
 * `now` و`maxAgeMs` اختياريان للاختبار ولنوافذ زمنية أخرى (مثل نافذة ١٢ ساعة).
 */
export function isStale(
  quote: RateQuote | undefined | null,
  now: Date = new Date(),
  maxAgeMs: number = RATE_STALE_MS
): boolean {
  return rateFreshness([quote], now, maxAgeMs).stale;
}

/** Latest update event for display only; not a freshness signal for any individual quote. */
export function lastRateUpdate(settings: Settings): string | null {
  let newest = 0;
  for (const code of CURRENCY_ORDER) {
    if (code === 'SYP') continue;
    const entry = settings.rates[code];
    if (!entry) continue;
    for (const quote of [entry.parallel, entry.official]) {
      if (!quote?.updatedAt) continue;
      const at = Date.parse(quote.updatedAt);
      if (!Number.isFinite(at) || at <= 0) continue;
      if (at > newest) newest = at;
    }
  }
  return newest > 0 ? new Date(newest).toISOString() : null;
}

/**
 * نسبة السعر للعرض فقط = سعر(from) ÷ سعر(to) مقابل الليرة،
 * بسعر الشراء (كم ليرة تُدفع لشراء وحدة واحدة)، والليرة سعرها ١ دائماً.
 * لا يعبر بـ toSypMinor/fromSypMinor إطلاقاً. null = أحد الطرفين بلا سعر في السوق المحدد.
 */
export function directRate(
  from: Currency,
  to: Currency,
  settings: Settings,
  market?: RateMarket
): number | null {
  if (from === to) return 1;
  const fromBuy = rateQuote(settings, from, market).buy;
  const toBuy = rateQuote(settings, to, market).buy;
  if (!(fromBuy > 0) || !(toBuy > 0)) return null;
  return fromBuy / toBuy;
}

/**
 * Compatibility entry point for integer minor units. All monetary rounding lives in convertMinor.
 */
export function convertDirect(
  amountMinor: number,
  from: Currency,
  to: Currency,
  settings: Settings,
  market?: RateMarket
): number | null {
  if (!Number.isSafeInteger(amountMinor)) return 0;
  return convertMinor(amountMinor, from, to, settings, market);
}
