import { CURRENCY_ORDER } from './money';
import { MAX_RATE_POINTS } from './storage';
import type { Currency, RateMarket, RatePoint, Settings } from './types';

/** نقطة في السلسلة الزمنية بعد تطبيق "الترحيل" (carry-forward) — بلا معرفة بالسوق أو العملة */
export interface RateSeriesPoint {
  day: string;
  buy: number;
  sell: number;
}

/** نوافذ العرض المتاحة في الرسم البياني (بالأيام) */
export const RATE_WINDOWS = [7, 30] as const;
export type RateWindow = (typeof RATE_WINDOWS)[number];

/** السوقان المعتبران دائماً — السوق الموازي والرسمي */
const MARKETS: RateMarket[] = ['parallel', 'official'];

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** مفتاح اليوم بالتوقيت المحلي للجهاز — YYYY-MM-DD (نقطة واحدة لكل يوم) */
function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** يوم محلي بإزاحة عدد أيام (سالب = للماضي) — يعتمد تقويم الجهاز لا UTC */
function shiftDay(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** هوية النقطة: نقطة واحدة فقط لكل (يوم، عملة، سوق) */
function pointKey(day: string, currency: Currency, market: RateMarket): string {
  return `${day}|${currency}|${market}`;
}

function sameQuote(prev: RatePoint, next: RatePoint): boolean {
  return (
    prev.buy === next.buy &&
    prev.sell === next.sell &&
    (prev.source ?? '') === (next.source ?? '')
  );
}

function compareDay(a: RatePoint, b: RatePoint): number {
  if (a.day < b.day) return -1;
  if (a.day > b.day) return 1;
  return 0;
}

/**
 * يضيف/يحدّث نقاط سجل الأسعار من جدول أسعار الإعدادات. نقطة واحدة لكل (عملة, سوق) في اليوم.
 * الليرة تُستثنى دائماً (سعرها ١/١ ثابت)، والقيم غير الصالحة (صفر أو غير منتهية) تُتجاهل.
 */
export function appendRateHistory(
  history: RatePoint[],
  rates: Settings['rates'],
  now: Date = new Date()
): RatePoint[] {
  const when = now;
  const day = dayKey(when);
  const at = when.toISOString();

  // النقاط الواردة من جدول الأسعار لهذا اليوم
  const incoming: RatePoint[] = [];
  for (const code of CURRENCY_ORDER) {
    if (code === 'SYP') continue;
    const entry = rates[code];
    if (!entry) continue;
    for (const market of MARKETS) {
      const quote = entry[market];
      if (!quote) continue;
      const buy = Number(quote.buy);
      const sell = Number(quote.sell);
      if (!Number.isFinite(buy) || !Number.isFinite(sell)) continue;
      if (buy <= 0 || sell <= 0) continue;
      const point: RatePoint = { day, currency: code, market, buy, sell, at };
      if (quote.source) point.source = quote.source;
      incoming.push(point);
    }
  }
  // لا سعر صالح اليوم — نرجع نفس المرجع حتى لا تهتز حالة React
  if (incoming.length === 0) return history;

  // آخر موضع لكل (يوم، عملة، سوق) — التحديث يتم في مكانه لا بإضافة نسخة جديدة
  const lastIndex = new Map<string, number>();
  history.forEach((point, index) => {
    lastIndex.set(pointKey(point.day, point.currency, point.market), index);
  });

  const replaced = new Map<number, RatePoint>();
  const appended: RatePoint[] = [];
  for (const point of incoming) {
    const key = pointKey(point.day, point.currency, point.market);
    const index = lastIndex.get(key);
    if (index === undefined) {
      appended.push(point);
      continue;
    }
    const prev = history[index];
    if (sameQuote(prev, point)) continue; // نفس السعر — لا داعي لتحديث وقت اللقطة
    replaced.set(index, point);
  }
  // لا جديد ولا تغيير فعلي — نفس المرجع (مهم لمنع إعادة الرسم بلا سبب)
  if (replaced.size === 0 && appended.length === 0) return history;

  const incomingKeys = new Set(incoming.map((point) => pointKey(point.day, point.currency, point.market)));
  const next: RatePoint[] = [];
  for (let index = 0; index < history.length; index += 1) {
    const point = history[index];
    const updated = replaced.get(index);
    if (updated) {
      next.push(updated);
      continue;
    }
    const key = pointKey(point.day, point.currency, point.market);
    // تكرار قديم لنفس اليوم/العملة/السوق — نُبقي النسخة الأحدث فقط
    if (incomingKeys.has(key) && lastIndex.get(key) !== index) continue;
    next.push(point);
  }
  next.push(...appended);
  // ترتيب تصاعدي ثابت باليوم
  next.sort(compareDay);
  // القصّ على السقف: نحتفظ بأحدث النقاط
  return next.length > MAX_RATE_POINTS ? next.slice(next.length - MAX_RATE_POINTS) : next;
}

/**
 * نقاط السلسلة الزمنية لعملة وسوق محددين خلال آخر `days` يوم (يبدأ من اليوم رجوعاً).
 * كل يوم يأخذ آخر سعر معروف عند ذلك اليوم (carry-forward) فيبقى الخط متصلاً.
 */
export function rateSeries(
  history: RatePoint[],
  currency: Currency,
  market: RateMarket,
  days: number,
  now: Date = new Date()
): RateSeriesPoint[] {
  if (!Number.isFinite(days)) return [];
  const span = Math.floor(days);
  if (span <= 0) return [];

  const points = history
    .filter((point) => point.currency === currency && point.market === market)
    .slice()
    .sort(compareDay);
  // لا نقطة معروفة إطلاقاً — لا سلسلة
  if (points.length === 0) return [];

  // نافذة الأيام: من (اليوم - span + 1) حتى اليوم، بتقويم الجهاز المحلي
  const start = shiftDay(now, -(span - 1));
  const out: RateSeriesPoint[] = [];
  let cursor = 0;
  let carried: RatePoint | null = null;

  for (let offset = 0; offset < span; offset += 1) {
    const day = dayKey(shiftDay(start, offset));
    while (cursor < points.length && points[cursor].day <= day) {
      carried = points[cursor];
      cursor += 1;
    }
    // لا سعر معروف بعد عند هذا اليوم — نحذف الأيام قبل أول نقطة معروفة
    if (!carried) continue;
    out.push({ day, buy: carried.buy, sell: carried.sell });
  }
  return out;
}

/**
 * نسبة التغير بين أول وآخر نقطة في السلسلة — null إذا كانت السلسلة أقل من نقطتين أو القيمة الأولى صفر.
 */
export function seriesChangePct(
  series: RateSeriesPoint[],
  pick: 'buy' | 'sell' = 'buy'
): number | null {
  if (series.length < 2) return null;
  const first = series[0][pick];
  const last = series[series.length - 1][pick];
  if (!Number.isFinite(first) || !Number.isFinite(last)) return null;
  if (first === 0) return null;
  const pct = ((last - first) / first) * 100;
  return Math.round(pct * 10) / 10;
}

/** أحدث نقطة لعملة/سوق — undefined إن لم توجد */
export function latestRatePoint(
  history: RatePoint[],
  currency: Currency,
  market: RateMarket
): RatePoint | undefined {
  let best: RatePoint | undefined;
  for (const point of history) {
    if (point.currency !== currency || point.market !== market) continue;
    // >= : عند تساوي اليوم نأخذ الواردة لاحقاً (الأحدث زمنياً)
    if (!best || point.day >= best.day) best = point;
  }
  return best;
}

/** هل تغيّر السعر فعلياً عن آخر نقطة محفوظة؟ (يُستعمل لمنع نقاط مكرّرة بلا تغيير) */
export function hasRateChanged(
  history: RatePoint[],
  currency: Currency,
  market: RateMarket,
  buy: number,
  sell: number
): boolean {
  const latest = latestRatePoint(history, currency, market);
  // لا نقطة سابقة = هناك ما يستحق التسجيل
  if (!latest) return true;
  return latest.buy !== buy || latest.sell !== sell;
}
