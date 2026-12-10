/**
 * اختبارات WS-F — محرك الإحصاءات المالية الحتمي + السارد العربي + هجرة 0045
 *
 * يغطي صراحةً متطلبات المواصفة:
 *  ١) الحتمية: نفس المدخل ⇒ تشغيلان ⇒ مخرجات متطابقة (JSON.stringify)،
 *     واستقرار الترتيب بغضّ النظر عن ترتيب الإدخال.
 *  ٢) حفظ المجاميع والعملات: BigInt دقيق (قيم > 2^53 + عملات بأسعار تاريخية)
 *     وبلا أي NaN.
 *  ٣) تطبيع الأسعار التاريخية: سعر كل حركة وقت حدوثها (وليس سعر اليوم).
 *  ٤) عتبات «بيانات غير كافية»: التدفق (<30 يوماً)، الفترتان، runway (<30 يوماً)،
 *     التكرار (<4 ظهورات = <3 دورات)، الشذوذ (n<8)، الميزانيات (بلا حدود).
 *  ٥) الشذوذ μ+3σ: كشف حالة واضحة + حالة حدية بالضبط عند n=8 (الشرط `>` صارم).
 *  ٦) السارد العربي: حتمي + تقديم صادق كـ «تحليل إحصائي محلي».
 *  ٧) هجرة 0045: up/down عبر مقبض وهمي (نمط ws-a) + تمرير DDL عبر FakeSqlite.
 *  ٨) محوّل CacheReader: صحة/فشل صريح بلا تخطٍ صامت.
 */

import {
  ANOMALY_MIN_SAMPLES,
  buildInsights,
  computeInsights,
  FinancialTx,
  InsightsDataError,
  monthlyCashflow,
  readTransactions,
  RECURRING_MIN_OCCURRENCIES,
  spendingAnomalies,
} from '../../insights/engine/financialStatsEngine';
import { LOCAL_ANALYSIS_BADGE, narrate } from '../../insights/narrator/arabicInsightNarrator';
import { migration_0045_insights } from '../../db/migrations/0045_insights';
import { createFakeSqlite } from '../../db/__tests__/fake-sqlite';
import {
  CacheReader,
  CachedRecord,
  Insight,
  MigrationContext,
  NormalizedQuery,
  UnixMs,
} from '../../core/contracts';
import { __resetFlagsForTests, __setFlagsForTests, flags } from '../../core/flags';

/* ==================== أدوات ==================== */

const DAY = 86_400_000;
const BASE = Date.UTC(2025, 0, 1);
const NOW = Date.UTC(2025, 2, 1, 12, 0, 0);
const SPACE = 'space-f';

function tx(over: Partial<FinancialTx> & { id: string; atMs: number }): FinancialTx {
  return {
    kind: 'expense',
    amountMinor: '1000',
    currency: 'SYP',
    rateScaled: '1000000',
    category: 'food',
    ...over,
  };
}

/**
 * مجموعة مختلطة غنية (60 يوماً): دخل دوري + فئتان + التزام متكرر كل 10 أيام
 * + قمة إنفاق شاذة — تُستخدم لاختبارات الحتمية والإسقاط والسرد.
 */
function mixedDataset(): FinancialTx[] {
  const out: FinancialTx[] = [];
  for (let i = 0; i < 60; i += 1) {
    const atMs = BASE + i * DAY;
    if (i % 15 === 0) {
      out.push(tx({ id: `t${i}`, atMs, kind: 'income', amountMinor: '250000', category: 'salary' }));
      continue;
    }
    if (i % 10 === 4) {
      out.push(
        tx({ id: `t${i}`, atMs, amountMinor: '5000', category: 'utilities', counterparty: 'internet-co' })
      );
      continue;
    }
    out.push(
      tx({
        id: `t${i}`,
        atMs,
        amountMinor: i % 2 === 0 ? '1000' : '2000',
        category: i % 2 === 0 ? 'food' : 'transport',
      })
    );
  }
  out.push(tx({ id: 'tSpike', atMs: BASE + 5 * DAY, amountMinor: '900000', category: 'food' }));
  return out;
}

function fakeCachedRecord(decrypted: unknown): CachedRecord {
  return {
    id: 'rec-1',
    spaceId: SPACE,
    table: 'transactions',
    data: new Uint8Array(0),
    rowMac: '00' as CachedRecord['rowMac'],
    createdAt: BASE as UnixMs,
    decrypted,
    expiresAt: (BASE + DAY) as UnixMs,
  };
}

function fakeReader(payload: unknown | null): CacheReader {
  return {
    async get() {
      return payload === null ? null : fakeCachedRecord(payload);
    },
    async set() {},
    async invalidate() {},
  };
}

const TEST_QUERY: NormalizedQuery = {
  sql: 'SELECT * FROM transactions WHERE space_id = ?',
  params: [SPACE],
  tables: ['transactions'],
  spaceId: SPACE,
};

beforeEach(() => {
  __resetFlagsForTests();
});

/* ==================== ١) الحتمية ==================== */

describe('الحتمية — نفس المدخل ⇒ نفس المخرجات بايت-بايت', () => {
  test('تشغيلان كاملان (compute + build) متطابقان JSON.stringify', () => {
    const input = { spaceId: SPACE, transactions: mixedDataset(), nowMs: NOW };
    const a = buildInsights(computeInsights(input), NOW);
    const b = buildInsights(computeInsights(input), NOW);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a.insights.length > 0)).toBe('true');
  });

  test('ترتيب الإدخال المعكوس لا يغيّر النتيجة (ترتيب زمني-معرفي حتمي)', () => {
    const base = mixedDataset();
    const reversed = base.slice().reverse();
    const r1 = computeInsights({ spaceId: SPACE, transactions: base, nowMs: NOW });
    const r2 = computeInsights({ spaceId: SPACE, transactions: reversed, nowMs: NOW });
    expect(JSON.stringify(r1)).toBe(JSON.stringify(r2));
  });
});

/* ==================== ٢) حفظ المجاميع والعملات (BigInt) ==================== */

describe(' المجاميع الدقيقة — BigInt بلا فقدان دقة وبلا NaN', () => {
  test('قيم أكبر من 2^53 وعملات متعددة: المجموع سلسلة BigInt مضبوطة', () => {
    const huge = '9007199254740993'; // 2^53 + 1 — يفقد الدقة كـ Number
    const txs = [
      tx({ id: 'h1', atMs: BASE, kind: 'expense', amountMinor: huge, currency: 'USD', rateScaled: '3000000000000' }),
      tx({ id: 'h2', atMs: BASE + 15 * DAY, kind: 'expense', amountMinor: huge, currency: 'USD', rateScaled: '3000000000000' }),
      tx({ id: 'h3', atMs: BASE + 30 * DAY, kind: 'expense', amountMinor: '1', currency: 'SYP', rateScaled: '1000000' }),
    ];
    const res = monthlyCashflow(txs);
    expect(res.status).toBe('ok');
    if (res.status !== 'ok') return;
    const expectedMinor = (
      (BigInt(huge) * 3000000000000n * 2n + 1000000n) / 1000000n
    ).toString();
    expect(res.months[0].expenseMinor).toBe(expectedMinor);
    // إثبات أن المسار العددي كان سيفقد الدقة (لذا BigInt إلزامي)
    expect(String(Number(expectedMinor))).not.toBe(expectedMinor);
    // لا NaN في أي تمثيل
    expect(JSON.stringify(res)).not.toContain('NaN');
  });

  test('تطبيع الأسعار التاريخية: سعر كل حركة وقت حدوثها لا سعر اليوم', () => {
    // حركة بسعر قديم (12,000) وحركة بسعر جديد (15,000) لنفس العملة
    const txs = [
      tx({ id: 'fx-old', atMs: BASE, kind: 'expense', amountMinor: '100', currency: 'USD', rateScaled: '12000000000' }),
      tx({ id: 'fx-new', atMs: BASE + 30 * DAY, kind: 'expense', amountMinor: '100', currency: 'USD', rateScaled: '15000000000' }),
    ];
    const res = monthlyCashflow(txs);
    expect(res.status).toBe('ok');
    if (res.status !== 'ok') return;
    // 100×12000 + 100×15000 = 2,700,000 — ولو استُخدم سعر اليوم (15000) لكان 3,000,000
    expect(res.months[0].expenseMinor).toBe('2700000');
    expect(res.months[0].expenseMinor).not.toBe('3000000');
  });
});

/* ==================== ٣) عتبات «بيانات غير كافية» ==================== */

describe('عتبات البيانات غير الكافية — حالة صريحة وبلا أرقام', () => {
  test('التدفق النقدي: تغطية أقل من 30 يوماً ⇒ insufficient-data', () => {
    const txs = Array.from({ length: 15 }, (_, i) =>
      tx({ id: `c${i}`, atMs: BASE + i * DAY, amountMinor: '1000' })
    );
    const res = monthlyCashflow(txs);
    expect(res.status).toBe('insufficient-data');
    if (res.status === 'insufficient-data') {
      expect(res.analysis).toBe('cashflow');
      expect(res.reason).toBe('need-one-month');
      expect(res.required).toContain('30');
    }
    expect('months' in res).toBe(false);
  });

  test('الفئتان: حركة ليوم واحد ⇒ insufficient-data (تحتاج فترتين)', () => {
    const txs = Array.from({ length: 5 }, (_, i) =>
      tx({ id: `p${i}`, atMs: BASE, amountMinor: '1000' })
    );
    const res = computeInsights({ spaceId: SPACE, transactions: txs, nowMs: NOW });
    expect(res.categories.status).toBe('insufficient-data');
    if (res.categories.status === 'insufficient-data') {
      expect(res.categories.reason).toBe('need-two-periods');
    }
  });

  test('runway: أقل من 30 يوماً ⇒ insufficient-data', () => {
    const txs = Array.from({ length: 10 }, (_, i) =>
      tx({ id: `r${i}`, atMs: BASE + i * DAY, amountMinor: '1000' })
    );
    const res = computeInsights({ spaceId: SPACE, transactions: txs, nowMs: NOW });
    expect(res.runway.status).toBe('insufficient-data');
    if (res.runway.status === 'insufficient-data') {
      expect(res.runway.reason).toBe('need-30-days');
    }
    expect('data' in res.runway).toBe(false);
  });

  test('التكرار: 3 ظهورات (< 4 = أقل من 3 دورات) ⇒ insufficient-data', () => {
    const txs = [0, 1, 2].map((i) =>
      tx({ id: `b${i}`, atMs: BASE + i * 30 * DAY, amountMinor: '5000', counterparty: 'electric-co' })
    );
    const res = computeInsights({ spaceId: SPACE, transactions: txs, nowMs: NOW });
    expect(res.recurring.status).toBe('insufficient-data');
    if (res.recurring.status === 'insufficient-data') {
      expect(res.recurring.reason).toBe('need-3-cycles');
    }
    expect('series' in res.recurring).toBe(false);
    expect(RECURRING_MIN_OCCURRENCIES).toBe(4);
  });

  test('الشذوذ: فئة بعدد 7 (< 8) ⇒ insufficient-data بلا تخمين', () => {
    const txs = [24000, 25000, 26000, 27000, 28000, 29000, 30000].map((amount, i) =>
      tx({ id: `a${i}`, atMs: BASE + i * DAY, amountMinor: String(amount) })
    );
    const res = spendingAnomalies(txs);
    expect(res.status).toBe('insufficient-data');
    if (res.status === 'insufficient-data') {
      expect(res.reason).toBe('need-8-samples');
    }
    expect('entries' in res).toBe(false);
    expect(ANOMALY_MIN_SAMPLES).toBe(8);
  });

  test('الميزانيات: بلا حدود مضبوطة ⇒ insufficient-data', () => {
    const txs = [tx({ id: 'm1', atMs: BASE, amountMinor: '1000' })];
    const res = computeInsights({ spaceId: SPACE, transactions: txs, nowMs: NOW });
    expect(res.budget.status).toBe('insufficient-data');
    if (res.budget.status === 'insufficient-data') {
      expect(res.budget.reason).toBe('no-budgets');
    }
  });
});

/* ==================== ٤) التحليلات الستة عند كفاية البيانات ==================== */

describe('التحليلات الستة — قيم صحيحة عند كفاية البيانات', () => {
  test('التدفق النقدي: دخل/مصروف/صافي/معدل ادخار لشهر كامل', () => {
    const txs = Array.from({ length: 31 }, (_, i) =>
      i % 10 === 0
        ? tx({ id: `f${i}`, atMs: BASE + i * DAY, kind: 'income', amountMinor: '250000', category: 'salary' })
        : tx({ id: `f${i}`, atMs: BASE + i * DAY, amountMinor: '1000' })
    );
    const res = monthlyCashflow(txs);
    expect(res.status).toBe('ok');
    if (res.status !== 'ok') return;
    expect(res.months.length).toBe(1);
    expect(res.months[0].monthKey).toBe('2025-01');
    expect(res.months[0].incomeMinor).toBe('1000000'); // 4 × 250000
    expect(res.months[0].expenseMinor).toBe('27000'); // 27 × 1000
    expect(res.months[0].netMinor).toBe('973000');
    expect(res.months[0].savingsRatePercent).toBe(97.3);
    expect(res.months[0].txIds.length).toBe(31);
    // الدليل قابل للتتبع: معرفات الحركات الفعلية والنافذة
    expect(res.evidence.length).toBe(1);
    expect(res.evidence[0].txIds.length).toBe(31);
    expect(res.evidence[0].values).toEqual(['1000000', '27000', '973000']);
  });

  test('الفئتان: أكبر تغيّر مقارنة بالفترة السابقة + كسر تعادل حتمي', () => {
    const txs: FinancialTx[] = [];
    // الفترة الأولى (30 حركة): طعام فقط
    for (let i = 0; i < 30; i += 1) {
      txs.push(tx({ id: `p${i}`, atMs: BASE + i * DAY, amountMinor: '1000', category: 'food' }));
    }
    // الفترة الثانية (30 حركة على 30 يوماً): 10 طعام + 10 مواصلات + 10 صحة
    for (let i = 0; i < 30; i += 1) {
      const atMs = BASE + (30 + i) * DAY;
      if (i % 3 === 0) {
        txs.push(tx({ id: `q${i}`, atMs, amountMinor: '1000', category: 'food' }));
      } else if (i % 3 === 1) {
        txs.push(tx({ id: `t${i}`, atMs, amountMinor: '2000', category: 'transport' }));
      } else {
        txs.push(tx({ id: `h${i}`, atMs, amountMinor: '500', category: 'health' }));
      }
    }
    const res = computeInsights({ spaceId: SPACE, transactions: txs, nowMs: NOW });
    expect(res.categories.status).toBe('ok');
    if (res.categories.status !== 'ok') return;
    // food: 30000 → 10000 = -20000؛ transport: 0 → 20000 = +20000 (تعادل |Δ| ⇒ أبجدي)
    expect(res.categories.changes[0].category).toBe('food');
    expect(res.categories.changes[0].changeMinor).toBe('-20000');
    const transport = res.categories.changes.find((c) => c.category === 'transport');
    expect(transport?.changeMinor).toBe('20000');
    const health = res.categories.changes.find((c) => c.category === 'health');
    expect(health?.changeMinor).toBe('5000');
  });

  test('runway: حرق يومي وتوقعات 30/90 وأيام كفاية عند حقن رصيد', () => {
    const txs = Array.from({ length: 31 }, (_, i) =>
      tx({ id: `w${i}`, atMs: BASE + i * DAY, amountMinor: '1000' })
    );
    const res = computeInsights({
      spaceId: SPACE,
      transactions: txs,
      nowMs: NOW,
      balanceMinor: '18000',
    });
    expect(res.runway.status).toBe('ok');
    if (res.runway.status !== 'ok') return;
    expect(res.runway.data.days).toBe(30);
    expect(res.runway.data.totalExpenseMinor).toBe('31000');
    expect(res.runway.data.burnPerDayMinor).toBe('1033'); // floor(31000/30) بالوحدات الصغرى
    // الحساب على وحدات micro الدقيقة: floor(31000×10^6/30)=1033333333 micro/يوم
    expect(res.runway.data.projected30Minor).toBe('30999'); // floor(1033333333×30/10^6)
    expect(res.runway.data.projected90Minor).toBe('92999');
    expect(res.runway.data.runwayDays).toBe(17); // floor(18000/1033)
  });

  test('التكرار: 4 دفعات منتظمة تُكشف كالتزام متكرر', () => {
    const txs = [0, 1, 2, 3].map((i) =>
      tx({
        id: `bill${i}`,
        atMs: BASE + i * 30 * DAY,
        amountMinor: ['5000', '5100', '4950', '5050'][i],
        counterparty: 'electric-co',
        category: 'utilities',
      })
    );
    const res = computeInsights({ spaceId: SPACE, transactions: txs, nowMs: NOW });
    expect(res.recurring.status).toBe('ok');
    if (res.recurring.status !== 'ok') return;
    expect(res.recurring.series.length).toBe(1);
    expect(res.recurring.series[0].key).toBe('electric-co');
    expect(res.recurring.series[0].occurrences).toBe(4);
    expect(res.recurring.series[0].amountMinor).toBe('5000');
    expect(res.recurring.series[0].avgIntervalDays).toBe(30);
    expect(res.recurring.series[0].txIds).toEqual(['bill0', 'bill1', 'bill2', 'bill3']);
  });

  test('التكرار: فواصل غير منتظمة أو مبلغ خارج هامش السماح ⇒ لا كشف', () => {
    const irregular = [0, 1, 61, 64].map((d, i) =>
      tx({ id: `g${i}`, atMs: BASE + d * DAY, amountMinor: '5000', counterparty: 'rent-co' })
    );
    const resA = computeInsights({ spaceId: SPACE, transactions: irregular, nowMs: NOW });
    expect(resA.recurring.status).toBe('ok');
    if (resA.recurring.status === 'ok') expect(resA.recurring.series.length).toBe(0);

    const amountSwing = [0, 1, 2, 3].map((i) =>
      tx({
        id: `s${i}`,
        atMs: BASE + i * 30 * DAY,
        amountMinor: i === 1 ? '9000' : '5000',
        counterparty: 'rent-co',
      })
    );
    const resB = computeInsights({ spaceId: SPACE, transactions: amountSwing, nowMs: NOW });
    expect(resB.recurring.status).toBe('ok');
    if (resB.recurring.status === 'ok') expect(resB.recurring.series.length).toBe(0);
  });

  test('الميزانيات: تقدم دقيق مع تجاوز', () => {
    const txs = Array.from({ length: 12 }, (_, i) =>
      tx({ id: `bg${i}`, atMs: BASE + i * DAY, amountMinor: '1000', category: 'food' })
    );
    const res = computeInsights({
      spaceId: SPACE,
      transactions: txs,
      nowMs: NOW,
      budgets: { food: '10000', health: '50000' },
    });
    expect(res.budget.status).toBe('ok');
    if (res.budget.status !== 'ok') return;
    expect(res.budget.progress.map((p) => p.category)).toEqual(['food', 'health']);
    expect(res.budget.progress[0]).toMatchObject({
      spentMinor: '12000',
      limitMinor: '10000',
      percentUsed: 120,
      over: true,
    });
    expect(res.budget.progress[1]).toMatchObject({ spentMinor: '0', percentUsed: 0, over: false });
  });
});

/* ==================== ٥) كشف الشذوذ μ + 3σ ==================== */

describe('كشف الشذوذ μ + 3σ — BigInt دقيق وحالة حدية صارمة', () => {
  const base8 = (spike: number) =>
    [24000, 25000, 26000, 27000, 28000, 29000, 30000, spike].map((amount, i) =>
      tx({ id: `an${i}`, atMs: BASE + i * DAY, amountMinor: String(amount) })
    );

  test('حالة حدية: n=8 والقيمة تساوي μ+3σ بالضبط (33000) ⇒ لا شذوذ (الشرط >)', () => {
    // rest = [24..30]k: μ=27k، σ=2k ⇒ الحد = 27k+3×2k = 33k بالضبط
    const res = spendingAnomalies(base8(33000));
    expect(res.status).toBe('ok');
    if (res.status !== 'ok') return;
    expect(res.entries.length).toBe(0);
  });

  test('حالة واضحة: 34000 > الحد ⇒ كشف واحد بـ z ≈ 3.5', () => {
    const res = spendingAnomalies(base8(34000));
    expect(res.status).toBe('ok');
    if (res.status !== 'ok') return;
    expect(res.entries.length).toBe(1);
    expect(res.entries[0].txId).toBe('an7');
    expect(res.entries[0].amountMinor).toBe('34000');
    expect(res.entries[0].zScoreApprox).toBe(3.5);
    expect(res.evidence[0].kind).toBe('anomaly');
    expect(res.evidence[0].txIds).toEqual(['an7']);
  });

  test('القمة في المجموعة المختلطة تُكشف ضمن فئتها', () => {
    const res = computeInsights({ spaceId: SPACE, transactions: mixedDataset(), nowMs: NOW });
    expect(res.anomaly.status).toBe('ok');
    if (res.anomaly.status !== 'ok') return;
    expect(res.anomaly.entries.some((e) => e.txId === 'tSpike')).toBe(true);
  });
});

/* ==================== ٦) الإسقاط إلى عقد Insight ==================== */

describe('buildInsights — معرفات حتمية وأدلة قابلة للتتبع', () => {
  test('ids مولّدة من المحتوى (FNV-1a) وcreatedAt من الوقت المحقون', () => {
    const result = computeInsights({ spaceId: SPACE, transactions: mixedDataset(), nowMs: NOW });
    const built = buildInsights(result, NOW);
    expect(built.insights.length).toBeGreaterThan(0);
    for (const insight of built.insights) {
      expect(insight.id).toMatch(/^ins-[0-9a-f]{8}$/);
      expect(insight.createdAt).toBe(NOW);
      expect(insight.evidence.length).toBeGreaterThan(0);
      for (const ev of insight.evidence) {
        expect(ev.spaceId).toBe(SPACE);
        expect(typeof ev.value).toBe('number');
        expect(Number.isFinite(ev.value)).toBe(true); // لا NaN في العقد
      }
    }
    // الأدلة الغنية (مع txIds) محفوظة في نتيجة المحرك للتتبع الكامل
    if (result.cashflow.status === 'ok') {
      const ids = new Set(mixedDataset().map((t) => t.id));
      for (const ev of result.cashflow.evidence) {
        for (const id of ev.txIds) expect(ids.has(id)).toBe(true);
      }
    }
  });

  test('التشغيلان يعطيان نفس الـ ids (حتمية المعرفات)', () => {
    const r1 = buildInsights(computeInsights({ spaceId: SPACE, transactions: mixedDataset(), nowMs: NOW }), NOW);
    const r2 = buildInsights(computeInsights({ spaceId: SPACE, transactions: mixedDataset(), nowMs: NOW }), NOW);
    expect(r1.insights.map((i) => i.id)).toEqual(r2.insights.map((i) => i.id));
  });

  test('قائمة غير الكافية صريحة: كل تحليل ناقص له إدخل باسمه وسببه', () => {
    // 3 حركات فقط: لا مجموعة تتجاوز عتبة التكرار (4 ظهورات)
    const txs = Array.from({ length: 3 }, (_, i) =>
      tx({ id: `z${i}`, atMs: BASE + i * DAY, amountMinor: '1000' })
    );
    const built = buildInsights(computeInsights({ spaceId: SPACE, transactions: txs, nowMs: NOW }), NOW);
    const reasons = built.insufficient.map((x) => x.reason).sort();
    expect(reasons).toContain('need-one-month');
    expect(reasons).toContain('need-30-days');
    expect(reasons).toContain('need-3-cycles');
    expect(reasons).toContain('need-8-samples');
    expect(reasons).toContain('no-budgets');
  });
});

/* ==================== ٧) السارد العربي ==================== */

describe('narrate — سرد عربي حتمي وصادق (تحليل محلي لا سحابي)', () => {
  test('نفس الرؤيا ⇒ نفس النص بايت-بايت، وبلا ادعاءات ذكاء سحابي/تنبؤ', () => {
    const built = buildInsights(
      computeInsights({ spaceId: SPACE, transactions: mixedDataset(), nowMs: NOW }),
      NOW
    );
    for (const insight of built.insights) {
      const text = narrate(insight);
      expect(text).toBe(narrate(insight));
      expect(text.length).toBeGreaterThan(10);
      expect(text).toContain('بدون إنترنت');
      expect(text).not.toContain('سحابي');
      expect(text).not.toContain('تنبؤ');
      expect(text).not.toContain('ذكاء اصطناعي');
    }
  });

  test('الوسم الثابت يقدّم الميزة بصدق', () => {
    expect(LOCAL_ANALYSIS_BADGE).toBe('تحليل إحصائي محلي — بدون إنترنت');
  });

  test('كل الأنواع تنتج نصاً حتمياً (بما فيها الاحتياطي)', () => {
    const kinds: Insight['kind'][] = ['spending', 'income', 'savings', 'debt', 'fx', 'budget', 'pattern'];
    for (const kind of kinds) {
      const fake: Insight = {
        id: `ins-test-${kind}`,
        kind,
        title: 'عنوان تجريبي',
        description: 'وصف تجريبي بمبلغ 1,000',
        severity: 'info',
        evidence: [
          {
            kind: 'sum',
            metric: 'test',
            value: 1,
            window: { from: BASE as UnixMs, to: (BASE + DAY) as UnixMs },
            spaceId: SPACE,
          },
        ],
        actionable: false,
        createdAt: NOW as UnixMs,
      };
      expect(narrate(fake)).toBe(narrate(fake));
      expect(narrate(fake)).toContain('بدون إنترنت');
    }
  });
});

/* ==================== ٨) هجرة 0045 ==================== */

describe('migration_0045_insights — up/down عبر مقبض وهمي', () => {
  test('الكيان: id وrunOrder كما طُلب', () => {
    expect(migration_0045_insights.id).toBe('swarm-0045-insights');
    expect(migration_0045_insights.runOrder).toBe(45);
  });

  test('up ينشئ insights_cache وinsight_runs بأعمدة TEXT للأرقام، وdown يحذفهما', async () => {
    const executed: string[] = [];
    const handle = {
      async execAsync(sql: string) {
        executed.push(sql);
      },
      async runAsync() {
        return { lastInsertRowId: 0, changes: 0 };
      },
      async getAllAsync() {
        return [];
      },
      async getFirstAsync() {
        return null;
      },
    };
    const ctx = { db: handle } as unknown as MigrationContext;
    await migration_0045_insights.up(ctx);
    const sql = executed.join('\n');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS insights_cache');
    expect(sql).toContain('id TEXT PRIMARY KEY NOT NULL');
    expect(sql).toContain("kind IN ('spending', 'income', 'savings', 'debt', 'fx', 'budget', 'pattern')");
    expect(sql).toContain("severity IN ('info', 'warning', 'critical')");
    expect(sql).toContain('evidence_json TEXT');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS insight_runs');
    // كل الأرقام المالية/العدّية الحساسة TEXT (سلاسل BigInt) لا REAL
    expect(sql).toContain('tx_count TEXT');
    expect(sql).not.toContain('REAL');
    await migration_0045_insights.down!(ctx);
    const downSql = executed.join('\n');
    expect(downSql).toContain('DROP TABLE IF EXISTS insights_cache;');
    expect(downSql).toContain('DROP TABLE IF EXISTS insight_runs;');
  });

  test('DDL يمر عبر FakeSqlite دون رمي (قبول الطبقة الوهمية)', async () => {
    const fake = createFakeSqlite();
    const ctx = { db: fake } as unknown as MigrationContext;
    await migration_0045_insights.up(ctx);
    expect(fake.statements.some((s) => s.includes('insights_cache'))).toBe(true);
    expect(fake.statements.some((s) => s.includes('insight_runs'))).toBe(true);
    await migration_0045_insights.down!(ctx);
    expect(fake.statements.filter((s) => s.startsWith('DROP')).length).toBe(2);
  });
});

/* ==================== ٩) محوّل CacheReader ==================== */

describe('readTransactions — القراءة عبر عقد CacheReader فقط', () => {
  test('سجل { transactions: [...] } بأعمدة snake_case ⇒ حركات مطبَّعة', async () => {
    const rows = [
      {
        id: 'db1',
        kind: 'expense',
        amount_minor: '1200',
        currency: 'SYP',
        rate_scaled: '1000000',
        at_ms: BASE,
        category: 'food',
        counterparty: null,
        description: null,
      },
    ];
    const out = await readTransactions(fakeReader({ transactions: rows }), TEST_QUERY);
    expect(out.length).toBe(1);
    expect(out[0]).toMatchObject({ id: 'db1', amountMinor: '1200', atMs: BASE, category: 'food' });
    expect(out[0].counterparty).toBeUndefined();
  });

  test('مصفوفة مباشرة بأعمدة camelCase مقبولة، والسجل null ⇒ قائمة فارغة', async () => {
    const rows = [
      { id: 'c1', kind: 'income', amountMinor: '7', currency: 'USD', rateScaled: '2', atMs: BASE, category: 'salary' },
    ];
    const out = await readTransactions(fakeReader(rows), TEST_QUERY);
    expect(out.length).toBe(1);
    expect(out[0].amountMinor).toBe('7');
    const empty = await readTransactions(fakeReader(null), TEST_QUERY);
    expect(empty).toEqual([]);
  });

  test('صف غير صالح (مبلغ غير BigInt-safe) ⇒ InsightsDataError صريحة', async () => {
    const rows = [
      { id: 'bad1', kind: 'expense', amount_minor: 12.5, currency: 'SYP', rate_scaled: '1000000', at_ms: BASE, category: 'food' },
    ];
    await expect(readTransactions(fakeReader({ transactions: rows }), TEST_QUERY)).rejects.toBeInstanceOf(
      InsightsDataError
    );
    const missingKind = [{ id: 'bad2', amount_minor: '1', currency: 'SYP', rate_scaled: '1', at_ms: BASE, category: 'x' }];
    await expect(
      readTransactions(fakeReader(missingKind), TEST_QUERY)
    ).rejects.toBeInstanceOf(InsightsDataError);
  });
});

/* ==================== ١٠) علم الميزة ==================== */

describe('flags.insightsL1 — الافتراضي مفعّل (WS-G) والتبديل عبر دوال الاختبار', () => {
  test('مفعّل افتراضياً، ويُبدَّل عبر __setFlagsForTests ثم يُعاد ضبطه', () => {
    expect(flags.insightsL1).toBe(true);
    __setFlagsForTests({ insightsL1: false });
    expect(flags.insightsL1).toBe(false);
    __resetFlagsForTests();
    expect(flags.insightsL1).toBe(true);
  });
});