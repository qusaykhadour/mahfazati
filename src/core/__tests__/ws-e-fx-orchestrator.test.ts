/**
 * اختبارات WS-E — منسّق مصادر أسعار الصرف، المزوّد HTTP المحصّن،
 * حارس حذف الأصفار/إعادة التقييم، دقة BigInt، وهجرة 0044.
 *
 * يغطي صراحةً كل نمط فشل في المواصفة:
 *  ١) BigInt: parsing عشري → rateScaled → round-trip بلا فقدان دقة،
 *     ورفض NaN/الأسية/إدخال float.
 *  ٢) المزوّد: malformed JSON، wrong Content-Type، oversized stream > 2MB
 *     (القراءة قُطعت **أثناء التدفق** وليس بعده)، timeout (5s/8s عبر وقت
 *     محقون)، 5xx، قاطع الدائرة (فتح/نصف مفتوح/إغلاق) — بلا أي fetch حقيقي.
 *  ٣) المنسّق: outlier (قفزة زمنية مرفوضة)، consensus (وسيط ≥2 مصادر +
 *     رفض مصدر شاذ)، فشل كل المصادر ⇒ last-good دون اختلاق أو no-data،
 *     عدة عملات وأسواق، وشفافية sourceId/fetchedAt.
 *  ٤) حارس الإصلاح: سيناريو 100×/1000× مع بقاء الحركات القديمة سليمة
 *     (rateScaled + scale + epochId محفوظة) ولا تطبيق تلقائي قبل التأكيد
 *     الصريح؛ rejectReform ⇒ cooldown وعودة التسعير الطبيعي.
 *  ٥) هجرة 0044: up/down بالجداول الثلاثة وقيود CHECK.
 */

import { __resetFlagsForTests, __setFlagsForTests, flags } from '../../core/flags';
import type { MigrationContext } from '../../core/contracts';
import { migration_0044_fx_multi_source } from '../../db/migrations/0044_fx_multi_source';
import {
  CurrencyReformGuard,
  RATE_SCALE,
  classifyReformMultiple,
  type FxMarket,
} from '../../fx/guard/currencyReformGuard';
import {
  createHttpRateProvider,
  DEFAULT_BREAKER_FAILURES,
  DEFAULT_BREAKER_OPEN_MS,
  FALLBACK_TIMEOUT_MS,
  MAX_RESPONSE_BYTES,
  PRIMARY_TIMEOUT_MS,
  type FetchLike,
  type FetchLikeResponse,
  type ProviderRole,
  type ReadableBody,
} from '../../fx/providers/httpRateProvider';
import {
  createMemoryRateSnapshotStore,
  extractQuotesPayload,
  getFxOrchestrator,
  httpProviderAsFxSource,
  inAbsoluteRange,
  jumpExceedsThreshold,
  medianScaled,
  parseDecimalToRateScaled,
  parseRateScaledText,
  rateScaledToDecimal,
  scaledWithinMargin,
  validateQuoteSchema,
  RateOrchestrator,
  __resetFxOrchestratorsForTests,
  __setFxOrchestratorForTests,
  type FxRateRecord,
  type FxSource,
  type FxSourceResult,
} from '../../fx/orchestrator/rateOrchestrator';

/* ==================== أدوات وهمية ==================== */

function abortError(): Error {
  const err = new Error('The operation was aborted');
  err.name = 'AbortError';
  return err;
}

type FakeTimer = { callback: () => void; ms: number };

function textBody(text: string): ReadableBody {
  const bytes = new TextEncoder().encode(text);
  // eslint-disable-next-line require-yield
  return (async function* () {
    yield bytes;
  })();
}

function jsonResponse(init: {
  status?: number;
  body?: string;
  contentType?: string | null;
  contentLength?: string | null;
  bodyReader?: ReadableBody;
}): FetchLikeResponse {
  const headers = new Map<string, string>();
  if (init.contentType !== null && init.contentType !== undefined) {
    headers.set('content-type', init.contentType);
  }
  if (init.contentLength !== null && init.contentLength !== undefined) {
    headers.set('content-length', init.contentLength);
  }
  const status = init.status ?? 200;
  const body =
    init.bodyReader ?? (init.body !== undefined ? textBody(init.body) : null);
  return {
    url: 'https://fx.test/rates',
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers.get(name.toLowerCase()) ?? null },
    body,
  };
}

type BodyStats = { yielded: number; cancelled: boolean };

/** جسم reader كسول بعدّ الأجزاء المُنتجة — لإثبات القطع أثناء التدفق */
function lazyChunkBody(chunkBytes: number, chunkCount: number, stats: BodyStats): ReadableBody {
  let produced = 0;
  return {
    getReader() {
      return {
        async read() {
          if (produced < chunkCount) {
            produced += 1;
            stats.yielded += 1;
            return { done: false, value: new Uint8Array(chunkBytes) };
          }
          return { done: true, value: undefined };
        },
        async cancel() {
          stats.cancelled = true;
        },
      };
    },
  };
}

const NOOP_SET_TIMER = () => 0;
const NOOP_CLEAR_TIMER = () => {};

/* ==================== أدوات المنسّق ==================== */

function q(currency: string, market: string, buy: string, sell: string) {
  return { currency, market, buy, sell };
}

function okPayload(quotes: unknown[], fetchedAt: number): FxSourceResult {
  return { ok: true, data: { quotes }, fetchedAt };
}

function failSource(code: string, message: string): FxSourceResult {
  return { ok: false, code, message };
}

function stubSource(
  id: string,
  priority: number,
  result: FxSourceResult | (() => FxSourceResult)
): FxSource {
  return {
    id,
    priority,
    async fetchQuotes() {
      return typeof result === 'function' ? result() : result;
    },
  };
}

function makeSeedRecord(
  buy: string,
  sell: string,
  approvedAt: number,
  epochId = 0,
  sourceId = 'seed'
): FxRateRecord {
  return {
    currency: 'USD',
    market: 'parallel',
    buyScaled: parseDecimalToRateScaled(buy).toString(),
    sellScaled: parseDecimalToRateScaled(sell).toString(),
    scale: RATE_SCALE.toString(),
    sourceId,
    contributingSources: [sourceId],
    fetchedAt: approvedAt - 1000,
    approvedAt,
    epochId,
  };
}

beforeEach(() => {
  __resetFlagsForTests();
  __resetFxOrchestratorsForTests();
});

/* ==================== ١) دقة BigInt ==================== */

describe('BigInt — parsing عشري إلى rateScaled وعكسه', () => {
  test('round-trip بلا فقدان دقة للصيغ القياسية', () => {
    const cases = ['0.01', '1', '1300', '1300.5', '1234.56789', '123456.789012', '100000'];
    for (const value of cases) {
      const scaled = parseDecimalToRateScaled(value);
      expect(rateScaledToDecimal(scaled)).toBe(value);
      // القسمة العكسية صحيحة: scaled / SCALE يعيد الجزء الصحيح
      expect(scaled / RATE_SCALE).toBe(BigInt(value.split('.')[0]));
    }
    expect(parseDecimalToRateScaled('1500')).toBe(1500000000n);
    expect(parseDecimalToRateScaled('0.01')).toBe(10000n);
    expect(parseDecimalToRateScaled('1.5')).toBe(1500000n);
  });

  test('يرفض NaN والأسية وfloat وكل الصيغ غير القانونية', () => {
    const bad = [
      'NaN',
      '1e3',
      '1E3',
      '',
      'abc',
      '1.1234567', // 7 خانات عشرية تتجاوز دقة scale
      '-5',
      '+5',
      ' 1300',
      '1300 ',
      '.',
      '1.',
      '١٣٠٠', // أرقام عربية-هندية مرفوضة (الصيغة ASCII فقط)
    ];
    for (const value of bad) {
      expect(() => parseDecimalToRateScaled(value)).toThrow(TypeError);
    }
    // إدخال float (number) مرفوض صراحةً — لا ضرب float في BigInt أبداً
    expect(() => parseDecimalToRateScaled(1300 as unknown as string)).toThrow(TypeError);
    expect(() => parseDecimalToRateScaled(null as unknown as string)).toThrow(TypeError);
    expect(() => parseDecimalToRateScaled(undefined as unknown as string)).toThrow(TypeError);
  });

  test('parseRateScaledText: يقبل الأعداد الصحيحة المُسلسلة ويرفض غيرها', () => {
    expect(parseRateScaledText('1500000000')).toBe(1500000000n);
    for (const bad of ['1.5', '-3', 'abc', '', '1e3']) {
      expect(() => parseRateScaledText(bad)).toThrow(TypeError);
    }
  });

  test('medianScaled: الأوسط للفرد ومتوسط سفلي حتمي للزوجي (بلا float)', () => {
    expect(medianScaled([10n, 20n, 30n])).toBe(20n);
    expect(medianScaled([1300n, 1302n])).toBe(1301n);
    expect(medianScaled([1300n, 1301n])).toBe(1300n); // (2601)/2n قسمة صحيحة
    expect(() => medianScaled([])).toThrow(TypeError);
  });

  test('المقارنات: هامش الإجماع وحد القفزة ضرب BigInt تبادلي', () => {
    expect(scaledWithinMargin(1300n * RATE_SCALE, 1302n * RATE_SCALE, 3)).toBe(true);
    expect(scaledWithinMargin(1300n * RATE_SCALE, 1500n * RATE_SCALE, 3)).toBe(false);
    expect(jumpExceedsThreshold(1300n * RATE_SCALE, 2000n * RATE_SCALE, 25)).toBe(true);
    expect(jumpExceedsThreshold(1300n * RATE_SCALE, 1500n * RATE_SCALE, 25)).toBe(false);
  });

  test('النطاق المطلق: 0.000001 .. 100000000 بعد التحويل (WS-G وسّع النطاق)', () => {
    expect(inAbsoluteRange(1n)).toBe(true); // 0.000001
    expect(inAbsoluteRange(0n)).toBe(false); // تحت الحد الأدنى
    expect(inAbsoluteRange(RATE_SCALE * 100_000_000n)).toBe(true); // 100000000
    expect(inAbsoluteRange(RATE_SCALE * 100_000_000n + 1n)).toBe(false);
  });
});

/* ==================== ٢) المزوّد HTTP المحصّن ==================== */

describe('HttpRateProvider — الفشل المحصّن بلا fetch حقيقي', () => {
  test('malformed JSON ⇒ code malformed-json', async () => {
    const fetchImpl: FetchLike = async () =>
      jsonResponse({ contentType: 'application/json', body: '{oops' });
    const provider = createHttpRateProvider({
      id: 'p-bad-json',
      url: 'https://fx.test/rates',
      role: 'primary',
      fetchImpl,
      setTimer: NOOP_SET_TIMER,
      clearTimer: NOOP_CLEAR_TIMER,
    });
    await expect(provider.getRawPayload()).resolves.toMatchObject({
      ok: false,
      code: 'malformed-json',
    });
  });

  test('wrong Content-Type ⇒ رفض قبل قراءة الجسم (text/html)', async () => {
    const stats: BodyStats = { yielded: 0, cancelled: false };
    const fetchImpl: FetchLike = async () =>
      jsonResponse({
        contentType: 'text/html',
        bodyReader: lazyChunkBody(64, 1, stats),
      });
    const provider = createHttpRateProvider({
      id: 'p-bad-ct',
      url: 'https://fx.test/rates',
      role: 'primary',
      fetchImpl,
      setTimer: NOOP_SET_TIMER,
      clearTimer: NOOP_CLEAR_TIMER,
    });
    const result = await provider.getRawPayload();
    expect(result).toMatchObject({ ok: false, code: 'bad-content-type' });
    // لم يُقرأ أي بايت — الرفض مبكر
    expect(stats.yielded).toBe(0);
  });

  test('قائمة السماح: application/json وأي نوع ينتهي بـ +json مقبولان', async () => {
    for (const contentType of ['application/json', 'application/vnd.fx+json']) {
      const fetchImpl: FetchLike = async () =>
        jsonResponse({ contentType, body: JSON.stringify({ quotes: [] }) });
      const provider = createHttpRateProvider({
        id: 'p-ct-ok',
        url: 'https://fx.test/rates',
        role: 'primary',
        fetchImpl,
        setTimer: NOOP_SET_TIMER,
        clearTimer: NOOP_CLEAR_TIMER,
      });
      await expect(provider.getRawPayload()).resolves.toMatchObject({ ok: true });
    }
  });

  test('oversized stream > 2MB ⇒ قطع فوري أثناء التدفق (reader.cancel + abort)', async () => {
    const stats: BodyStats = { yielded: 0, cancelled: false };
    const CHUNK = 512 * 1024; // 4 أجزاء = 2MB بالضبط؛ الخامس يتجاوز السقف
    const TOTAL_CHUNKS = 10; // متوفر 5MB — يجب التوقف عند الجزء الخامس
    let capturedSignal: AbortSignal | undefined;
    const fetchImpl: FetchLike = async (_url, init) => {
      capturedSignal = init?.signal;
      return jsonResponse({
        contentType: 'application/json',
        bodyReader: lazyChunkBody(CHUNK, TOTAL_CHUNKS, stats),
      });
    };
    const provider = createHttpRateProvider({
      id: 'p-oversized',
      url: 'https://fx.test/rates',
      role: 'primary',
      fetchImpl,
      setTimer: NOOP_SET_TIMER,
      clearTimer: NOOP_CLEAR_TIMER,
    });
    const result = await provider.getRawPayload();
    expect(result).toMatchObject({ ok: false, code: 'size-exceeded' });
    // أثبات التدفق: توقفنا بعد 5 أجزاء من 10 متاحة — لم تُستهلك القاعدة كاملة
    expect(stats.yielded).toBe(5);
    expect(stats.cancelled).toBe(true); // reader.cancel() أثناء القراءة
    expect(capturedSignal?.aborted).toBe(true); // controller.abort() فوري
  });

  test('Content-Length > 2MB ⇒ رفض مبكر قبل قراءة أي بايت', async () => {
    const stats: BodyStats = { yielded: 0, cancelled: false };
    const fetchImpl: FetchLike = async () =>
      jsonResponse({
        contentType: 'application/json',
        contentLength: String(MAX_RESPONSE_BYTES + 1),
        bodyReader: lazyChunkBody(1024, 5, stats),
      });
    const provider = createHttpRateProvider({
      id: 'p-cl',
      url: 'https://fx.test/rates',
      role: 'primary',
      fetchImpl,
      setTimer: NOOP_SET_TIMER,
      clearTimer: NOOP_CLEAR_TIMER,
    });
    await expect(provider.getRawPayload()).resolves.toMatchObject({
      ok: false,
      code: 'oversized-content-length',
    });
    expect(stats.yielded).toBe(0);
  });

  test('timeout: المهلة 5 ثوانٍ للأساسي و8 للبدائل عبر مؤقت محقون', async () => {
    const cases: Array<{ role: ProviderRole; expectedMs: number }> = [
      { role: 'primary', expectedMs: PRIMARY_TIMEOUT_MS },
      { role: 'fallback', expectedMs: FALLBACK_TIMEOUT_MS },
    ];
    for (const { role, expectedMs } of cases) {
      const timers: FakeTimer[] = [];
      let capturedSignal: AbortSignal | undefined;
      const fetchImpl: FetchLike = (_url, init) =>
        new Promise((_resolve, reject) => {
          capturedSignal = init?.signal;
          init?.signal?.addEventListener('abort', () => reject(abortError()));
        });
      const provider = createHttpRateProvider({
        id: `p-timeout-${role}`,
        url: 'https://fx.test/rates',
        role,
        fetchImpl,
        setTimer: (callback, ms) => {
          timers.push({ callback, ms });
          return timers.length;
        },
        clearTimer: NOOP_CLEAR_TIMER,
      });
      const promise = provider.getRawPayload();
      expect(timers).toHaveLength(1);
      expect(timers[0].ms).toBe(expectedMs);
      expect(expectedMs).toBe(role === 'primary' ? 5000 : 8000);
      timers[0].callback(); // انتهاء المهلة (وقت محقون)
      expect(capturedSignal?.aborted).toBe(true);
      await expect(promise).resolves.toMatchObject({ ok: false, code: 'timeout' });
    }
  });

  test('5xx ⇒ http-5xx و4xx ⇒ http-4xx', async () => {
    const fetchImpl: FetchLike = async () => jsonResponse({ status: 503 });
    const provider = createHttpRateProvider({
      id: 'p-5xx',
      url: 'https://fx.test/rates',
      role: 'primary',
      fetchImpl,
      setTimer: NOOP_SET_TIMER,
      clearTimer: NOOP_CLEAR_TIMER,
    });
    await expect(provider.getRawPayload()).resolves.toMatchObject({
      ok: false,
      code: 'http-5xx',
    });

    const fetch404: FetchLike = async () => jsonResponse({ status: 404 });
    const provider404 = createHttpRateProvider({
      id: 'p-404',
      url: 'https://fx.test/rates',
      role: 'primary',
      fetchImpl: fetch404,
      setTimer: NOOP_SET_TIMER,
      clearTimer: NOOP_CLEAR_TIMER,
    });
    await expect(provider404.getRawPayload()).resolves.toMatchObject({
      ok: false,
      code: 'http-4xx',
    });
  });

  test('قاطع الدائرة: 3 فشل متتٍ ⇒ open ⇒ رفض فوري بلا شبكة ⇒ نصف مفتوح ⇒ إغلاق', async () => {
    let clock = 1_000;
    let fetchCalls = 0;
    let failing = true;
    const fetchImpl: FetchLike = async () => {
      fetchCalls += 1;
      if (failing) return jsonResponse({ status: 500 });
      return jsonResponse({ contentType: 'application/json', body: '{"quotes":[]}' });
    };
    const provider = createHttpRateProvider({
      id: 'p-breaker',
      url: 'https://fx.test/rates',
      role: 'fallback',
      fetchImpl,
      now: () => clock,
      setTimer: NOOP_SET_TIMER,
      clearTimer: NOOP_CLEAR_TIMER,
    });
    expect(DEFAULT_BREAKER_FAILURES).toBe(3);
    expect(DEFAULT_BREAKER_OPEN_MS).toBe(60_000);

    for (let i = 0; i < DEFAULT_BREAKER_FAILURES; i++) {
      await expect(provider.getRawPayload()).resolves.toMatchObject({
        ok: false,
        code: 'http-5xx',
      });
    }
    expect(provider.getCircuitState()).toMatchObject({
      state: 'open',
      consecutiveFailures: 3,
    });
    expect(fetchCalls).toBe(3);

    // مفتوحة ⇒ رفض فوري بدون أي نداء شبكة
    await expect(provider.getRawPayload()).resolves.toMatchObject({
      ok: false,
      code: 'circuit-open',
    });
    expect(fetchCalls).toBe(3);

    // قبل انقضاء 60 ثانية تظل مفتوحة
    clock += DEFAULT_BREAKER_OPEN_MS - 1;
    expect(provider.getCircuitState().state).toBe('open');

    // بعد 60 ثانية ⇒ نصف مفتوح، والمسبار الناجح يغلق الدائرة
    clock += 1;
    expect(provider.getCircuitState().state).toBe('half-open');
    failing = false;
    await expect(provider.getRawPayload()).resolves.toMatchObject({ ok: true });
    expect(fetchCalls).toBe(4);
    expect(provider.getCircuitState()).toMatchObject({
      state: 'closed',
      consecutiveFailures: 0,
    });
  });

  test('نصف مفتوح بفشل ⇒ إعادة فتح بنافذة جديدة', async () => {
    let clock = 0;
    const fetchImpl: FetchLike = async () => jsonResponse({ status: 500 });
    const provider = createHttpRateProvider({
      id: 'p-breaker-reopen',
      url: 'https://fx.test/rates',
      role: 'primary',
      fetchImpl,
      now: () => clock,
      setTimer: NOOP_SET_TIMER,
      clearTimer: NOOP_CLEAR_TIMER,
      breaker: { failureThreshold: 2, openMs: 1000 },
    });
    await provider.getRawPayload();
    await provider.getRawPayload();
    expect(provider.getCircuitState().state).toBe('open');
    clock += 1000;
    expect(provider.getCircuitState().state).toBe('half-open');
    // مسبار فاشل ⇒ open من جديد
    await expect(provider.getRawPayload()).resolves.toMatchObject({
      ok: false,
      code: 'http-5xx',
    });
    expect(provider.getCircuitState().state).toBe('open');
    clock += 500; // قبل نهاية النافذة الجديدة
    await expect(provider.getRawPayload()).resolves.toMatchObject({
      ok: false,
      code: 'circuit-open',
    });
  });
});

/* ==================== ٣) المنسّق: الإجماع والقفزة وlast-good ==================== */

describe('RateOrchestrator — خط التحقق والإجماع وlast-good', () => {
  test('الإجماع: وسيط ≥2 مصادر مع رفض المصدر الشاذ الواحد + شفافية sourceId/fetchedAt', async () => {
    let clock = 1_000_000;
    const store = createMemoryRateSnapshotStore();
    await store.saveApproved(makeSeedRecord('1300', '1310', clock - 60_000));
    const orchestrator = new RateOrchestrator({
      now: () => clock,
      store,
      sources: [
        stubSource('s1', 0, okPayload([q('USD', 'parallel', '1300', '1310')], clock)),
        stubSource('s2', 1, okPayload([q('USD', 'parallel', '1302', '1312')], clock)),
        stubSource('s3', 2, okPayload([q('USD', 'parallel', '1500', '1510')], clock)),
      ],
    });
    const outcome = await orchestrator.refresh(['USD'], ['parallel']);
    const result = outcome.results[0];
    expect(result.status).toBe('fresh');
    // وسيط [1300, 1302] = 1301 و[1310, 1312] = 1311 — BigInt قسمة صحيحة
    expect(result.rate?.buyScaled).toBe((1301n * RATE_SCALE).toString());
    expect(result.rate?.sellScaled).toBe((1311n * RATE_SCALE).toString());
    expect(result.rate?.scale).toBe(RATE_SCALE.toString());
    // الشفافية: المصدر والمرساة والطابع الزمني
    expect(result.rate?.sourceId).toBe('s1');
    expect(result.rate?.contributingSources).toEqual(['s1', 's2']);
    expect(result.rate?.fetchedAt).toBe(clock);
    expect(result.rate?.epochId).toBe(0);
    // المصدر الشاذ (1500 خارج هامش 3%) مرفوض صراحةً
    const consensusRejections = result.rejections.filter((r) => r.code === 'consensus');
    expect(consensusRejections.map((r) => r.sourceId)).toEqual(['s3']);
  });

  test('القفزة الزمنية: مرشّح > 25% خلال النافذة بلا وسيط ⇒ رفض time-jump', async () => {
    let clock = 2_000_000;
    const store = createMemoryRateSnapshotStore();
    await store.saveApproved(makeSeedRecord('1300', '1310', clock)); // داخل النافذة
    const orchestrator = new RateOrchestrator({
      now: () => clock,
      store,
      sources: [
        stubSource('s1', 0, okPayload([q('USD', 'parallel', '1300', '1310')], clock)),
        stubSource('s2', 1, okPayload([q('USD', 'parallel', '1301', '1311')], clock)),
        stubSource('s3', 2, okPayload([q('USD', 'parallel', '2000', '2010')], clock)),
      ],
    });
    const outcome = await orchestrator.refresh(['USD'], ['parallel']);
    const result = outcome.results[0];
    expect(result.status).toBe('fresh');
    const jumpRejections = result.rejections.filter((r) => r.code === 'time-jump');
    expect(jumpRejections.map((r) => r.sourceId)).toEqual(['s3']);
    // المعتمد = وسيط السليمين (1300، 1301) = 1300.5 بحساب BigInt قسمة صحيحة
    expect(result.rate?.buyScaled).toBe(
      ((1300n * RATE_SCALE + 1301n * RATE_SCALE) / 2n).toString()
    );
  });

  test('القفزة المبرَّرة بوسيط مصادر: مصدران متفقان على قفزة > 25% ⇒ اعتماد', async () => {
    let clock = 2_500_000;
    const store = createMemoryRateSnapshotStore();
    await store.saveApproved(makeSeedRecord('1300', '1310', clock));
    const orchestrator = new RateOrchestrator({
      now: () => clock,
      store,
      sources: [
        stubSource('s1', 0, okPayload([q('USD', 'parallel', '1600', '1610')], clock)),
        stubSource('s2', 1, okPayload([q('USD', 'parallel', '1602', '1612')], clock)),
      ],
    });
    const outcome = await orchestrator.refresh(['USD'], ['parallel']);
    const result = outcome.results[0];
    expect(result.status).toBe('fresh');
    expect(result.rejections.filter((r) => r.code === 'time-jump')).toHaveLength(0);
    expect(result.rate?.buyScaled).toBe((1601n * RATE_SCALE).toString());
  });

  test('فشل كل المصادر ⇒ last-good المخزّن دون اختلاق أي سعر', async () => {
    let clock = 3_000_000;
    const store = createMemoryRateSnapshotStore();
    const historical = makeSeedRecord('1300', '1310', clock - 120_000);
    await store.saveApproved(historical);
    const orchestrator = new RateOrchestrator({
      now: () => clock,
      store,
      sources: [
        stubSource('s1', 0, failSource('timeout', 'request timed out after 5000ms')),
        stubSource('s2', 1, failSource('http-5xx', 'HTTP 503')),
      ],
    });
    const outcome = await orchestrator.refresh(['USD'], ['parallel']);
    const result = outcome.results[0];
    expect(result.status).toBe('last-good');
    expect(result.reason).toBe('all-sources-failed');
    // آخر سعر صالح حرفياً من المخزن — لا سعر مختلَق
    expect(result.rate).toEqual(historical);
    expect(result.rejections.filter((r) => r.code === 'provider')).toHaveLength(2);
  });

  test('فشل كل المصادر بلا last-good ⇒ no-data صريحة', async () => {
    const orchestrator = new RateOrchestrator({
      now: () => 4_000_000,
      sources: [stubSource('s1', 0, failSource('network', 'boom'))],
    });
    const outcome = await orchestrator.refresh(['USD'], ['parallel']);
    const result = outcome.results[0];
    expect(result.status).toBe('no-data');
    expect(result.rate).toBeUndefined();
    expect(result.reason).toBe('all-sources-failed');
  });

  test('مصدر واحد فقط ⇒ لا إجماع ⇒ last-good/no-consensus (لا اعتماد فردي)', async () => {
    let clock = 4_500_000;
    const store = createMemoryRateSnapshotStore();
    await store.saveApproved(makeSeedRecord('1300', '1310', clock - 60_000));
    const orchestrator = new RateOrchestrator({
      now: () => clock,
      store,
      sources: [stubSource('s1', 0, okPayload([q('USD', 'parallel', '1305', '1315')], clock))],
    });
    const outcome = await orchestrator.refresh(['USD'], ['parallel']);
    const result = outcome.results[0];
    expect(result.status).toBe('last-good');
    expect(result.reason).toBe('no-consensus');
    expect(result.rate?.buyScaled).toBe((1300n * RATE_SCALE).toString());
  });

  test('schema: كل صنف فشل يظهر برمز الرفض الصحيح (فك مباشر)', async () => {
    let clock = 5_500_000;
    const store = createMemoryRateSnapshotStore();
    await store.saveApproved(makeSeedRecord('1300', '1310', clock - 60_000));
    const quotes = [
      { currency: 'USD', market: 'parallel', buy: 1300, sell: '1310' },
      { currency: 'USD', market: 'crypto', buy: '1300', sell: '1310' },
      { currency: '', market: 'parallel', buy: '1300', sell: '1310' },
      { currency: 'USD', market: 'parallel', buy: '1e3', sell: '1310' },
      { currency: 'USD', market: 'parallel', buy: 'NaN', sell: '1310' },
      { currency: 'USD', market: 'parallel', buy: '0.000000', sell: '1310' },
      { currency: 'USD', market: 'parallel', buy: '200000000', sell: '1310' },
      { currency: 'USD', market: 'parallel', buy: '1300', sell: '1310' },
    ];
    const orchestrator = new RateOrchestrator({
      now: () => clock,
      store,
      sources: [stubSource('s1', 0, okPayload(quotes, clock))],
    });
    const outcome = await orchestrator.refresh(['USD'], ['parallel']);
    const result = outcome.results[0];
    const schemaRejections = result.rejections.filter((r) => r.code === 'schema');
    expect(schemaRejections.map((r) => r.detail).sort()).toEqual(
      ['bad-currency', 'bad-market', 'buy-not-string', 'unparseable-rate', 'unparseable-rate'].sort()
    );
    const rangeRejections = result.rejections.filter((r) => r.code === 'out-of-range');
    expect(rangeRejections).toHaveLength(2);
    // السليم الوحيد ⇒ لا إجماع ⇒ last-good محفوظ
    expect(result.status).toBe('last-good');
    expect(result.reason).toBe('no-consensus');
  });

  test('validateQuoteSchema/extractQuotesPayload — وحدات نقية', () => {
    expect(validateQuoteSchema(null).ok).toBe(false);
    expect(validateQuoteSchema([1]).ok).toBe(false);
    expect(
      validateQuoteSchema({ currency: 'USD', market: 'parallel', buy: 1.5, sell: '1' })
    ).toMatchObject({ ok: false, issue: 'buy-not-string' });
    expect(
      validateQuoteSchema({ currency: 'USD', market: 'parallel', buy: '1300', sell: 1310 })
    ).toMatchObject({ ok: false, issue: 'sell-not-string' });
    expect(
      validateQuoteSchema({ currency: 'USD', market: 'parallel', buy: '1300', sell: '1310' })
    ).toMatchObject({ ok: true });
    expect(extractQuotesPayload({ quotes: [] }).ok).toBe(true);
    expect(extractQuotesPayload({})).toMatchObject({ ok: false });
    expect(extractQuotesPayload('nope')).toMatchObject({ ok: false });
  });

  test('عدة عملات وأسواق: نتائج مفتاحية مستقلة لكل (عملة، سوق)', async () => {
    let clock = 6_000_000;
    const orchestrator = new RateOrchestrator({
      now: () => clock,
      sources: [
        stubSource(
          's1',
          0,
          okPayload(
            [
              q('USD', 'parallel', '1300', '1310'),
              q('EUR', 'official', '32', '32.5'),
            ],
            clock
          )
        ),
        stubSource(
          's2',
          1,
          okPayload(
            [
              q('USD', 'parallel', '1301', '1311'),
              q('EUR', 'official', '32.1', '32.6'),
            ],
            clock
          )
        ),
      ],
    });
    const outcome = await orchestrator.refresh(['USD', 'EUR'], ['parallel', 'official']);
    expect(outcome.results).toHaveLength(4);
    const byKey = new Map(
      outcome.results.map((r) => [`${r.currency}|${r.market}`, r])
    );
    expect(byKey.get('USD|parallel')?.status).toBe('fresh');
    expect(byKey.get('EUR|official')?.status).toBe('fresh');
    // وسيط [32, 32.1] و[32.5, 32.6] بحساب BigInt قسمة صحيحة
    const eurBuyMedian =
      (parseDecimalToRateScaled('32') + parseDecimalToRateScaled('32.1')) / 2n;
    expect(byKey.get('EUR|official')?.rate?.buyScaled).toBe(eurBuyMedian.toString());
    // USD|official و EUR|parallel: لا تسعير ولا last-good ⇒ no-data صريحة
    expect(byKey.get('USD|official')?.status).toBe('no-data');
    expect(byKey.get('EUR|parallel')?.status).toBe('no-data');
  });
});

/* ==================== ٤) حارس حذف الأصفار / إعادة التقييم ==================== */

describe('CurrencyReformGuard — رصد 100×/1000× بلا تطبيق تلقائي', () => {
  test('classifyReformMultiple: نطاقات التقارب ±5% في الاتجاهين', () => {
    const base = 1000n * RATE_SCALE;
    expect(classifyReformMultiple(base, base * 100n)).toBe(100n);
    expect(classifyReformMultiple(base, base * 1000n)).toBe(1000n);
    // بالاتجاه المعاكس (تصحيح 100×)
    expect(classifyReformMultiple(base * 100n, base)).toBe(100n);
    // تغيّر عادي ليس مضاعفًا ⇒ null
    expect(classifyReformMultiple(base, base * 2n)).toBe(null);
    // القيمة المتطابقة (نسبة 1×) ليست إصلاحًا أبدًا
    expect(classifyReformMultiple(base, base)).toBe(null);
  });

  test('classifyReformMultiple: الحدود بدقة', () => {
    const base = 1000n * RATE_SCALE;
    // حدود شريط 100×: [95, 105]
    expect(classifyReformMultiple(base, base * 95n)).toBe(100n); // 95× بالضبط
    expect(classifyReformMultiple(base, base * 105n)).toBe(100n); // 105× بالضبط
    expect(classifyReformMultiple(base, base * 90n)).toBe(null); // 90× خارج
    expect(classifyReformMultiple(base, base * 110n)).toBe(null); // 110× خارج
    // حدود شريط 1000×: [950, 1050]
    expect(classifyReformMultiple(base, base * 960n)).toBe(1000n); // 960× داخل
    expect(classifyReformMultiple(base, base * 940n)).toBe(null); // 940× خارج
    // الاتجاه المعاكس ضمن الشريط
    expect(classifyReformMultiple(base * 95n, base)).toBe(100n);
    // قيم غير قانونية
    expect(classifyReformMultiple(0n, base)).toBe(null);
    expect(classifyReformMultiple(base, -5n)).toBe(null);
  });

  test('الرصد يحتاج ≥2 مصادر مستقلة وجلبتين متتاليتين — ومصدر واحد لا يكفي', () => {
    let clock = 10_000;
    const guard = new CurrencyReformGuard({ now: () => clock });
    const prev = 13000n * RATE_SCALE;
    const candidate = 1300000n * RATE_SCALE; // 100×
    const baseObservation = {
      currency: 'USD',
      market: 'parallel' as FxMarket,
      previousBuy: prev,
      candidateBuy: candidate,
      previousSell: prev,
      candidateSell: candidate,
      at: clock,
    };
    // مصدر واحد ⇒ 'normal' (لا استقلال)
    expect(
      guard.observe({ ...baseObservation, agreeingSources: ['s1'] })
    ).toMatchObject({ kind: 'normal' });
    // جلبة أولى بمصدرين ⇒ pending
    expect(
      guard.observe({ ...baseObservation, agreeingSources: ['s1', 's2'] })
    ).toMatchObject({ kind: 'pending', consecutive: 1 });
    // جلبة ثانية متتالية ⇒ CurrencyReformDetected
    clock += 60_000;
    const second = guard.observe({
      ...baseObservation,
      at: clock,
      agreeingSources: ['s1', 's2'],
    });
    expect(second.kind).toBe('CurrencyReformDetected');
    if (second.kind !== 'CurrencyReformDetected') return;
    expect(second.detection.multiple).toBe(100n);
    expect(second.detection.previousRateScaled).toBe(prev.toString());
    expect(second.detection.candidateRateScaled).toBe(candidate.toString());
    expect(second.detection.scale).toBe(RATE_SCALE.toString());
    expect(second.detection.epochId).toBe(0);
    expect(second.detection.agreeingSources).toEqual(['s1', 's2']);
  });

  test('confirmReform بلا رصد مسبق ⇒ رفض؛ وبعد الرصد ينقل الحقبة ولا يمسّ التاريخ', () => {
    let clock = 20_000;
    const guard = new CurrencyReformGuard({ now: () => clock });
    expect(guard.confirmReform('USD', 'parallel')).toMatchObject({
      ok: false,
      reason: 'no-pending-detection',
    });
    expect(guard.rejectReform('USD', 'parallel')).toMatchObject({
      ok: false,
      reason: 'no-pending-detection',
    });

    const prev = 13000n * RATE_SCALE;
    const candidate = 1300000n * RATE_SCALE;
    const observation = {
      currency: 'USD',
      market: 'parallel' as FxMarket,
      previousBuy: prev,
      candidateBuy: candidate,
      previousSell: prev,
      candidateSell: candidate,
      agreeingSources: ['s1', 's2'],
      at: clock,
    };
    guard.observe(observation);
    clock += 60_000;
    guard.observe({ ...observation, at: clock });
    expect(guard.getPendingDetection('USD', 'parallel')).not.toBeNull();

    clock += 1000;
    const confirmed = guard.confirmReform('USD', 'parallel');
    expect(confirmed.ok).toBe(true);
    if (!confirmed.ok) return;
    expect(confirmed.transition.previousEpochId).toBe(0);
    expect(confirmed.transition.epochId).toBe(1);
    expect(confirmed.transition.transitionedAt).toBe(clock);
    expect(guard.getEpoch('USD', 'parallel')).toBe(1);
    // الرصد المكرر الجديد بعد الرفض يُقاس من الصفر
    expect(guard.getPendingDetection('USD', 'parallel')).toBeNull();
  });

  test('rejectReform ⇒ cooldown لنفس المرشّح وتجدد الرصد لمرشّح مختلف', () => {
    let clock = 30_000;
    const guard = new CurrencyReformGuard({ now: () => clock });
    const prev = 13000n * RATE_SCALE;
    const candidate = 1300000n * RATE_SCALE;
    const makeObs = (cand: bigint, at: number) => ({
      currency: 'USD',
      market: 'parallel' as FxMarket,
      previousBuy: prev,
      candidateBuy: cand,
      previousSell: prev,
      candidateSell: cand,
      agreeingSources: ['s1', 's2'],
      at,
    });
    guard.observe(makeObs(candidate, clock));
    clock += 60_000;
    guard.observe(makeObs(candidate, clock));
    clock += 1000;
    const rejected = guard.rejectReform('USD', 'parallel');
    expect(rejected.ok).toBe(true);
    // نفس المرشّح مرفوض ⇒ cooldown (لا إعادة رصد تلقائية)
    expect(
      guard.observe(makeObs(candidate, clock + 1000))
    ).toMatchObject({ kind: 'rejected-cooldown' });
    // مرشّح مختلف ⇒ يمكن رصد جديد من الصفر
    const other = 1313000n * RATE_SCALE; // ~101× ما زال داخل النطاق
    expect(
      guard.observe(makeObs(other, clock + 2000))
    ).toMatchObject({ kind: 'pending', consecutive: 1 });
  });

  test('سيناريو كامل 100×: جلبتان ⇒ كشف، لا تطبيق تلقائي، تأكيد ⇒ epoch جديد والحركات القديمة سليمة', async () => {
    let clock = 5_000_000;
    const store = createMemoryRateSnapshotStore();
    // 100 ⇒ 10000: نسبة 100× بالضبط، والسعر الجديد يبقى داخل النطاق المطلق
    const historical = makeSeedRecord('100', '101', clock - 300_000);
    await store.saveApproved(historical);
    const guard = new CurrencyReformGuard({ now: () => clock });
    let currentQuotes: unknown[] = [q('USD', 'parallel', '10000', '10100')]; // 100×
    const orchestrator = new RateOrchestrator({
      now: () => clock,
      store,
      guard,
      sources: [
        stubSource('s1', 0, () => okPayload(currentQuotes, clock)),
        stubSource('s2', 1, () => okPayload(currentQuotes, clock)),
      ],
    });

    // الجلبة الأولى: رصد معلّق (pending) — لا commit
    const first = await orchestrator.refresh(['USD'], ['parallel']);
    expect(first.results[0].status).toBe('reform-pending');
    expect(first.results[0].rate?.buyScaled).toBe(historical.buyScaled);
    expect((await store.listHistory('USD', 'parallel')).length).toBe(1);

    // الجلبة الثانية المتتالية: CurrencyReformDetected
    clock += 60_000;
    const second = await orchestrator.refresh(['USD'], ['parallel']);
    expect(second.results[0].status).toBe('reform-detected');
    const detection = second.results[0].detection;
    expect(detection?.multiple).toBe(100n);
    expect(detection?.agreeingSources).toEqual(['s1', 's2']);

    // لا تطبيق تلقائي: التاريخ لم يُمسّ (سجل واحد، قيمه كما هي)
    const heldHistory = await store.listHistory('USD', 'parallel');
    expect(heldHistory).toHaveLength(1);
    expect(heldHistory[0]).toEqual(historical);
    expect(heldHistory[0].epochId).toBe(0);
    expect(heldHistory[0].scale).toBe(RATE_SCALE.toString());

    // تأكيد صريح من المستخدم ⇒ حقبة جديدة
    const confirmed = orchestrator.confirmReform('USD', 'parallel');
    expect(confirmed.ok).toBe(true);
    if (!confirmed.ok) return;
    expect(confirmed.transition.epochId).toBe(1);
    // الحركات التاريخية ما زالت سليمة بعد التأكيد
    expect((await store.listHistory('USD', 'parallel'))[0]).toEqual(historical);

    // الجلبة الثالثة بعد الحقبة الجديدة: اعتماد 100× تحت epoch = 1
    clock += 60_000;
    const third = await orchestrator.refresh(['USD'], ['parallel']);
    expect(third.results[0].status).toBe('fresh');
    expect(third.results[0].rate?.epochId).toBe(1);
    expect(third.results[0].rate?.buyScaled).toBe((10000n * RATE_SCALE).toString());
    const finalHistory = await store.listHistory('USD', 'parallel');
    expect(finalHistory).toHaveLength(2);
    // الحركة القديمة تحتفظ بـ rateScaled + scale + epochId التاريخيين حرفياً
    expect(finalHistory[0]).toEqual(historical);
    expect(finalHistory[1].epochId).toBe(1);
  });

  test('سيناريو 1000× مع رفض صريح: cooldown ثم عودة التسعير الطبيعي', async () => {
    let clock = 7_000_000;
    const store = createMemoryRateSnapshotStore();
    await store.saveApproved(makeSeedRecord('13000', '13100', clock - 60_000));
    const guard = new CurrencyReformGuard({ now: () => clock });
    let currentQuotes: unknown[] = [q('USD', 'parallel', '13000000', '13100000')]; // 1000×
    const orchestrator = new RateOrchestrator({
      now: () => clock,
      store,
      guard,
      sources: [
        stubSource('s1', 0, () => okPayload(currentQuotes, clock)),
        stubSource('s2', 1, () => okPayload(currentQuotes, clock)),
      ],
    });

    await orchestrator.refresh(['USD'], ['parallel']);
    clock += 60_000;
    const second = await orchestrator.refresh(['USD'], ['parallel']);
    expect(second.results[0].status).toBe('reform-detected');
    expect(second.results[0].detection?.multiple).toBe(1000n);

    // رفض صريح ⇒ لا epoch جديد
    const rejected = orchestrator.rejectReform('USD', 'parallel');
    expect(rejected.ok).toBe(true);
    expect(guard.getEpoch('USD', 'parallel')).toBe(0);

    // نفس المرشّح 1000× مرة أخرى ⇒ cooldown وlast-good بلا commit
    clock += 1000;
    const held = await orchestrator.refresh(['USD'], ['parallel']);
    expect(held.results[0].status).toBe('last-good');
    expect(held.results[0].reason).toBe('reform-rejected-cooldown');
    expect((await store.listHistory('USD', 'parallel')).length).toBe(1);

    // تسعير طبيعي بعد الرفض ⇒ commit عادي في نفس الحقبة 0
    currentQuotes = [q('USD', 'parallel', '1301', '1311')];
    clock += 60_000;
    const normal = await orchestrator.refresh(['USD'], ['parallel']);
    expect(normal.results[0].status).toBe('fresh');
    expect(normal.results[0].rate?.epochId).toBe(0);
    expect(normal.results[0].rate?.buyScaled).toBe((1301n * RATE_SCALE).toString());
  });
});

/* ==================== ٥) درزات المزوّد والواجهة والأعلام ==================== */

describe('التكامل — httpProviderAsFxSource والsingleton والأعلام', () => {
  test('httpProviderAsFxSource يمرر الحمولة وأكواد الفشل كما هي', async () => {
    let failing = false;
    const fetchImpl: FetchLike = async () =>
      failing
        ? jsonResponse({ status: 500 })
        : jsonResponse({
            contentType: 'application/json',
            body: JSON.stringify({ quotes: [q('USD', 'parallel', '1300', '1310')] }),
          });
    const provider = createHttpRateProvider({
      id: 'wire-primary',
      url: 'https://fx.test/rates',
      role: 'primary',
      fetchImpl,
      setTimer: NOOP_SET_TIMER,
      clearTimer: NOOP_CLEAR_TIMER,
    });
    const source = httpProviderAsFxSource(provider);
    expect(source.priority).toBe(0);
    const okResult = await source.fetchQuotes();
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(extractQuotesPayload(okResult.data)).toMatchObject({ ok: true });
    }
    failing = true;
    await expect(source.fetchQuotes()).resolves.toMatchObject({
      ok: false,
      code: 'http-5xx',
    });
  });

  test('singleton المنسّق لكل مساحة + حقن للاختبارات', () => {
    const first = getFxOrchestrator('space-x');
    expect(getFxOrchestrator('space-x')).toBe(first);
    expect(getFxOrchestrator('space-y')).not.toBe(first);
    const injected = new RateOrchestrator({ sources: [] });
    __setFxOrchestratorForTests('space-x', injected);
    expect(getFxOrchestrator('space-x')).toBe(injected);
    __resetFxOrchestratorsForTests();
    expect(getFxOrchestrator('space-x')).not.toBe(injected);
  });

  test('العلم fxMultiSourceV1 يُبدَّل عبر __setFlagsForTests فقط ويُعاد ضبطه', () => {
    expect(flags.fxMultiSourceV1).toBe(true); // DEFAULT_FLAGS بعد تفعيل WS-G
    __setFlagsForTests({ fxMultiSourceV1: false });
    expect(flags.fxMultiSourceV1).toBe(false);
    __resetFlagsForTests();
    expect(flags.fxMultiSourceV1).toBe(true);
  });
});

/* ==================== ٦) هجرة 0044 ==================== */

describe('migration_0044_fx_multi_source', () => {
  test('up ينشئ الجداول الثلاثة بقيود CHECK، وdown يحذفها — مع بقاء الهوية', async () => {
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

    // الهوية كما طُلب: الاسم/id/runOrder بلا تغيير
    expect(migration_0044_fx_multi_source.id).toBe('swarm-0044-fx-multi-source');
    expect(migration_0044_fx_multi_source.runOrder).toBe(44);
    expect(migration_0044_fx_multi_source.description).toContain('FX multi-source');

    await migration_0044_fx_multi_source.up(ctx);
    const upSql = executed.join('\n');
    expect(upSql).toContain('CREATE TABLE IF NOT EXISTS fx_rate_sources');
    expect(upSql).toContain("role IN ('primary', 'fallback')");
    expect(upSql).toContain("circuit_state IN ('closed', 'open', 'half-open')");
    expect(upSql).toContain('CREATE TABLE IF NOT EXISTS fx_rate_snapshots');
    expect(upSql).toContain("market IN ('parallel', 'official')");
    // كل الأسعار نصية TEXT لتجنّب فقدان دقة REAL
    expect(upSql).toContain('buy_scaled TEXT NOT NULL');
    expect(upSql).toContain('sell_scaled TEXT NOT NULL');
    expect(upSql).toContain('scale INTEGER NOT NULL DEFAULT 1000000');
    expect(upSql).toContain('source_id TEXT NOT NULL');
    expect(upSql).toContain('fetched_at_ms INTEGER NOT NULL');
    expect(upSql).toContain('epoch_id INTEGER NOT NULL DEFAULT 0');
    expect(upSql).toContain('CREATE INDEX IF NOT EXISTS idx_fx_rate_snapshots_key');
    expect(upSql).toContain('CREATE TABLE IF NOT EXISTS fx_reform_state');
    expect(upSql).toContain("state IN ('idle', 'detected', 'confirmed', 'rejected')");
    expect(upSql).toContain('PRIMARY KEY (space_id, currency, market)');

    await migration_0044_fx_multi_source.down!(ctx);
    const downSql = executed.join('\n');
    expect(downSql).toContain('DROP TABLE IF EXISTS fx_reform_state;');
    expect(downSql).toContain('DROP TABLE IF EXISTS fx_rate_snapshots;');
    expect(downSql).toContain('DROP TABLE IF EXISTS fx_rate_sources;');
  });
});

test('foreign final response is refused before reading its body', async () => {
  const stats: BodyStats = {yielded:0,cancelled:false};
  const provider = createHttpRateProvider({
    id:'redirect',url:'https://fx.test/rates',role:'primary',
    fetchImpl:async(_url, init)=>{
      expect(init?.redirect).toBe('error');
      return {...jsonResponse({contentType:'application/json',body:'{}'}), url:'https://foreign.test/data',
        body:{async *[Symbol.asyncIterator](){stats.yielded++;yield new Uint8Array([123,125]);}}};
    },
  });
  await expect(provider.getRawPayload()).resolves.toMatchObject({ok:false,code:'network',message:'untrusted-response'});
  expect(stats.yielded).toBe(0);
});
