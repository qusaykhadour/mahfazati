import type { Currency, RateMarket, RateQuote, Settings } from './types';
import { CURRENCY_ORDER, minorFactor, rateQuote } from './money';

const PAGE_URL = 'https://sp-today.com/';

/**
 * صفحة س بي توداي الرئيسية تحمل بيانات السوق السودا (الموازي) داخل حمولة React Server
 * Components: مصفوفة «rates» فيها عنصر لكل عملة بصيغة:
 *   "code":"USD" ... "cities":{"damascus":{"buy":14950,"sell":15000, ...}}
 * القيم مضروبة ×100 (بالقرش السوري). الناتج دائماً بالليرة الجديدة لكل وحدة من العملة.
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

function valueFromPiastres(raw: number): number {
  return Number((raw >= 1000 ? raw / 100 : raw).toFixed(2));
}

/** يستخرج أسعار دمشق لكل عملة معروفة من النص الخام */
export function parseRatesFromHtml(html: string): Partial<Record<Currency, RateQuote>> {
  const clean = decodePayload(html);
  const quotes: Partial<Record<Currency, RateQuote>> = {};
  const wanted: Currency[] = ['USD', 'EUR', 'TRY', 'CNY'];

  const marker = clean.search(/"rates"\s*:\s*\[/);
  const region =
    marker >= 0 ? clean.slice(marker, marker + 40000) : clean.slice(0, 60000);

  for (const code of wanted) {
    const entryRegex = new RegExp(`"code"\\s*:\\s*"${code}"[\\s\\S]{0,2000}?"damascus"\\s*:\\s*\\{\\s*"buy"\\s*:\\s*(\\d+)\\s*,\\s*"sell"\\s*:\\s*(\\d+)`);
    const match = entryRegex.exec(region);
    if (!match) continue;
    const buy = valueFromPiastres(Number(match[1]));
    const sell = valueFromPiastres(Number(match[2]));
    if (buy <= 0 || sell <= 0) continue;

    const updatedMatch = /"updated_at"\s*:\s*"([^"]+)"/.exec(region);
    quotes[code] = {
      buy,
      sell,
      updatedAt: updatedMatch ? updatedMatch[1] : new Date().toISOString(),
      source: 'س بي توداي · السوق الموازي',
    };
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
    const res = await fetch(PAGE_URL, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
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
    return { quotes, found, source: 'س بي توداي · السوق الموازي (دمشق)' };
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
    if (before) {
      const jumpedBuy = isAnomalousJump(before.buy, quote.buy, maxRatio);
      const jumpedSell = isAnomalousJump(before.sell, quote.sell, maxRatio);
      if (jumpedBuy || jumpedSell) {
        rejected.push(code);
        continue;
      }
    }
    // نسخة سطحية: لا نُعيد مراجع كائنات المستدعي كي لا يمسّها تعديل لاحق بالخطأ
    accepted[code] = { ...quote };
  }

  return { accepted, rejected };
}

/**
 * الجلب الآمن: لا يرمي أبداً.
 * نجاح → أسعار مقبولة بعد حارس الشذوذ، وفشل (شبكة/HTTP/محتوى/حجم) → نتيجة فارغة
 * تحمل `sourceUnavailable: true`. لا أصفار ولا أسعار مُلفَّقة أبداً: المستدعي يُبقي
 * آخر سعر محفوظ ويعرضه بشارة «قديم» بدل أن يُطبّق صفراً على الحركات.
 */
export async function fetchRatesSafe(
  previous?: Partial<Record<Currency, RateQuote>>
): Promise<FetchedRates> {
  try {
    const fetched = await fetchRates();
    const guarded = guardFetchedQuotes(fetched.quotes, previous);
    const found = (Object.keys(guarded.accepted) as Currency[]).filter((code) => {
      const quote = guarded.accepted[code];
      return !!quote && quote.buy > 0;
    });
    return {
      quotes: guarded.accepted,
      found,
      source: fetched.source,
      rejected: guarded.rejected,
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
  if (!quote) return true;
  if (!quote.updatedAt) return true;
  const at = Date.parse(quote.updatedAt);
  if (!Number.isFinite(at)) return true;
  return now.getTime() - at > maxAgeMs;
}

/** أحدث وقت تحديث بين أسعار كل العملات النشطة (الليرة مستثناة: سعرها ثابت ١) — ISO أو null */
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
 * سعر التحويل المباشر من عملة إلى أخرى = سعر(from) ÷ سعر(to) مقابل الليرة،
 * بسعر الشراء (كم ليرة تُدفع لشراء وحدة واحدة)، والليرة سعرها ١ دائماً.
 * لا يعبر بـ toSypMinor/fromSypMinor إطلاقاً. صفر = أحد الطرفين بلا سعر.
 */
export function directRate(
  from: Currency,
  to: Currency,
  settings: Settings,
  market?: RateMarket
): number {
  if (from === to) return 1;
  const fromBuy = rateQuote(settings, from, market).buy;
  const toBuy = rateQuote(settings, to, market).buy;
  if (!(fromBuy > 0) || !(toBuy > 0)) return 0;
  return fromBuy / toBuy;
}

/**
 * تحويل مبلغ بأصغر وحدة من عملة إلى أخرى بتقريب واحد فقط:
 *   (١) نفكّ الكسور: وحدات كبرى بعملة المصدر،
 *   (٢) نضرب بالنسبة المباشرة مرة واحدة،
 *   (٣) نقرّب مرة واحدة على أصغر وحدة في العملة الهدف.
 * المرور بـ toSypMinor ثم fromSypMinor يقرّب مرتين فيتراكم انحراف وحدة أو أكثر،
 * وهذا المسار يتفاداه. صفر = سعر ناقص أو مبلغ غير صالح.
 */
export function convertDirect(
  amountMinor: number,
  from: Currency,
  to: Currency,
  settings: Settings,
  market?: RateMarket
): number {
  if (!Number.isFinite(amountMinor)) return 0;
  if (from === to) return Math.round(amountMinor);
  const ratio = directRate(from, to, settings, market);
  if (!(ratio > 0)) return 0;
  const major = amountMinor / minorFactor(from);
  return Math.round(major * ratio * minorFactor(to));
}
