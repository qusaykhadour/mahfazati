/**
 * حارس حذف الأصفار / إعادة تقييم العملة (Currency Reform Guard) — WS-E
 *
 * المسؤولية: كشف نسبة تغيّر تقارب 100× أو 1000× بين آخر سعر معتمد
 * ومرشّح جديد، باتفاق مصدرين مستقلين على الأقل، ومتكررًا عبر جلبتين متتاليتين.
 *
 * القواعد الصارمة (مواصفة WS-E):
 *  - كل الحسابات BigInt فقط: `rateScaled` = BigInt مُسلسل كسلسلة مع `scale = 1_000_000`.
 *    ممنوع ضرب float في BigInt أو أي حساب نقدي بعدد عائم.
 *  - عند الرصد تُصدر حالة `CurrencyReformDetected` **دون أي تطبيق تلقائي** —
 *    لا كتابة أسعار جديدة، لا تحويل، لا لمس للحركات القديمة.
 *  - `confirmReform(...)` صريحة تنقل إلى `epochId` جديد؛ الحركات التاريخية
 *    تبقى كما هي (rateScaled + scale + epochId لكل حركة سابقة لا يُمسّ).
 *  - `rejectReform(...)` تسجّل الرفض (cooldown لنفس المرشّح) وتعيد التسعير الطبيعي.
 *
 * الحارس صافي الذاكرة بحالة قابلة للحقن (ساعة `now`) — الاستدامّة عبر جداول
 * `fx_reform_state`/`fx_rate_snapshots` في هجرة 0044 (طبقة التخزين لاحقًا).
 */

/** مقياس الأسعار الثابت — يُضرب فيه القيمة العشرية لتصبح BigInt (1e6) */
export const RATE_SCALE = 1000000n;

/** سوق السعر: موازي أو رسمي (كما في عقد RateQuote المجمّد) */
export type FxMarket = 'parallel' | 'official';

/** مضاعفات إعادة التقييم المدعومة (حذف أصفار) */
export type ReformMultiple = 100n | 1000n;

/** هامش التقارب المسموح حول المضاعف: ±5% (95×..105× و950×..1050×) */
export const REFORM_TOLERANCE_PCT = 5n;

/** عدد الجلب المتتالية المطلوبة قبل إصدار الحالة (مواصفة: جلبتان متتاليتان) */
export const REFORM_CONSECUTIVE_THRESHOLD = 2;

/** رصد إعادة تقييم لكل (عملة، سوق) */
export type ReformDetection = {
  kind: 'CurrencyReformDetected';
  currency: string;
  market: FxMarket;
  /** المضاعف المرصود (100n أو 1000n) — يُسلسل TEXT عند التخزين */
  multiple: ReformMultiple;
  /** آخر سعر معتمد تاريخي ( BigInt مُسلسل) — لا يُمسّ أبدًا */
  previousRateScaled: string;
  /** المرشّح الجديد المتفق عليه (BigInt مُسلسل) */
  candidateRateScaled: string;
  /** المقياس المستخدم (RATE_SCALE مُسلسل) */
  scale: string;
  /** حقبة السعر الحالية عند الرصد */
  epochId: number;
  /** المصادر المستقلة المتفقة (مميّزة، ≥ 2) */
  agreeingSources: string[];
  detectedAt: number;
};

/** ملاحظة رصد واحدة (منسّقة من المنسّق بعد الإجماع) */
export type ReformObservation = {
  currency: string;
  market: FxMarket;
  previousBuy: bigint;
  candidateBuy: bigint;
  previousSell: bigint;
  candidateSell: bigint;
  /** معرّفات المصادر المستقلة المتفقّة على المرشّح */
  agreeingSources: string[];
  at: number;
};

/** نتيجة ملاحظة الرصد — لا تُطلق أي كتابة أسعار */
export type ReformObserveResult =
  | { kind: 'normal' }
  | { kind: 'pending'; consecutive: number }
  | { kind: 'CurrencyReformDetected'; detection: ReformDetection }
  | { kind: 'rejected-cooldown'; rejectedAt: number };

/** انتقال حقبة صريح بعد تأكيد المستخدم */
export type EpochTransition = {
  currency: string;
  market: FxMarket;
  previousEpochId: number;
  epochId: number;
  transitionedAt: number;
  /**
   * ملاحظة: الانتقال لا يعيد كتابة أي حركة سابقة — كل حركة تحتفظ
   * بـ rateScaled + scale + epochId الخاص بها كما خُزنت.
   */
};

export type ConfirmReformResult =
  | { ok: true; transition: EpochTransition }
  | { ok: false; reason: 'no-pending-detection' };

export type RejectReformResult =
  | { ok: true; rejectedAt: number }
  | { ok: false; reason: 'no-pending-detection' };

/** عرض حالة الحارس لواجهة المستخدم */
export type ReformStatusView = {
  currency: string;
  market: FxMarket;
  epochId: number;
  detection: ReformDetection | null;
  lastRejection: { candidateRateScaled: string; rejectedAt: number } | null;
};

export type CurrencyReformGuardOptions = {
  /** ساعة حقن (وهمية في الاختبارات) — الافتراضي Date.now */
  now?: () => number;
  /** عتبة التكرار — الافتراضي جلبتان متتاليتان */
  consecutiveThreshold?: number;
};

/**
 * تصنيف نسبة التغيّر: هل تقارب 100× أو 1000× (في أي اتجاه)؟
 * المقارنة كلها BigInt بضرب تبادلي (cross-multiplication) بلا أي float:
 *   hi ∈ [ (multiple - band) * lo , (multiple + band) * lo ]
 * أي أن النسبة hi/lo تقع ضمن شريط ±5% حول المضاعف — والقيم المتطابقة (نسبة 1×)
 * خارج الشريط دائمًا لأن band < multiple.
 */
export function classifyReformMultiple(
  previous: bigint,
  candidate: bigint
): ReformMultiple | null {
  if (previous <= 0n || candidate <= 0n) return null;
  const hi = previous > candidate ? previous : candidate;
  const lo = previous > candidate ? candidate : previous;
  const multiples: readonly ReformMultiple[] = [1000n, 100n];
  for (const multiple of multiples) {
    const band = (multiple * REFORM_TOLERANCE_PCT) / 100n;
    const lowBound = multiple - band;
    const highBound = multiple + band;
    if (hi >= lowBound * lo && hi <= highBound * lo) return multiple;
  }
  return null;
}

/**
 * حارس إصلاح العملة — حالة لكل (عملة، سوق): الحقبة، الرصد المتكرر،
 * الكشف المعلّق، ورفض المستخدم (cooldown).
 */
export class CurrencyReformGuard {
  private readonly now: () => number;
  private readonly consecutiveThreshold: number;

  /** epochId الحالي لكل مفتاح — الافتراضي 0 */
  private readonly epochs = new Map<string, number>();
  /** العدّاد المتكرر للرصد */
  private readonly pending = new Map<
    string,
    { consecutive: number; lastObservation: ReformObservation }
  >();
  /** الكشف المعلّق (CurrencyReformDetected) بانتظار تأكيد/رفض صريح */
  private readonly detections = new Map<string, ReformDetection>();
  /** آخر رفض مسجّل — cooldown لنفس المرشّح فقط */
  private readonly rejections = new Map<
    string,
    { candidateRateScaled: string; rejectedAt: number }
  >();

  constructor(options: CurrencyReformGuardOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.consecutiveThreshold =
      options.consecutiveThreshold ?? REFORM_CONSECUTIVE_THRESHOLD;
  }

  private keyOf(currency: string, market: FxMarket): string {
    return `${currency}|${market}`;
  }

  /** حقبة السعر الحالية (0 افتراضيًا) — تُختم بها كل حركة معتمدة جديدة */
  getEpoch(currency: string, market: FxMarket): number {
    return this.epochs.get(this.keyOf(currency, market)) ?? 0;
  }

  /**
   * ملاحظة جلبة: تصنّف النسبة؛ إن تقاربت 100×/1000× مع ≥2 مصادر مستقلة
   * تُراكم العدّاد، وعند بلوغ العتبة تُصدر `CurrencyReformDetected`.
   * لا تكتب أي سعر إطلاقًا.
   */
  observe(observation: ReformObservation): ReformObserveResult {
    const key = this.keyOf(observation.currency, observation.market);
    const buyMultiple = classifyReformMultiple(
      observation.previousBuy,
      observation.candidateBuy
    );
    const sellMultiple = classifyReformMultiple(
      observation.previousSell,
      observation.candidateSell
    );
    const multiple = buyMultiple ?? sellMultiple;

    if (multiple === null) {
      // تغيّر طبيعي: صفّر العدّاد وأزل cooldown الرفض إن تغيّر المرشّح
      this.pending.delete(key);
      const rejection = this.rejections.get(key);
      if (
        rejection !== undefined &&
        rejection.candidateRateScaled !== observation.candidateBuy.toString()
      ) {
        this.rejections.delete(key);
      }
      return { kind: 'normal' };
    }

    // رفض سابق لنفس المرشّح بالذات ⇒ cooldown (لا إعادة رصد تلقائية)
    const rejection = this.rejections.get(key);
    if (
      rejection !== undefined &&
      rejection.candidateRateScaled === observation.candidateBuy.toString()
    ) {
      return { kind: 'rejected-cooldown', rejectedAt: rejection.rejectedAt };
    }

    // استقلال: مصدران مميّزان على الأقل وإلا فلا رصد (مصدر واحد لا يقرّر)
    const distinctSources = Array.from(new Set(observation.agreeingSources));
    if (distinctSources.length < 2) {
      this.pending.delete(key);
      return { kind: 'normal' };
    }

    const previousPending = this.pending.get(key);
    const consecutive =
      previousPending !== undefined ? previousPending.consecutive + 1 : 1;

    if (consecutive >= this.consecutiveThreshold) {
      const detection: ReformDetection = {
        kind: 'CurrencyReformDetected',
        currency: observation.currency,
        market: observation.market,
        multiple,
        previousRateScaled: observation.previousBuy.toString(),
        candidateRateScaled: observation.candidateBuy.toString(),
        scale: RATE_SCALE.toString(),
        epochId: this.getEpoch(observation.currency, observation.market),
        agreeingSources: distinctSources,
        detectedAt: observation.at,
      };
      this.detections.set(key, detection);
      this.pending.delete(key);
      return { kind: 'CurrencyReformDetected', detection };
    }

    this.pending.set(key, { consecutive, lastObservation: observation });
    return { kind: 'pending', consecutive };
  }

  /** كل الكشوف المعلّقة (للواجهة) */
  getReformDetections(): ReformDetection[] {
    return Array.from(this.detections.values());
  }

  /** كشف معلّق لمفتاح بعينه أو null */
  getPendingDetection(currency: string, market: FxMarket): ReformDetection | null {
    return this.detections.get(this.keyOf(currency, market)) ?? null;
  }

  /**
   * تأكيد صريح من المستخدم: ينقل (عملة، سوق) إلى epochId جديد (+1) ويمسح
   * الكشف. لا يلمس أي حركة سابقة — تاريخية rateScaled + scale + epochId
   * تبقى سليمة كما خُزنت (الحركات القديمة لا تُمسّ).
   */
  confirmReform(currency: string, market: FxMarket): ConfirmReformResult {
    const key = this.keyOf(currency, market);
    if (!this.detections.has(key)) {
      return { ok: false, reason: 'no-pending-detection' };
    }
    const previousEpochId = this.getEpoch(currency, market);
    const epochId = previousEpochId + 1;
    this.epochs.set(key, epochId);
    this.detections.delete(key);
    this.pending.delete(key);
    this.rejections.delete(key);
    return {
      ok: true,
      transition: {
        currency,
        market,
        previousEpochId,
        epochId,
        transitionedAt: this.now(),
      },
    };
  }

  /**
   * رفض صريح: يسجّل الرفض (cooldown لنفس المرشّح) ويمسح الكشف، ليعود
   * التسعير الطبيعي في الجلبات التالية.
   */
  rejectReform(currency: string, market: FxMarket): RejectReformResult {
    const key = this.keyOf(currency, market);
    const detection = this.detections.get(key);
    if (detection === undefined) {
      return { ok: false, reason: 'no-pending-detection' };
    }
    this.detections.delete(key);
    this.pending.delete(key);
    const rejectedAt = this.now();
    this.rejections.set(key, {
      candidateRateScaled: detection.candidateRateScaled,
      rejectedAt,
    });
    return { ok: true, rejectedAt };
  }

  /** عرض حالة الحارس لواجهة المستخدم (قسم الإعدادات) */
  getStatusView(currency: string, market: FxMarket): ReformStatusView {
    const key = this.keyOf(currency, market);
    return {
      currency,
      market,
      epochId: this.getEpoch(currency, market),
      detection: this.detections.get(key) ?? null,
      lastRejection: this.rejections.get(key) ?? null,
    };
  }
}
