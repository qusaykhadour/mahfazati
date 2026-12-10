/**
 * محرك الإحصاءات المالية الحتمي (Financial Stats Engine) — WS-F
 *
 * مبادئ صارمة:
 *  - حساب 100% محلي وحتمي: نفس المدخلات ⇒ نفس المخرجات بايت-بايت
 *    (لا `Date.now()` ولا `Math.random()` داخل الحساب — الوقت يُحقن عبر `nowMs`).
 *  - القراءة عبر عقد `CacheReader` فقط (لا SQLite ولا شبكة ولا AsyncStorage هنا).
 *  - كل المجاميع المالية بأعداد صحيحة `BigInt` — ممنوع `NaN` وفقدان الدقة،
 *    وممنوع ضرب float في BigInt.
 *
 * افتراض تطبيع العملات (موثّق حسب المتطلب):
 *  كل حركة تحمل سعر الصرف المخزَّن **وقت حدوثها** لا سعر اليوم، على شكل:
 *    `rateScaled` = (وحدات العملة الأساس الصغرى لكل وحدة صغرى من عملة الحركة) × 10^6
 *  أي عدد صحيح مخزَّن كسلسلة BigInt. بهذه الصيغة:
 *    microBase(حركة) = amountMinor × rateScaled
 * هو ضرب BigInt في BigInt فقط (بلا أي float)، وقيمته بوحدات 10^-6 من عملة الأساس.
 * المجاميع تُجمع بدقة تامة بـ BigInt، والتحويل إلى وحدات صغرى يحدث مرة واحدة في
 * النهاية بقسمة BigInt (تقطيع نحو الصفر) — موثّق في `microToMinorStr`.
 *
 * بنية الدليل (Evidence):
 *  كل نتيجة تحليل تحمل `EngineEvidence` (= عقد `InsightEvidence` + `txIds` + `values`).
 *  عقد العقود (`InsightEvidence`) مجمّد ولا يحوي `txIds`، لذلك عند الإسقاط إلى
 *  `Insight` تُحفظ الحقول الخمسة القياسية، وتبقى السلاسل الكاملة لـ `txIds` وقيم
 *  BigInt النصية داخل نتيجة المحرك (وتُخزَّن في `insights_cache.evidence_json`
 *  بهجرة 0045) لضمان التتبع الكامل.
 */

import {
  CacheReader,
  Insight,
  InsightEvidence,
  NormalizedQuery,
  UnixMs,
} from '../../core/contracts';

/* ==================== ثوابت العتبات ==================== */

export const MICRO_SCALE = 1_000_000;
const MICRO_SCALE_STR = '1000000';
export const DAY_MS = 86_400_000;
/** عتبة التدفق النقدي و_Runway_: تغطية 30 يوماً على الأقل */
export const MIN_SPAN_MS = 30 * DAY_MS;
/** عتبة الشذوذ: 8 عينات على الأقل لكل فئة (وإلا «بيانات غير كافية») */
export const ANOMALY_MIN_SAMPLES = 8;
/** عتبة التكرار: 4 ظهورات على الأقل (= ≥ 3 دورات/فواصل منتظمة) */
export const RECURRING_MIN_OCCURRENCIES = 4;
/** هامش السماح 10% — بمقارنة ضرب صحيحة (بدون float) */
const TOLERANCE_MULT = 10n;

/* ==================== الأنواع ==================== */

export type TxKind = 'income' | 'expense';

/** حركة مالية مطبَّعة — كل الأرقام المالية سلاسل BigInt (وحدات صغرى) */
export type FinancialTx = {
  id: string;
  kind: TxKind;
  /** مبلغ الحركة بوحدات عملة الحركة الصغرى (سلسلة BigInt موجبة؛ الاتجاه من `kind`) */
  amountMinor: string;
  currency: string;
  /** سعر الصرف المخزَّن وقت الحركة × 10^6 (سلسلة BigInt) — انظر الرأسية أعلاه */
  rateScaled: string;
  /** طابع زمني بالمللي ثانية (يُفترض أنه مضبوط محلياً وقت تسجيل الحركة) */
  atMs: number;
  category: string;
  counterparty?: string;
  description?: string;
};

export type AnalysisKey =
  | 'cashflow'
  | 'categories'
  | 'runway'
  | 'recurring'
  | 'anomaly'
  | 'budget';

/** دليل غني: عقد Evidence + معرفات الحركات الفعلية + القيم النصية الدقيقة */
export type EngineEvidence = InsightEvidence & {
  txIds: string[];
  /** القيم الدقيقة (سلاسل BigInt) المقابلة للقيمة العددية العرضية */
  values?: string[];
};

export type Insufficient = {
  status: 'insufficient-data';
  analysis: AnalysisKey;
  /** سبب صريح بالإنجليزية للمطور + رسالة عربية للعرض */
  reason: string;
  required: string;
};

export type MonthFlow = {
  monthKey: string;
  incomeMinor: string;
  expenseMinor: string;
  netMinor: string;
  /** نسبة مئوية (واحد عشري) أو `null` إذا كان الدخل صفراً (تعريف غير معرَّف) */
  savingsRatePercent: number | null;
  txIds: string[];
};

export type CategoryChange = {
  category: string;
  prevMinor: string;
  currMinor: string;
  /** curr − prev بسلسلة BigInt موقّعة */
  changeMinor: string;
  txIds: string[];
};

export type RunwayData = {
  days: number;
  totalExpenseMinor: string;
  burnPerDayMinor: string;
  projected30Minor: string;
  projected90Minor: string;
  /** كم يوماً يكفي الرصيد المحقون `balanceMinor` بمعدل الحرق الحالي، أو `null` */
  runwayDays: number | null;
};

export type RecurringSeries = {
  key: string;
  occurrences: number;
  amountMinor: string;
  /** متوسط الفاصل بالأيام (واحد عشري) */
  avgIntervalDays: number;
  firstAtMs: number;
  lastAtMs: number;
  txIds: string[];
};

export type AnomalyEntry = {
  txId: string;
  category: string;
  amountMinor: string;
  /** الدرجة المعيارية التقديرية للعرض فقط (الحكم نفسه BigInt دقيق) */
  zScoreApprox: number | null;
};

export type BudgetProgress = {
  category: string;
  spentMinor: string;
  limitMinor: string;
  percentUsed: number;
  over: boolean;
};

type Ok<T extends object> = { status: 'ok' } & T;

export type CashflowResult =
  | (Ok<{ analysis: 'cashflow'; months: MonthFlow[]; evidence: EngineEvidence[] }>)
  | Insufficient;

export type CategoriesResult =
  | (Ok<{
      analysis: 'categories';
      periodSplitMs: number;
      changes: CategoryChange[];
      evidence: EngineEvidence[];
    }>)
  | Insufficient;

export type RunwayResult =
  | (Ok<{ analysis: 'runway'; data: RunwayData; evidence: EngineEvidence[] }>)
  | Insufficient;

export type RecurringResult =
  | (Ok<{ analysis: 'recurring'; series: RecurringSeries[]; evidence: EngineEvidence[] }>)
  | Insufficient;

export type AnomalyResult =
  | (Ok<{ analysis: 'anomaly'; entries: AnomalyEntry[]; evidence: EngineEvidence[] }>)
  | Insufficient;

export type BudgetResult =
  | (Ok<{ analysis: 'budget'; progress: BudgetProgress[]; evidence: EngineEvidence[] }>)
  | Insufficient;

export type InsightsRunResult = {
  spaceId: string;
  generatedAtMs: number;
  txCount: number;
  window: { from: number; to: number } | null;
  cashflow: CashflowResult;
  categories: CategoriesResult;
  runway: RunwayResult;
  recurring: RecurringResult;
  anomaly: AnomalyResult;
  budget: BudgetResult;
};

export type InsightsInput = {
  spaceId: string;
  transactions: FinancialTx[];
  /** الوقت المحقون — يُستخدم لحقول `createdAt`/`generatedAtMs` فقط */
  nowMs: number;
  /** حدود الميزانيات: فئة ⇒ سقف بوحدات عملة الأساس الصغرى (سلسلة BigInt) */
  budgets?: Record<string, string>;
  /** رصيد لحظي اختياري (سلسلة BigInt بوحدات الأساس الصغرى) لحساب أيام الكفاية */
  balanceMinor?: string;
};

/* ==================== أدوات BigInt ==================== */

function bi(v: string): bigint {
  return BigInt(v);
}

function isDigitsString(v: unknown): v is string {
  return typeof v === 'string' && /^\d+$/.test(v);
}

/** تقطيع نحو الصفر (كل القيم موجبة هنا) */
function microToMinor(micro: bigint): bigint {
  return micro / BigInt(MICRO_SCALE);
}

function microToMinorStr(micro: bigint): string {
  return microToMinor(micro).toString();
}

/** تحويل micro موقّع إلى سلسلة minor: الإشارة تُحفظ والتقطيع نحو الصفر */
function signedMicroToMinorStr(micro: bigint): string {
  return micro < 0n ? `-${microToMinorStr(-micro)}` : microToMinorStr(micro);
}

/** قيمة الحركة بوحدات 10^-6 من عملة الأساس — BigInt × BigInt فقط */
function txMicro(tx: FinancialTx): bigint {
  return bi(tx.amountMinor) * bi(tx.rateScaled);
}

/** ترتيب حتمي: زمني ثم معرف (يستقر على أي ترتيب إدخال) */
export function sortTxDeterministic(txs: FinancialTx[]): FinancialTx[] {
  return txs.slice().sort((a, b) => {
    if (a.atMs !== b.atMs) return a.atMs - b.atMs;
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });
}

function insufficient(analysis: AnalysisKey, reason: string, required: string): Insufficient {
  return { status: 'insufficient-data', analysis, reason, required };
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

/** تجزئة thousands لعرض Arabic friendly — حتمية بحتة */
export function formatGrouped(intString: string): string {
  const negative = intString.startsWith('-');
  const digits = negative ? intString.slice(1) : intString;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return negative ? `-${grouped}` : grouped;
}

/** تجزئة BigInt — للعرض فقط */
function fmtMicro(micro: bigint): string {
  return formatGrouped(microToMinorStr(micro));
}

/** hash FNV-1a 32-bit — توليد معرفات حتمية من المحتوى (بلا مكتبات) */
function fnv1aHex(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/* ==================== تحليل 1: التدفق النقدي الشهري ==================== */

export function monthlyCashflow(txs: FinancialTx[]): CashflowResult {
  if (txs.length === 0) {
    return insufficient('cashflow', 'no-data', 'one transaction at least');
  }
  const span = txs[txs.length - 1].atMs - txs[0].atMs;
  if (span < MIN_SPAN_MS) {
    return insufficient('cashflow', 'need-one-month', '>= 30 days of data coverage');
  }

  const byMonth = new Map<string, { income: bigint; expense: bigint; txIds: string[] }>();
  for (const tx of txs) {
    const d = new Date(tx.atMs);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    let bucket = byMonth.get(key);
    if (!bucket) {
      bucket = { income: 0n, expense: 0n, txIds: [] };
      byMonth.set(key, bucket);
    }
    if (tx.kind === 'income') bucket.income += txMicro(tx);
    else bucket.expense += txMicro(tx);
    bucket.txIds.push(tx.id);
  }

  const months: MonthFlow[] = [...byMonth.keys()].sort().map((monthKey) => {
    const b = byMonth.get(monthKey)!;
    const net = b.income - b.expense;
    return {
      monthKey,
      incomeMinor: microToMinorStr(b.income),
      expenseMinor: microToMinorStr(b.expense),
      netMinor: signedMicroToMinorStr(net),
      savingsRatePercent:
        b.income > 0n ? round1(Number(net) * 100 / Number(b.income)) : null,
      txIds: b.txIds,
    };
  });

  const evidence: EngineEvidence[] = months.map((m) => ({
    kind: 'sum',
    metric: `cashflow.net.${m.monthKey}`,
    value: Number(m.netMinor),
    window: { from: txs[0].atMs as UnixMs, to: txs[txs.length - 1].atMs as UnixMs },
    spaceId: '',
    txIds: m.txIds,
    values: [m.incomeMinor, m.expenseMinor, m.netMinor],
  }));

  return { status: 'ok', analysis: 'cashflow', months, evidence };
}

/* ==================== تحليل 2: تفصيل الفئات وأكبر التغيّرات ==================== */

export function categoryChanges(txs: FinancialTx[]): CategoriesResult {
  if (txs.length === 0) {
    return insufficient('categories', 'need-two-periods', 'data in two periods at least');
  }
  const from = txs[0].atMs;
  const to = txs[txs.length - 1].atMs;
  const split = from + Math.floor((to - from) / 2);
  const prev = txs.filter((t) => t.atMs < split);
  const curr = txs.filter((t) => t.atMs >= split);
  if (prev.length === 0 || curr.length === 0) {
    return insufficient('categories', 'need-two-periods', 'data in two periods at least');
  }

  const accumulate = (set: FinancialTx[]) => {
    const totals = new Map<string, { micro: bigint; txIds: string[] }>();
    for (const tx of set) {
      let bucket = totals.get(tx.category);
      if (!bucket) {
        bucket = { micro: 0n, txIds: [] };
        totals.set(tx.category, bucket);
      }
      bucket.micro += txMicro(tx);
      bucket.txIds.push(tx.id);
    }
    return totals;
  };

  const prevTotals = accumulate(prev);
  const currTotals = accumulate(curr);
  const categories = new Set<string>([...prevTotals.keys(), ...currTotals.keys()]);

  const changes: CategoryChange[] = [...categories].map((category) => {
    const p = prevTotals.get(category);
    const c = currTotals.get(category);
    const prevMicro = p?.micro ?? 0n;
    const currMicro = c?.micro ?? 0n;
    const delta = currMicro - prevMicro;
    return {
      category,
      prevMinor: microToMinorStr(prevMicro),
      currMinor: microToMinorStr(currMicro),
      // الفرق بنفس تسمية micro الموقّعة (بلا float)
      changeMinor: signedMicroToMinorStr(delta),
      txIds: [...(p?.txIds ?? []), ...(c?.txIds ?? [])],
    };
  });

  // ترتيب حتمي: أكبر |تغيّر| أولاً ثم الفئة أبجدياً عند التساوي
  changes.sort((a, b) => {
    const absA = bi(a.changeMinor) < 0n ? -bi(a.changeMinor) : bi(a.changeMinor);
    const absB = bi(b.changeMinor) < 0n ? -bi(b.changeMinor) : bi(b.changeMinor);
    if (absA !== absB) return absA > absB ? -1 : 1;
    return a.category < b.category ? -1 : a.category > b.category ? 1 : 0;
  });

  const evidence: EngineEvidence[] = changes.slice(0, 5).map((c) => ({
    kind: 'trend',
    metric: `category.change.${c.category}`,
    value: Number(c.changeMinor),
    window: { from: from as UnixMs, to: to as UnixMs },
    spaceId: '',
    txIds: c.txIds,
    values: [c.prevMinor, c.currMinor, c.changeMinor],
  }));

  return {
    status: 'ok',
    analysis: 'categories',
    periodSplitMs: split,
    changes: changes.slice(0, 5),
    evidence,
  };
}

/* ==================== تحليل 3: معدل الحرق اليومي وفترة الكفاية ==================== */

export function runwayAnalysis(txs: FinancialTx[], balanceMinor?: string): RunwayResult {
  if (txs.length === 0) {
    return insufficient('runway', 'need-30-days', '>= 30 days of data coverage');
  }
  const span = txs[txs.length - 1].atMs - txs[0].atMs;
  if (span < MIN_SPAN_MS) {
    return insufficient('runway', 'need-30-days', '>= 30 days of data coverage');
  }
  const days = Math.max(1, Math.ceil(span / DAY_MS));
  let totalExpense = 0n;
  const expenseIds: string[] = [];
  for (const tx of txs) {
    if (tx.kind === 'expense') {
      totalExpense += txMicro(tx);
      expenseIds.push(tx.id);
    }
  }
  const burnPerDayMicro = totalExpense / BigInt(days);
  const projected30 = burnPerDayMicro * 30n;
  const projected90 = burnPerDayMicro * 90n;

  let runwayDays: number | null = null;
  if (balanceMinor !== undefined && isDigitsString(balanceMinor) && burnPerDayMicro > 0n) {
    const balanceMicro = bi(balanceMinor) * BigInt(MICRO_SCALE);
    runwayDays = Number(balanceMicro / burnPerDayMicro);
  }

  const data: RunwayData = {
    days,
    totalExpenseMinor: microToMinorStr(totalExpense),
    burnPerDayMinor: microToMinorStr(burnPerDayMicro),
    projected30Minor: microToMinorStr(projected30),
    projected90Minor: microToMinorStr(projected90),
    runwayDays,
  };

  const evidence: EngineEvidence[] = [
    {
      kind: 'sum',
      metric: 'runway.total-expense',
      value: Number(data.totalExpenseMinor),
      window: { from: txs[0].atMs as UnixMs, to: txs[txs.length - 1].atMs as UnixMs },
      spaceId: '',
      txIds: expenseIds,
      values: [data.totalExpenseMinor, data.burnPerDayMinor],
    },
    {
      kind: 'ratio',
      metric: 'runway.burn-per-day',
      value: Number(data.burnPerDayMinor),
      window: { from: txs[0].atMs as UnixMs, to: txs[txs.length - 1].atMs as UnixMs },
      spaceId: '',
      txIds: [],
      values: [String(days)],
    },
  ];

  return { status: 'ok', analysis: 'runway', data, evidence };
}

/* ==================== تحليل 4: الالتزامات والفواتير المتكررة ==================== */

/**
 * نفس الطرف/الوصف + مبلغ ضمن هامش سماح 10% (مقارنة ضرب صحيحة)
 * + انتظام الفواصل (أقصى-أدنى ≤ 10% من الأدنى) + ≥ 4 ظهورات (= ≥ 3 دورات).
 */
export function recurringObligations(txs: FinancialTx[]): RecurringResult {
  const expenses = txs.filter((t) => t.kind === 'expense');
  const groups = new Map<string, FinancialTx[]>();
  for (const tx of expenses) {
    const key =
      (tx.counterparty ?? '').trim() ||
      (tx.description ?? '').trim() ||
      `category:${tx.category}`;
    const list = groups.get(key);
    if (list) list.push(tx);
    else groups.set(key, [tx]);
  }

  let anyGroupReachedMinOccurrences = false;
  const series: RecurringSeries[] = [];

  for (const key of [...groups.keys()].sort()) {
    const list = groups.get(key)!; // مرتبة زمنياً لأن `txs` مرتبة حتمياً
    if (list.length < RECURRING_MIN_OCCURRENCIES) continue;
    anyGroupReachedMinOccurrences = true;

    const amounts = list.map((t) => bi(t.amountMinor));
    const ref = amounts[0];
    const withinTolerance = amounts.every((a) => {
      const diff = a > ref ? a - ref : ref - a;
      return diff * TOLERANCE_MULT <= ref;
    });
    if (!withinTolerance) continue;

    const gaps: bigint[] = [];
    for (let i = 1; i < list.length; i += 1) {
      gaps.push(BigInt(list[i].atMs - list[i - 1].atMs));
    }
    const minGap = gaps.reduce((m, g) => (g < m ? g : m), gaps[0]);
    const maxGap = gaps.reduce((m, g) => (g > m ? g : m), gaps[0]);
    if (minGap <= 0n || (maxGap - minGap) * TOLERANCE_MULT > minGap) continue;

    const avgGapMs = gaps.reduce((s, g) => s + g, 0n) / BigInt(gaps.length);
    series.push({
      key,
      occurrences: list.length,
      amountMinor: list[0].amountMinor,
      avgIntervalDays: round1(Number(avgGapMs) / DAY_MS),
      firstAtMs: list[0].atMs,
      lastAtMs: list[list.length - 1].atMs,
      txIds: list.map((t) => t.id),
    });
  }

  if (!anyGroupReachedMinOccurrences) {
    return insufficient(
      'recurring',
      'need-3-cycles',
      '>= 4 occurrences (>= 3 regular cycles) for at least one counterparty'
    );
  }

  const evidence: EngineEvidence[] = series.map((s) => ({
    kind: 'count',
    metric: `recurring.${s.key}`,
    value: s.occurrences,
    window: { from: s.firstAtMs as UnixMs, to: s.lastAtMs as UnixMs },
    spaceId: '',
    txIds: s.txIds,
    values: [s.amountMinor, String(Math.round(s.avgIntervalDays))],
  }));

  return { status: 'ok', analysis: 'recurring', series, evidence };
}

/* ==================== تحليل 5: كشف الشذوذ الإحصائي μ + 3σ ==================== */

/**
 * لكل حركة ضمن فئة (n ≥ 8): تُحسب μ وσ على **بقية** الحركات (leave-one-out)
 * كي لا يحجب الشذوذ نفسه إحصاءاته — وبدونه يستحيل رياضياً كشف أي شذوذ عند
 * n=8 (أقصى z ممكن لنقطة معزولة هو (n−1)/√n ≈ 2.47 < 3).
 *
 * الحكم الصحيح تماماً بـ BigInt بلا أي sqrt أو float:
 *   v > μ_r + 3σ_r  ⇔  m·(m·v − S_r)² > 9·Σ(m·x_j − S_r)²   حيث m = n−1، S_r = مجموع البقية
 * التساوي (على الحد بالضبط) لا يُعدّ شذوذلاً (الشرط `>` صارم).
 */
export function spendingAnomalies(txs: FinancialTx[]): AnomalyResult {
  const expenses = txs.filter((t) => t.kind === 'expense');
  const byCategory = new Map<string, FinancialTx[]>();
  for (const tx of expenses) {
    const list = byCategory.get(tx.category);
    if (list) list.push(tx);
    else byCategory.set(tx.category, [tx]);
  }

  const eligible = [...byCategory.keys()].sort().filter((c) => byCategory.get(c)!.length >= ANOMALY_MIN_SAMPLES);
  if (eligible.length === 0) {
    return insufficient(
      'anomaly',
      'need-8-samples',
      '>= 8 expense transactions in at least one category'
    );
  }

  const entries: AnomalyEntry[] = [];
  for (const category of eligible) {
    const list = byCategory.get(category)!;
    const values = list.map(t => txMicro(t));
    const n = BigInt(values.length);
    const total = values.reduce((s, v) => s + v, 0n);

    for (let i = 0; i < list.length; i += 1) {
      const m = n - 1n; // 7 عند n=8
      const v = values[i];
      const sRest = total - v;
      const lhs = m * (m * v - sRest) ** 2n;
      let restSumSq = 0n;
      for (let j = 0; j < values.length; j += 1) {
        if (j === i) continue;
        const d = m * values[j] - sRest;
        restSumSq += d * d;
      }
      const rhs = 9n * restSumSq;
      if (lhs > rhs) {
        // الدرجة المعيارية التقديرية للعرض فقط — الحكم أعلاه BigInt دقيق
        const muRest = Number(sRest) / Number(m);
        const sdRest = Math.sqrt(Number(restSumSq) / (Number(m) ** 3));
        entries.push({
          txId: list[i].id,
          category,
          amountMinor: microToMinorStr(v),
          zScoreApprox: sdRest > 0 ? round1((Number(v) - muRest) / sdRest) : null,
        });
      }
    }
  }

  // ترتيب حتمي: z تنازلياً ثم المعرف
  entries.sort((a, b) => {
    const za = a.zScoreApprox ?? -Infinity;
    const zb = b.zScoreApprox ?? -Infinity;
    if (za !== zb) return zb - za;
    return a.txId < b.txId ? -1 : a.txId > b.txId ? 1 : 0;
  });

  const evidence: EngineEvidence[] = entries.map((e) => ({
    kind: 'anomaly',
    metric: `anomaly.${e.category}.${e.txId}`,
    value: Number(e.amountMinor),
    window: { from: 0 as UnixMs, to: 0 as UnixMs },
    spaceId: '',
    txIds: [e.txId],
    values: [e.amountMinor],
  }));

  return { status: 'ok', analysis: 'anomaly', entries, evidence };
}

/* ==================== تحليل 6: متابعة تقدم الميزانيات ==================== */

export function budgetProgress(
  txs: FinancialTx[],
  budgets?: Record<string, string>
): BudgetResult {
  if (!budgets || Object.keys(budgets).length === 0) {
    return insufficient('budget', 'no-budgets', 'at least one configured budget limit');
  }

  const spent = new Map<string, bigint>();
  const spentIds = new Map<string, string[]>();
  for (const tx of txs) {
    if (tx.kind !== 'expense') continue;
    spent.set(tx.category, (spent.get(tx.category) ?? 0n) + txMicro(tx));
    const ids = spentIds.get(tx.category);
    if (ids) ids.push(tx.id);
    else spentIds.set(tx.category, [tx.id]);
  }

  const progress: BudgetProgress[] = Object.keys(budgets)
    .sort()
    .map((category) => {
      const limitMicro = bi(budgets[category]) * BigInt(MICRO_SCALE);
      const spentMicro = spent.get(category) ?? 0n;
      return {
        category,
        spentMinor: microToMinorStr(spentMicro),
        limitMinor: budgets[category],
        percentUsed:
          limitMicro > 0n
            ? round1((Number(spentMicro) * 100) / Number(limitMicro))
            : 0,
        over: spentMicro > limitMicro,
      };
    });

  const evidence: EngineEvidence[] = progress.map((p) => ({
    kind: 'ratio',
    metric: `budget.used.${p.category}`,
    value: p.percentUsed,
    window: {
      from: (txs[0]?.atMs ?? 0) as UnixMs,
      to: (txs[txs.length - 1]?.atMs ?? 0) as UnixMs,
    },
    spaceId: '',
    txIds: spentIds.get(p.category) ?? [],
    values: [p.spentMinor, p.limitMinor],
  }));

  return { status: 'ok', analysis: 'budget', progress, evidence };
}

/* ==================== التشغيل الكامل الحتمي ==================== */

export function computeInsights(input: InsightsInput): InsightsRunResult {
  const txs = sortTxDeterministic(input.transactions);
  const window =
    txs.length > 0 ? { from: txs[0].atMs, to: txs[txs.length - 1].atMs } : null;

  return {
    spaceId: input.spaceId,
    generatedAtMs: input.nowMs,
    txCount: txs.length,
    window,
    cashflow: monthlyCashflow(txs),
    categories: categoryChanges(txs),
    runway: runwayAnalysis(txs, input.balanceMinor),
    recurring: recurringObligations(txs),
    anomaly: spendingAnomalies(txs),
    budget: budgetProgress(txs, input.budgets),
  };
}

/* ==================== الإسقاط إلى عقد Insight ==================== */

function toContractEvidence(e: EngineEvidence[], spaceId: string): InsightEvidence[] {
  return e.map(({ txIds: _txIds, values: _values, ...rest }) => ({
    ...rest,
    spaceId,
  }));
}

function makeId(parts: unknown[]): string {
  return `ins-${fnv1aHex(JSON.stringify(parts))}`;
}

/**
 * يبني قائمة `Insight` من نتيجة التشغيل — حتمي: المعرفات مولّدة من محتوى
 * التحليل (FNV-1a) و`createdAt` من الوقت المحقون `nowMs` فقط.
 */
export function buildInsights(
  result: InsightsRunResult,
  nowMs: number
): { insights: Insight[]; insufficient: Insufficient[] } {
  const insights: Insight[] = [];
  const insufficientList: Insufficient[] = [];
  const spaceId = result.spaceId;
  const createdAt = nowMs as unknown as UnixMs;

  const push = (
    kind: Insight['kind'],
    title: string,
    description: string,
    severity: Insight['severity'],
    actionable: boolean,
    evidence: EngineEvidence[],
    idParts: unknown[]
  ): void => {
    insights.push({
      id: makeId([kind, title, description, idParts]),
      kind,
      title,
      description,
      severity,
      evidence: toContractEvidence(evidence, spaceId),
      actionable,
      createdAt,
    });
  };

  for (const r of [
    result.cashflow,
    result.categories,
    result.runway,
    result.recurring,
    result.anomaly,
    result.budget,
  ]) {
    if (r.status === 'insufficient-data') insufficientList.push(r);
  }

  if (result.cashflow.status === 'ok') {
    const latest = result.cashflow.months[result.cashflow.months.length - 1];
    if (latest) {
      const rate =
        latest.savingsRatePercent !== null ? `، معدل الادخار ${latest.savingsRatePercent}%` : '';
      push(
        latest.netMinor.startsWith('-') ? 'spending' : 'savings',
        `التدفق النقدي — ${latest.monthKey}`,
        `الدخل ${formatGrouped(latest.incomeMinor)}، المصروف ${formatGrouped(
          latest.expenseMinor
        )}، الصافي ${formatGrouped(latest.netMinor)}${rate}.`,
        latest.netMinor.startsWith('-') ? 'warning' : 'info',
        false,
        result.cashflow.evidence.filter((e) => e.metric.includes(latest.monthKey)),
        [latest.monthKey, latest.incomeMinor, latest.expenseMinor]
      );
    }
  }

  if (result.categories.status === 'ok' && result.categories.changes.length > 0) {
    const top = result.categories.changes[0];
    push(
      'spending',
      'أكبر تغيّر في الفئات',
      `فئة «${top.category}» تغيّرت بمقدار ${formatGrouped(top.changeMinor)} مقارنة بالفترة السابقة.`,
      'info',
      false,
      result.categories.evidence.filter((e) => e.metric === `category.change.${top.category}`),
      [top.category, top.changeMinor]
    );
  }

  if (result.runway.status === 'ok') {
    const d = result.runway.data;
    const short = d.runwayDays !== null && d.runwayDays < 30;
    push(
      'spending',
      'معدل الحرق اليومي وفترة الكفاية',
      `الحرق اليومي ${formatGrouped(d.burnPerDayMinor)} خلال ${d.days} يوماً؛ التكلفة المتوقعة لـ30 يوماً ${formatGrouped(
        d.projected30Minor
      )} ولـ90 يوماً ${formatGrouped(d.projected90Minor)}.` +
        (d.runwayDays !== null ? ` أيام الكفاية المتوقعة: ${d.runwayDays}.` : ''),
      short ? 'warning' : 'info',
      short,
      result.runway.evidence,
      [d.days, d.burnPerDayMinor, d.runwayDays ?? 'na']
    );
  }

  if (result.recurring.status === 'ok') {
    for (const s of result.recurring.series) {
      push(
        'pattern',
        'التزام متكرر',
        `«${s.key}» تكرر ${s.occurrences} دفعات بمبلغ ${formatGrouped(s.amountMinor)} بفاصل ~${s.avgIntervalDays} يوم.`,
        'info',
        true,
        result.recurring.evidence.filter((e) => e.metric === `recurring.${s.key}`),
        [s.key, s.occurrences, s.amountMinor]
      );
    }
  }

  if (result.anomaly.status === 'ok') {
    for (const e of result.anomaly.entries) {
      push(
        'spending',
        'إنفاق شاذ',
        `حركة بمبلغ ${formatGrouped(e.amountMinor)} في فئة «${e.category}» تتجاوز الحد الإحصائي (μ + 3σ).`,
        'warning',
        false,
        result.anomaly.evidence.filter((ev) => ev.metric === `anomaly.${e.category}.${e.txId}`),
        [e.txId, e.amountMinor]
      );
    }
  }

  if (result.budget.status === 'ok') {
    for (const p of result.budget.progress) {
      push(
        'budget',
        `ميزانية ${p.category}`,
        `استُهلك ${p.percentUsed}% من سقف ${formatGrouped(p.limitMinor)} (المنصرف ${formatGrouped(p.spentMinor)}).`,
        p.over ? 'warning' : 'info',
        p.over,
        result.budget.evidence.filter((e) => e.metric === `budget.used.${p.category}`),
        [p.category, p.spentMinor, p.limitMinor]
      );
    }
  }

  return { insights, insufficient: insufficientList };
}

/* ==================== محوّل CacheReader ==================== */

export class InsightsDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InsightsDataError';
  }
}

function pick(row: Record<string, unknown>, camel: string, snake: string): unknown {
  return row[camel] !== undefined ? row[camel] : row[snake];
}

/**
 * يقرأ الحركات عبر عقد `CacheReader` فقط.
 * الافتراض الموثّق: السجل المخزَّن `decrypted` إما مصفوفة حركات أو كائن
 * `{ transactions: [...] }`، وكل حركة تحمل الحقول أعلاه (بأسماء camelCase أو
 * snake_case كما في الجداول). أي صف غير صالح يرفع `InsightsDataError` صراحة —
 * لا تخمين ولا تخطٍ صامت.
 */
export async function readTransactions(
  reader: CacheReader,
  query: NormalizedQuery
): Promise<FinancialTx[]> {
  const record = await reader.get(query);
  if (record === null) return [];
  const payload = record.decrypted as unknown;
  const rows: unknown = Array.isArray(payload)
    ? payload
    : ((payload as { transactions?: unknown } | null)?.transactions ?? null);
  if (!Array.isArray(rows)) {
    throw new InsightsDataError('cache record decrypted payload is not a transaction list');
  }
  return rows.map((raw, index) => {
    if (typeof raw !== 'object' || raw === null) {
      throw new InsightsDataError(`transaction row #${index} is not an object`);
    }
    const row = raw as Record<string, unknown>;
    const id = pick(row, 'id', 'id');
    const kind = pick(row, 'kind', 'kind');
    const amountMinor = pick(row, 'amountMinor', 'amount_minor');
    const currency = pick(row, 'currency', 'currency');
    const rateScaled = pick(row, 'rateScaled', 'rate_scaled');
    const atMs = pick(row, 'atMs', 'at_ms');
    const category = pick(row, 'category', 'category');
    const counterparty = pick(row, 'counterparty', 'counterparty');
    const description = pick(row, 'description', 'description');

    if (typeof id !== 'string' || id.length === 0) {
      throw new InsightsDataError(`transaction row #${index}: invalid id`);
    }
    if (kind !== 'income' && kind !== 'expense') {
      throw new InsightsDataError(`transaction ${id}: invalid kind`);
    }
    if (!isDigitsString(amountMinor) || !isDigitsString(rateScaled)) {
      throw new InsightsDataError(
        `transaction ${id}: amountMinor/rateScaled must be BigInt-safe strings`
      );
    }
    if (typeof atMs !== 'number' || !Number.isFinite(atMs)) {
      throw new InsightsDataError(`transaction ${id}: invalid atMs`);
    }
    if (typeof currency !== 'string' || typeof category !== 'string') {
      throw new InsightsDataError(`transaction ${id}: invalid currency/category`);
    }
    return {
      id,
      kind,
      amountMinor,
      currency,
      rateScaled,
      atMs: Math.trunc(atMs),
      category,
      counterparty: typeof counterparty === 'string' ? counterparty : undefined,
      description: typeof description === 'string' ? description : undefined,
    };
  });
}

/* ==================== درز القارئ (للقسم/MVP wiring) ==================== */

let insightsReader: CacheReader | null = null;

export function setInsightsCacheReader(reader: CacheReader | null): void {
  insightsReader = reader;
}

export function getInsightsCacheReader(): CacheReader | null {
  return insightsReader;
}

export function __resetInsightsCacheReaderForTests(): void {
  insightsReader = null;
}