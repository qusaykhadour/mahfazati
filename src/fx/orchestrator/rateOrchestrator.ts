/**
 * منسّق مصادر أسعار الصرف والإجماع (Rate Orchestrator) — WS-E
 *
 * خط التحقق بالترتيب (مواصفة WS-E):
 *   schema → نطاق مطلق معقول (0.000001 .. 100000000 بعد التحويل)
 *   → قفزة زمنية (لا تغيير > X% عن آخر سعر معتمد خلال فترة قصيرة إلا بوسيط مصادر)
 *   → إجماع بين المصادر (وسيط ≥ 2 مصادر متوافقين ضمن هامش)
 *   → commit
 *
 * قواعد الحساب (BigInt فقط — ممنوع float في أي مسار نقدي):
 *  - الأسعار تُمثَّل `rateScaled`: BigInt مُسلسل كسلسلة مع `scale = 1_000_000`.
 *  - التحويل من سلسلة عشرية يتم عبر `parseDecimalToRateScaled` النقية
 *    (تتحقق من الصيغة وترفض NaN/الأسية/الأعداد العائمة)، ثم ضرب في 1000000n.
 *  - كل المقارنات (هامش الإجماع، القفزة، النطاق) ضرب/قسمة BigInt تبادلية بلا float.
 *
 * الشفافية: كل نتيجة معتمدة تحمل `sourceId` و`fetchedAt` (+ قائمة المساهمين).
 * عند فشل جميع المصادر: العودة لآخر سعر صالح مخزّن (last-good) **دون اختلاق
 * أي سعر أبداً**؛ وإن لا يوجد last-good → حالة `no-data` صريحة.
 *
 * حارس إعادة التقييم (currencyReformGuard) محقون: عند رصد تقارب 100×/1000×
 * باتفاق ≥2 مصادر عبر جلبتين متتاليتين يتوقف الـcommit التلقائي وتُعرض
 * الحالة حتى تأكيد/رفض صريح من المستخدم (.epochId الجديد بعد التأكيد فقط).
 */

import {
  CurrencyReformGuard,
  RATE_SCALE,
  classifyReformMultiple,
  type FxMarket,
  type ReformDetection,
} from '../guard/currencyReformGuard';
import type { CircuitStateView, ProviderRole } from '../providers/httpRateProvider';

export { RATE_SCALE };
export type { FxMarket, ReformDetection };

/* ==================== ثوابت المواصفة ==================== */

/**
 * النطاق المطلق المعقول بعد التحويل: 0.000001 .. 100000000
 * (WS-G: وُسّع من 0.01..100000 لدعم عملات عالية الأصفار العشرية قبل إعادة
 * التقييم وبعدها — حد أدنى يغطي أسعار ما قبل التقييم وكبداية يغطي ما بعده)
 */
export const MIN_ABS_RATE = 0.000001;
export const MAX_ABS_RATE = 100_000_000;
/** 0.000001 × RATE_SCALE (1e6) = 1 */
export const MIN_ABS_RATE_SCALED = (RATE_SCALE * 1n) / 1_000_000n; // 1n
/** 100000000 × RATE_SCALE (1e6) = 1e14 */
export const MAX_ABS_RATE_SCALED = RATE_SCALE * 100_000_000n; // 1e14

/** حدّ القفزة الزمنية: > 25% عن آخر سعر معتمد */
export const DEFAULT_MAX_JUMP_PCT = 25;
/** نافذة القفزة: 15 دقيقة من اعتماد آخر سعر */
export const DEFAULT_JUMP_WINDOW_MS = 15 * 60 * 1000;
/** هامش توافق مصادر الإجماع: 3% */
export const DEFAULT_CONSENSUS_MARGIN_PCT = 3;
/** حدّ أدنى لمصادر الإجماع: مصدران */
export const DEFAULT_MIN_CONSENSUS_SOURCES = 2;

/** صيغة عشرية صارمة: أرقام فقط، حتى 6 خانات عشرية (= دقة scale)، بلا أسية/NaN */
const DECIMAL_STRING_RE = /^\d+(?:\.\d{1,6})?$/;

/* ==================== دوال BigInt النقية ==================== */

/**
 * تحويل سلسلة عشرية إلى `rateScaled` (BigInt) — دالة parsing نقية:
 * تتحقق من الصيغة وترفض NaN/الأسية/أي إدخال float (typeof number مرفوض).
 * الضرب في RATE_SCALE (1000000n) ثم إكمال الخانات الناقصة بأصفاح.
 */
export function parseDecimalToRateScaled(value: string): bigint {
  if (typeof value !== 'string' || !DECIMAL_STRING_RE.test(value)) {
    throw new TypeError(
      `parseDecimalToRateScaled: expected a plain decimal string (max 6 fractional digits), got ${JSON.stringify(value)}`
    );
  }
  const dotIndex = value.indexOf('.');
  const intPart = dotIndex === -1 ? value : value.slice(0, dotIndex);
  const fracPart = dotIndex === -1 ? '' : value.slice(dotIndex + 1);
  const scaledFrac = fracPart.padEnd(6, '0');
  return BigInt(intPart) * RATE_SCALE + BigInt(scaledFrac);
}

/**
 * التحويل العكسي للتحقق: `rateScaled` → سلسلة عشرية (يحذف الأصفاح الزائدة).
 * round-trip: rateScaledToDecimal(parseDecimalToRateScaled(x)) === x للصيغ القياسية.
 */
export function rateScaledToDecimal(scaled: bigint): string {
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const intPart = abs / RATE_SCALE;
  const fracRaw = (abs % RATE_SCALE).toString().padStart(6, '0').replace(/0+$/, '');
  const sign = negative ? '-' : '';
  return fracRaw.length > 0 ? `${sign}${intPart.toString()}.${fracRaw}` : `${sign}${intPart.toString()}`;
}

/** BigInt مُسلسل (TEXT) → bigint مع تحقق من الصيغة */
export function parseRateScaledText(text: string): bigint {
  if (typeof text !== 'string' || !/^\d+$/.test(text)) {
    throw new TypeError(`parseRateScaledText: expected non-negative integer string, got ${JSON.stringify(text)}`);
  }
  return BigInt(text);
}

/* ==================== مقارنات BigInt (بلا float) ==================== */

/** هل قيمتان متوافقان ضمن هامش %؟ (فرق×100 ≤ هامش×الأكبر — ضرب تبادلي) */
export function scaledWithinMargin(a: bigint, b: bigint, marginPct: number): boolean {
  const hi = a > b ? a : b;
  const lo = a > b ? b : a;
  return (hi - lo) * 100n <= BigInt(marginPct) * hi;
}

/** هل التغيّر يتجاوز حد القفزة %؟ (فرق×100 > حد×الأساس) */
export function jumpExceedsThreshold(
  previous: bigint,
  next: bigint,
  maxJumpPct: number
): boolean {
  if (previous <= 0n) return true;
  const hi = previous > next ? previous : next;
  const lo = previous > next ? next : previous;
  return (hi - lo) * 100n > BigInt(maxJumpPct) * previous;
}

/** وسيط BigInt: الأوسط للفرد، ومتوسط سفلي (قسمة صحيحة) للزوجي — حتمي بلا float */
export function medianScaled(values: readonly bigint[]): bigint {
  if (values.length === 0) throw new TypeError('medianScaled: empty list');
  const sorted = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2n;
}

/* ==================== مخطط الأسعار الخام ==================== */

/**
 * تسعير خام كما يصل من المصدر — الأسعار **سلاسل عشرية دائمًا**؛
 * أي رقم JSON (float) يُرفض في مرحلة schema ولا يدخل أي حساب.
 */
export type RawFxQuote = {
  currency: string;
  market: FxMarket;
  buy: string;
  sell: string;
};

export type QuoteSchemaIssue =
  | 'not-object'
  | 'bad-currency'
  | 'bad-market'
  | 'buy-not-string'
  | 'sell-not-string'
  | 'unparseable-rate';

export type ValidatedQuote = {
  currency: string;
  market: FxMarket;
  buyScaled: bigint;
  sellScaled: bigint;
};

/** تحقق schema لتسعير خام واحد — يرفض float (typeof number) صراحةً */
export function validateQuoteSchema(raw: unknown):
  | { ok: true; quote: ValidatedQuote }
  | { ok: false; issue: QuoteSchemaIssue } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, issue: 'not-object' };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.currency !== 'string' || obj.currency.trim() === '') {
    return { ok: false, issue: 'bad-currency' };
  }
  if (obj.market !== 'parallel' && obj.market !== 'official') {
    return { ok: false, issue: 'bad-market' };
  }
  if (typeof obj.buy !== 'string') return { ok: false, issue: 'buy-not-string' };
  if (typeof obj.sell !== 'string') return { ok: false, issue: 'sell-not-string' };
  try {
    return {
      ok: true,
      quote: {
        currency: obj.currency.trim(),
        market: obj.market,
        buyScaled: parseDecimalToRateScaled(obj.buy),
        sellScaled: parseDecimalToRateScaled(obj.sell),
      },
    };
  } catch {
    return { ok: false, issue: 'unparseable-rate' };
  }
}

/** استخراج مصفوفة التسعير من حمولة المزوّد الخام (مرحلة schema الأولى) */
export function extractQuotesPayload(data: unknown):
  | { ok: true; quotes: unknown[] }
  | { ok: false; detail: string } {
  if (typeof data !== 'object' || data === null) {
    return { ok: false, detail: 'payload-not-object' };
  }
  const quotes = (data as Record<string, unknown>).quotes;
  if (!Array.isArray(quotes)) return { ok: false, detail: 'payload-missing-quotes-array' };
  return { ok: true, quotes };
}

/** النطاق المطلق المعقول بعد التحويل (0.000001 .. 100000000) — مقارنة BigInt */
export function inAbsoluteRange(scaled: bigint): boolean {
  return scaled >= MIN_ABS_RATE_SCALED && scaled <= MAX_ABS_RATE_SCALED;
}

/* ==================== مصدر منسَّق ==================== */

export type FxSourceResult =
  | { ok: true; data: unknown; fetchedAt: number }
  | { ok: false; code: string; message: string };

/** مصدر أسعار يغلّف HttpRateProvider أو أي مزوّد آخر (بما فيها legacy seam) */
export interface FxSource {
  id: string;
  /** الأولوية: الأقل أكثر موثوقية (مرساة الإجماع) — كما في LegacyRateProvider */
  priority: number;
  role?: ProviderRole;
  fetchQuotes(): Promise<FxSourceResult>;
}

/** مغلّف HttpRateProvider كمصدر منسّق — الحمولة الخام تمر بلا تحقق هنا */
export function httpProviderAsFxSource(provider: {
  id: string;
  role: ProviderRole;
  getRawPayload(): Promise<
    | { ok: true; data: unknown; httpStatus: number; fetchedAt: number }
    | { ok: false; code: string; message: string }
  >;
}): FxSource {
  return {
    id: provider.id,
    priority: provider.role === 'primary' ? 0 : 10,
    role: provider.role,
    async fetchQuotes() {
      const result = await provider.getRawPayload();
      if (!result.ok) return { ok: false, code: result.code, message: result.message };
      return { ok: true, data: result.data, fetchedAt: result.fetchedAt };
    },
  };
}

/* ==================== مخزن اللقطات (last-good + التاريخ) ==================== */

/**
 * سجل سعر معتمد — كل الحقول النصية للأسعار (BigInt serialized) لتجنّب
 * فقدان دقة REAL؛ مطابقة لأعمدة `fx_rate_snapshots` في هجرة 0044.
 */
export type FxRateRecord = {
  currency: string;
  market: FxMarket;
  /** BigInt مُسلسل TEXT — scale = RATE_SCALE */
  buyScaled: string;
  sellScaled: string;
  /** المقياس المستخدم — '1000000' */
  scale: string;
  /** شفافية المصدر: مزوّد الإجماع (المرساة) */
  sourceId: string;
  /** كل المساهمين في الوسيط */
  contributingSources: string[];
  /** شفافية العمر: وقت جلب المصدر */
  fetchedAt: number;
  /** وقت الاعتماد (يبدأ منه نافذة القفزة الزمنية) */
  approvedAt: number;
  /** حقبة التسعير — الحركات القديمة تحتفظ بحقبها ولا تُمسّ */
  epochId: number;
};

export interface RateSnapshotStore {
  getLastApproved(currency: string, market: FxMarket): Promise<FxRateRecord | null>;
  saveApproved(record: FxRateRecord): Promise<void>;
  listHistory(currency: string, market: FxMarket): Promise<FxRateRecord[]>;
}

/** مخزن في الذاكرة — الافتراضي حتى تُربط جداول 0044 بطبقة تخزين */
export function createMemoryRateSnapshotStore(): RateSnapshotStore {
  const byKey = new Map<string, FxRateRecord[]>();
  const keyOf = (currency: string, market: FxMarket) => `${currency}|${market}`;
  return {
    async getLastApproved(currency, market) {
      const rows = byKey.get(keyOf(currency, market));
      if (!rows || rows.length === 0) return null;
      return rows[rows.length - 1];
    },
    async saveApproved(record) {
      const key = keyOf(record.currency, record.market);
      const rows = byKey.get(key) ?? [];
      rows.push(record);
      byKey.set(key, rows);
    },
    async listHistory(currency, market) {
      return [...(byKey.get(keyOf(currency, market)) ?? [])];
    },
  };
}

/* ==================== إعدادات المنسّق والنتائج ==================== */

export type OrchestratorConfig = {
  minConsensusSources?: number;
  consensusMarginPct?: number;
  maxJumpPct?: number;
  jumpWindowMs?: number;
};

export type RejectionCode =
  | 'schema'
  | 'out-of-range'
  | 'time-jump'
  | 'consensus'
  | 'reform-unconfirmed'
  | 'provider';

export type RefreshRejection = {
  sourceId: string;
  currency: string;
  market: FxMarket;
  code: RejectionCode;
  detail: string;
};

export type KeyOutcomeStatus =
  | 'fresh'
  | 'last-good'
  | 'no-data'
  | 'reform-pending'
  | 'reform-detected';

export type KeyOutcome = {
  currency: string;
  market: FxMarket;
  status: KeyOutcomeStatus;
  /** السعر المعتمد (fresh) أو آخر سعر صالح (last-good) — لا يُختلق سعر أبداً */
  rate?: FxRateRecord;
  /** حالة الحارس عند reform-pending/reform-detected */
  detection?: ReformDetection;
  reason?: string;
  rejections: RefreshRejection[];
};

export type RefreshOutcome = {
  ok: true;
  fetchedAt: number;
  results: KeyOutcome[];
};

export type RateOrchestratorOptions = {
  sources?: FxSource[];
  store?: RateSnapshotStore;
  guard?: CurrencyReformGuard;
  now?: () => number;
  config?: OrchestratorConfig;
  /** عروض حالة قاطع الدائرة للواجهة (يغلّف HttpRateProvider) */
  providerViews?: Array<{ id: string; role: ProviderRole; getCircuitState(): CircuitStateView }>;
};

export type ProviderStatusView = {
  id: string;
  role: ProviderRole;
  circuit: CircuitStateView;
};

type Candidate = {
  sourceId: string;
  priority: number;
  buy: bigint;
  sell: bigint;
  quoteFetchedAt: number;
};

/* ==================== المنسّق ==================== */

export class RateOrchestrator {
  private sources: FxSource[];
  private readonly store: RateSnapshotStore;
  private readonly guard: CurrencyReformGuard;
  private readonly now: () => number;
  private readonly providerViews: Array<{
    id: string;
    role: ProviderRole;
    getCircuitState(): CircuitStateView;
  }>;
  private readonly config: Required<OrchestratorConfig>;

  constructor(options: RateOrchestratorOptions = {}) {
    this.sources = [...(options.sources ?? [])].sort((a, b) => a.priority - b.priority);
    this.store = options.store ?? createMemoryRateSnapshotStore();
    this.guard = options.guard ?? new CurrencyReformGuard({ now: options.now });
    this.now = options.now ?? (() => Date.now());
    this.providerViews = options.providerViews ?? [];
    this.config = {
      minConsensusSources:
        options.config?.minConsensusSources ?? DEFAULT_MIN_CONSENSUS_SOURCES,
      consensusMarginPct:
        options.config?.consensusMarginPct ?? DEFAULT_CONSENSUS_MARGIN_PCT,
      maxJumpPct: options.config?.maxJumpPct ?? DEFAULT_MAX_JUMP_PCT,
      jumpWindowMs: options.config?.jumpWindowMs ?? DEFAULT_JUMP_WINDOW_MS,
    };
  }

  /** تسجيل مصدر إضافي (مثلاً عند قراءة سجل `fx_rate_sources`) */
  registerSource(source: FxSource): void {
    this.sources = [...this.sources, source].sort((a, b) => a.priority - b.priority);
  }

  getLastGood(currency: string, market: FxMarket): Promise<FxRateRecord | null> {
    return this.store.getLastApproved(currency, market);
  }

  getReformDetections(): ReformDetection[] {
    return this.guard.getReformDetections();
  }

  getReformStatusView(currency: string, market: FxMarket) {
    return this.guard.getStatusView(currency, market);
  }

  getCircuitStates(): ProviderStatusView[] {
    return this.providerViews.map((view) => ({
      id: view.id,
      role: view.role,
      circuit: view.getCircuitState(),
    }));
  }

  /** تأكيد صريح من المستخدم — ينقل الحقبة ثم يعيد الجلب بـepoch جديد */
  confirmReform(currency: string, market: FxMarket) {
    return this.guard.confirmReform(currency, market);
  }

  /** رفض صريح — cooldown لنفس المرشّح وعودة التسعير الطبيعي */
  rejectReform(currency: string, market: FxMarket) {
    return this.guard.rejectReform(currency, market);
  }

  /** جلب كل المصادر ثم تشغيل خط التحقق لكل (عملة، سوق) */
  async refresh(
    currencies: string[],
    markets: FxMarket[] = ['parallel', 'official']
  ): Promise<RefreshOutcome> {
    const fetchedAt = this.now();
    const sourceResults = new Map<string, FxSourceResult>();
    for (const source of this.sources) {
      try {
        sourceResults.set(source.id, await source.fetchQuotes());
      } catch (err) {
        sourceResults.set(source.id, { ok: false, code: 'network', message: String(err) });
      }
    }
    const results: KeyOutcome[] = [];
    for (const currency of currencies) {
      for (const market of markets) {
        const keyOutcome = await this.refreshKey(currency, market, sourceResults, fetchedAt);
        results.push({ currency, market, ...keyOutcome });
      }
    }
    return { ok: true, fetchedAt, results };
  }

  private async refreshKey(
    currency: string,
    market: FxMarket,
    sourceResults: Map<string, FxSourceResult>,
    fetchedAt: number
  ): Promise<Omit<KeyOutcome, 'currency' | 'market'>> {
    const rejections: RefreshRejection[] = [];
    /** مرشّح بعد schema فقط — بوابة الإصلاح تحتاجه قبل فلتر النطاق المطلق */
    const schemaValid: Candidate[] = [];
    const candidates: Candidate[] = [];
    let providerFailures = 0;

    for (const source of this.sources) {
      const result = sourceResults.get(source.id);
      if (result === undefined) continue;
      if (!result.ok) {
        providerFailures += 1;
        rejections.push({
          sourceId: source.id,
          currency,
          market,
          code: 'provider',
          detail: `${result.code}: ${result.message}`,
        });
        continue;
      }
      const extracted = extractQuotesPayload(result.data);
      if (!extracted.ok) {
        rejections.push({
          sourceId: source.id,
          currency,
          market,
          code: 'schema',
          detail: extracted.detail,
        });
        continue;
      }
      for (const raw of extracted.quotes) {
        const validated = validateQuoteSchema(raw);
        if (!validated.ok) {
          rejections.push({
            sourceId: source.id,
            currency,
            market,
            code: 'schema',
            detail: validated.issue,
          });
          continue;
        }
        if (validated.quote.currency !== currency || validated.quote.market !== market) {
          continue; // تسعير لعملة/سوق آخر — يُعالج في مفتاحه
        }
        const candidate: Candidate = {
          sourceId: source.id,
          priority: source.priority,
          buy: validated.quote.buyScaled,
          sell: validated.quote.sellScaled,
          quoteFetchedAt: result.fetchedAt,
        };
        schemaValid.push(candidate);
        if (
          !inAbsoluteRange(validated.quote.buyScaled) ||
          !inAbsoluteRange(validated.quote.sellScaled)
        ) {
          rejections.push({
            sourceId: source.id,
            currency,
            market,
            code: 'out-of-range',
            detail: `buy=${validated.quote.buyScaled.toString()} sell=${validated.quote.sellScaled.toString()} outside [${MIN_ABS_RATE_SCALED.toString()}, ${MAX_ABS_RATE_SCALED.toString()}]`,
          });
          continue;
        }
        candidates.push(candidate);
      }
    }

    const last = await this.store.getLastApproved(currency, market);
    const epoch = this.guard.getEpoch(currency, market);
    // القفزة الزمنية وبوابة الإصلاح تشترطان آخر سعر معتمد **من نفس الحقبة**
    const sameEpochLast = last !== null && last.epochId === epoch ? last : null;

    // لا تسعير schema-salih إطلاقًا ⇒ فشل المصادر أو حمولة بلا تسعير صالح
    if (schemaValid.length === 0) {
      if (providerFailures > 0 && providerFailures === this.sources.length) {
        return last !== null
          ? {
              status: 'last-good',
              rate: last,
              reason: 'all-sources-failed',
              rejections,
            }
          : { status: 'no-data', reason: 'all-sources-failed', rejections };
      }
      return last !== null
        ? { status: 'last-good', rate: last, reason: 'no-valid-quotes', rejections }
        : { status: 'no-data', reason: 'no-valid-quotes', rejections };
    }

    // بوابة حارس الإصلاح — قبل النطاق/القفزة/الإجماع حتى لا يُعتمد 100×/1000×
    // تلقائيًا (مرشّح إعادة التقييم الشرعي قد يتجاوز النطاق المطلق مثلًا)
    if (sameEpochLast !== null) {
      const previousBuy = parseRateScaledText(sameEpochLast.buyScaled);
      const previousSell = parseRateScaledText(sameEpochLast.sellScaled);
      const reformCandidates = schemaValid.filter(
        (c) =>
          classifyReformMultiple(previousBuy, c.buy) !== null ||
          classifyReformMultiple(previousSell, c.sell) !== null
      );
      if (reformCandidates.length > 0) {
        const group = this.anchorGroup(reformCandidates);
        const distinctIds = new Set(group.members.map((m) => m.sourceId));
        if (
          group.members.length >= this.config.minConsensusSources &&
          distinctIds.size >= Math.max(2, this.config.minConsensusSources)
        ) {
          const status = this.guard.observe({
            currency,
            market,
            previousBuy,
            candidateBuy: medianScaled(group.members.map((m) => m.buy)),
            previousSell,
            candidateSell: medianScaled(group.members.map((m) => m.sell)),
            agreeingSources: Array.from(distinctIds),
            at: fetchedAt,
          });
          if (status.kind === 'CurrencyReformDetected') {
            for (const member of group.members) {
              rejections.push({
                sourceId: member.sourceId,
                currency,
                market,
                code: 'reform-unconfirmed',
                detail: `reform candidate held pending user confirmation (multiple ${status.detection.multiple.toString()}x)`,
              });
            }
            return {
              status: 'reform-detected',
              rate: last ?? undefined,
              detection: status.detection,
              rejections,
            };
          }
          if (status.kind === 'pending') {
            return {
              status: 'reform-pending',
              rate: last ?? undefined,
              rejections,
            };
          }
          if (status.kind === 'rejected-cooldown') {
            return {
              status: last !== null ? 'last-good' : 'no-data',
              rate: last ?? undefined,
              reason: 'reform-rejected-cooldown',
              rejections,
            };
          }
          // status === 'normal' (نادر): استمر للمسار الطبيعي
        } else {
          // مرشّح إصلاح بمصدر واحد فقط — لا إجماع مستقل، يُرفض ولا يُعتمد
          for (const member of reformCandidates) {
            rejections.push({
              sourceId: member.sourceId,
              currency,
              market,
              code: 'reform-unconfirmed',
              detail: 'single-source reform-scale candidate rejected (needs >= 2 independent sources)',
            });
          }
        }
      }
    }

    // بعد بوابة الإصلاح: إن لم يبقَ تسعير داخل النطاق المطلق ⇒ لا اعتماد
    if (candidates.length === 0) {
      return last !== null
        ? { status: 'last-good', rate: last, reason: 'out-of-range-only', rejections }
        : { status: 'no-data', reason: 'out-of-range-only', rejections };
    }

    // القفزة الزمنية: كل مرشّح يتجاوز الحد خلال النافذة يُرفض إلا بوسيط مصادر
    const jumpSurvivors: Candidate[] = [];
    for (const candidate of candidates) {
      if (sameEpochLast !== null) {
        const withinWindow =
          fetchedAt - sameEpochLast.approvedAt <= this.config.jumpWindowMs;
        const previousBuy = parseRateScaledText(sameEpochLast.buyScaled);
        if (withinWindow && jumpExceedsThreshold(previousBuy, candidate.buy, this.config.maxJumpPct)) {
          const supporters = candidates.filter(
            (other) =>
              other.sourceId !== candidate.sourceId &&
              scaledWithinMargin(other.buy, candidate.buy, this.config.consensusMarginPct)
          );
          if (supporters.length === 0) {
            rejections.push({
              sourceId: candidate.sourceId,
              currency,
              market,
              code: 'time-jump',
              detail: `change exceeds ${this.config.maxJumpPct}% of last approved within ${this.config.jumpWindowMs}ms without multi-source median support`,
            });
            continue;
          }
          // SUPPORTED_JUMP_EXCEPTION: وسيط المصادر يبرر القفزة
        }
      }
      jumpSurvivors.push(candidate);
    }

    if (jumpSurvivors.length === 0) {
      return last !== null
        ? { status: 'last-good', rate: last, reason: 'time-jump', rejections }
        : { status: 'no-data', reason: 'time-jump', rejections };
    }

    // الإجماع: مرساة بأولوية أقل رقم + أعضاء ضمن الهامش؛ وسيط BigInt
    const group = this.anchorGroup(jumpSurvivors);
    const groupIds = new Set(group.members.map((m) => m.sourceId));
    if (
      group.members.length < this.config.minConsensusSources ||
      groupIds.size < this.config.minConsensusSources
    ) {
      for (const member of jumpSurvivors) {
        if (!groupIds.has(member.sourceId)) {
          rejections.push({
            sourceId: member.sourceId,
            currency,
            market,
            code: 'consensus',
            detail: `outside consensus margin (${this.config.consensusMarginPct}%) of anchor '${group.anchor.sourceId}'`,
          });
        }
      }
      return last !== null
        ? { status: 'last-good', rate: last, reason: 'no-consensus', rejections }
        : { status: 'no-data', reason: 'no-consensus', rejections };
    }

    // المصادر الشاذة ضمن jumpSurvivors لكن خارج مجموعة الإجماع ⇒ رفض consensus
    for (const member of jumpSurvivors) {
      if (!groupIds.has(member.sourceId)) {
        rejections.push({
          sourceId: member.sourceId,
          currency,
          market,
          code: 'consensus',
          detail: `outside consensus margin (${this.config.consensusMarginPct}%) of anchor '${group.anchor.sourceId}'`,
        });
      }
    }

    const anchor = group.anchor;
    const record: FxRateRecord = {
      currency,
      market,
      buyScaled: medianScaled(group.members.map((m) => m.buy)).toString(),
      sellScaled: medianScaled(group.members.map((m) => m.sell)).toString(),
      scale: RATE_SCALE.toString(),
      sourceId: anchor.sourceId,
      contributingSources: Array.from(groupIds),
      fetchedAt: anchor.quoteFetchedAt,
      approvedAt: fetchedAt,
      epochId: epoch,
    };
    await this.store.saveApproved(record);
    return { status: 'fresh', rate: record, rejections };
  }

  /**
   * تجميع الإجماع: المرساة = أول مرشّح بأولوية أقل رقم (الأكثر موثوقية)،
   * والأعضاء = كل من يتوافق معها ضمن الهامش (على جانب الشراء).
   */
  private anchorGroup(candidates: readonly Candidate[]): {
    anchor: Candidate;
    members: Candidate[];
  } {
    const anchor = candidates[0];
    const members = candidates.filter((c) =>
      scaledWithinMargin(c.buy, anchor.buy, this.config.consensusMarginPct)
    );
    return { anchor, members };
  }
}

/* ==================== Singleton للواجهة (لكل مساحة) ==================== */

import { getAllRateProviders } from '../../core/registry/rateProviders';
import { getLegacyRateProvider } from '../../core/seams/legacyRateProvider';

function activeSources(): FxSource[] {
  const registered = getAllRateProviders();
  return (registered.length ? registered : [getLegacyRateProvider()]).map(provider => ({
    id: provider.id, priority: provider.priority,
    async fetchQuotes(): Promise<FxSourceResult> {
      try {
        const entries = await provider.getQuotes(['USD','EUR','TRY','CNY']);
        const quotes = entries.filter(row => !row.manual).map(row => ({
          currency:row.currency, market:row.market, buy:String(row.buy), sell:String(row.sell),
        }));
        if (quotes.length) return {ok:true, data:{quotes}, fetchedAt:Date.now()};
      } catch { /* Keep last approved data. */ }
      return {ok:false, code:'unavailable', message:'source-unavailable'};
    },
  }));
}
const orchestratorsBySpace = new Map<string, RateOrchestrator>();

/**
 * منسّق المساحة — يُبنى كسولًا بمخزن ذاكرة بلا مصادر حتى تُربط
 * سجلات `fx_rate_sources` (خارج نطاق WS-E). الواجهة تقرأ منه فقط.
 */
export function getFxOrchestrator(spaceId: string): RateOrchestrator {
  let orchestrator = orchestratorsBySpace.get(spaceId);
  if (!orchestrator) {
    const sources = activeSources();
    // Only the configured legacy market is a single feed. Reform detection
    // always requires two independent sources, even in this configuration.
    const single = sources.length === 1 && sources[0].id === 'legacy';
    orchestrator = new RateOrchestrator({sources, config:single ? {minConsensusSources:1} : undefined});
    orchestratorsBySpace.set(spaceId, orchestrator);
  }
  return orchestrator;
}

/** لحقن منسّق مُعدّ للاختبارات/الربط */
export function __setFxOrchestratorForTests(
  spaceId: string,
  orchestrator: RateOrchestrator | null
): void {
  if (orchestrator === null) orchestratorsBySpace.delete(spaceId);
  else orchestratorsBySpace.set(spaceId, orchestrator);
}

export function __resetFxOrchestratorsForTests(): void {
  orchestratorsBySpace.clear();
}
