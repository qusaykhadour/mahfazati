/**
 * اختبارات حرّاس التصدير والأسعار:
 *
 * - `requiresPlaintextProof` / `guardPlaintextExport`: بوابة التصدير الصريح — لا ترمي
 *   أبداً، ولا تسمح بملف نصّي غير مشفّر إلا بعد إثبات هوية ناجح (أو وضع إخفاء مطفأ).
 * - `isAnomalousJump` / `guardFetchedQuotes`: حارس القفزة السعرية الشاذة.
 * - `fetchRatesSafe`: الجلب الآمن — لا رمي، ولا أصفار مُلفَّقة عند الفشل.
 *
 * ‏`fetch` العام يُبدَّل بدالة وهمية في كل اختبار ويُعاد أصلاً بعده.
 */
jest.mock('react-native', () => ({ Alert: { alert: jest.fn() } }));

import { Alert } from 'react-native';

import {
  guardPlaintextExport,
  requiresPlaintextProof,
  type ExportGuardOptions,
} from '../pdf-guard';
import {
  MAX_RATE_JUMP_RATIO,
  MAX_RESPONSE_BYTES,
  fetchRates,
  fetchRatesSafe,
  guardFetchedQuotes,
  isAnomalousJump,
  parseRatesFromHtml,
} from '../rates';
import type { RateQuote } from '../types';

const alertMock = Alert.alert as unknown as jest.Mock;
const realFetch = globalThis.fetch;

/** ترجمة وهمية: المفتاح نفسه حتى نتحقق من المفاتيح المطلوبة حرفياً */
const t = (key: string): string => `t:${key}`;

beforeEach(() => {
  alertMock.mockReset();
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

/* ==================== أدوات مساعدة ==================== */

interface CapturedButton {
  text: string;
  style?: string;
  onPress?: () => void;
}

/** أزرار نافذة التنبيه المحتجزة في الاستدعاء رقم index */
function capturedButtons(index = 0): CapturedButton[] {
  const call = alertMock.mock.calls[index];
  expect(call).toBeDefined();
  expect(Array.isArray(call?.[2])).toBe(true);
  return (call?.[2] ?? []) as CapturedButton[];
}

function guardOptions(overrides: Partial<ExportGuardOptions> = {}): ExportGuardOptions {
  return { kind: 'pdf', hideAmounts: true, t, verify: async () => true, ...overrides };
}

interface FakeResponseInit {
  status?: number;
  /** null = الترويسة غائبة تماماً */
  contentType?: string | null;
  contentLength?: string | null;
  body?: string;
}

/** استجابة HTTP وهمية بنفس الواجهة التي تستعملها rates.ts */
function fakeResponse(init: FakeResponseInit = {}): Response {
  const headers = new Map<string, string>();
  const type = init.contentType === undefined ? 'text/html; charset=utf-8' : init.contentType;
  if (type !== null) headers.set('content-type', type);
  if (init.contentLength != null) headers.set('content-length', init.contentLength);
  return {
    url: 'https://sp-today.com/',
    ok: (init.status ?? 200) >= 200 && (init.status ?? 200) < 300,
    status: init.status ?? 200,
    headers: { get: (name: string) => headers.get(name.toLowerCase()) ?? null },
    text: jest.fn(async () => init.body ?? ''),
  } as unknown as Response;
}

function mockFetch(impl: (...args: unknown[]) => Promise<unknown>): jest.Mock {
  const fn = jest.fn(impl);
  globalThis.fetch = fn as unknown as typeof fetch;
  return fn;
}

/**
 * صفحة مصغّرة بنفس شكل المصدر: حمولة RSC بأسعار الليرة الجديدة.
 * الدولار ١٥٩/١٥٩٫٥، اليورو ١٧٥/١٧٦.
 */
function samplePage(): string {
  const entry = (code: string, buy: number, sell: number): string =>
    `{\\"code\\":\\"${code}\\",\\"name\\":\\"${code}\\",\\"cities\\":{\\"damascus\\":{\\"buy\\":${buy},\\"sell\\":${sell},\\"updated_at\\":\\"2026-12-07T09:00:00.000Z\\"}}}`;
  const payload = `\\"rates\\":[${entry('USD', 159, 159.5)},${entry('EUR', 175, 176)}]`;
  return `<html><head><title>SP Today</title></head><body><script>self.__next_f.push([1,"${payload}"])</script></body></html>`;
}

function quote(buy: number, sell: number): RateQuote {
  return { buy, sell };
}

/* ==================== requiresPlaintextProof ==================== */

describe('requiresPlaintextProof', () => {
  it('truth table: الإثبات مطلوب فقط عند hideAmounts === true', () => {
    expect(requiresPlaintextProof(true)).toBe(true);
    expect(requiresPlaintextProof(false)).toBe(false);
    // أي شيء غير `true` الصريحة لا يُطلب معه إثبات (نفس منطق الإخفاء في التطبيق)
    expect(requiresPlaintextProof(undefined as unknown as boolean)).toBe(false);
    expect(requiresPlaintextProof(null as unknown as boolean)).toBe(false);
    expect(requiresPlaintextProof(1 as unknown as boolean)).toBe(false);
    expect(requiresPlaintextProof('true' as unknown as boolean)).toBe(false);
  });
});

/* ==================== guardPlaintextExport ==================== */

describe('guardPlaintextExport', () => {
  it('hideAmounts مطفأ → سماح فوري بلا أي تنبيه', async () => {
    const verify = jest.fn(async () => true);
    const allowed = await guardPlaintextExport(guardOptions({ hideAmounts: false, verify }));
    expect(allowed).toBe(true);
    expect(alertMock).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
  });

  it('hideAmounts مفعّل → تحذير بمفاتيح الترجمة المطلوبة وزرّي إلغاء/تأكيد', async () => {
    let resolved: boolean | null = null;
    const pending = guardPlaintextExport(guardOptions());
    void pending.then((value) => { resolved = value; });
    await Promise.resolve();

    expect(alertMock).toHaveBeenCalledTimes(1);
    const [title, body] = alertMock.mock.calls[0];
    expect(title).toBe('t:export.guardTitle');
    expect(body).toBe('t:export.guardBody');
    const buttons = capturedButtons();
    expect(buttons.map((button) => button.text)).toEqual([
      't:common.cancel',
      't:export.guardConfirm',
    ]);
    // قبل أي ضغط على زر لا يُسمح بأي شيء
    expect(resolved).toBeNull();

    buttons[1].onPress?.();
    await expect(pending).resolves.toBe(true);
  });

  it('تأكيد + تحقق ناجح → سماح، والتحقق يُستدعى مرة واحدة', async () => {
    const verify = jest.fn(async () => true);
    const pending = guardPlaintextExport(guardOptions({ verify }));
    capturedButtons()[1].onPress?.();
    await expect(pending).resolves.toBe(true);
    expect(verify).toHaveBeenCalledTimes(1);
  });

  it('تأكيد + تحقق فاشل → رفض مع تنبيه الرفض', async () => {
    const pending = guardPlaintextExport(guardOptions({ verify: async () => false }));
    capturedButtons()[1].onPress?.();
    await expect(pending).resolves.toBe(false);
    // تنبيه ثانٍ: عنوان البوابة ونص الرفض
    expect(alertMock).toHaveBeenCalledTimes(2);
    expect(alertMock.mock.calls[1][0]).toBe('t:export.guardTitle');
    expect(alertMock.mock.calls[1][1]).toBe('t:export.guardDenied');
  });

  it('إلغاء → رفض بلا استدعاء التحقق', async () => {
    const verify = jest.fn(async () => true);
    const pending = guardPlaintextExport(guardOptions({ verify }));
    capturedButtons()[0].onPress?.();
    await expect(pending).resolves.toBe(false);
    expect(verify).not.toHaveBeenCalled();
  });

  it('دالة التحقق ترمي بشكل متزامن → رفض بلا رمي', async () => {
    const verify = (() => {
      throw new Error('pin backend down');
    }) as () => Promise<boolean>;
    const pending = guardPlaintextExport(guardOptions({ verify }));
    capturedButtons()[1].onPress?.();
    await expect(pending).resolves.toBe(false);
    expect(alertMock).toHaveBeenCalledTimes(2);
  });

  it('دالة التحقق ترفض الوعد → رفض بلا رمي', async () => {
    const verify = async (): Promise<boolean> => {
      throw new Error('biometric cancelled');
    };
    const pending = guardPlaintextExport(guardOptions({ verify }));
    capturedButtons()[1].onPress?.();
    await expect(pending).resolves.toBe(false);
  });

  it('دالة التحقق تعيد قيمة غير منطقية → لا تُقرأ سماحاً', async () => {
    const verify = (async () => 'yes') as unknown as () => Promise<boolean>;
    const pending = guardPlaintextExport(guardOptions({ verify }));
    capturedButtons()[1].onPress?.();
    await expect(pending).resolves.toBe(false);
  });

  it('تعذّر عرض التنبيه (Alert يرمي) → رفض بدل التعليق', async () => {
    alertMock.mockImplementationOnce(() => {
      throw new Error('no alert ui');
    });
    await expect(guardPlaintextExport(guardOptions())).resolves.toBe(false);
  });

  it('دالة الترجمة المكسورة لا تُفشل البوابة', async () => {
    const brokenT = (() => {
      throw new Error('i18n down');
    }) as (key: string) => string;
    const pending = guardPlaintextExport(guardOptions({ t: brokenT }));
    await Promise.resolve();
    // المفاتيح تُستعمل كما هي بدل الانهيار
    expect(alertMock.mock.calls[0][0]).toBe('export.guardTitle');
    capturedButtons()[0].onPress?.();
    await expect(pending).resolves.toBe(false);
  });
});

/* ==================== isAnomalousJump ==================== */

describe('isAnomalousJump', () => {
  it('سعر مفقود أو صفر أو سالب = غير معروف لا قفزة', () => {
    expect(isAnomalousJump(0, 15000)).toBe(false);
    expect(isAnomalousJump(-100, 15000)).toBe(false);
    expect(isAnomalousJump(15000, 0)).toBe(false);
    expect(isAnomalousJump(15000, -1)).toBe(false);
  });

  it('سعران متساويان ليسا قفزة', () => {
    expect(isAnomalousJump(15000, 15000)).toBe(false);
  });

  it('نسبة تساوي الحدّ بالضبط ليست شذوذاً (مقارنة صارمة)', () => {
    expect(isAnomalousJump(100, 135)).toBe(false);
    expect(isAnomalousJump(100, 65)).toBe(false);
    expect(isAnomalousJump(200, 270)).toBe(false);
  });

  it('قفزة فوق الحدّ بقليل شاذة، في الاتجاهين', () => {
    expect(isAnomalousJump(100, 135.01)).toBe(true);
    expect(isAnomalousJump(100, 64.99)).toBe(true);
    expect(isAnomalousJump(15000, 21000)).toBe(true); // +40%
    expect(isAnomalousJump(15000, 9000)).toBe(true); // −40%
  });

  it('يحترم حدّاً مخصّصاً', () => {
    expect(isAnomalousJump(100, 110, 0.2)).toBe(false);
    expect(isAnomalousJump(100, 110, 0.05)).toBe(true);
    expect(isAnomalousJump(100, 110, 0)).toBe(true);
  });

  it('قيم غير منتهية لا تُعتبر قفزة', () => {
    expect(isAnomalousJump(Number.POSITIVE_INFINITY, 15000)).toBe(false);
    expect(isAnomalousJump(15000, Number.POSITIVE_INFINITY)).toBe(false);
    expect(isAnomalousJump(15000, Number.NaN)).toBe(false);
  });

  it('الحدّ الافتراضي ٣٥٪', () => {
    expect(MAX_RATE_JUMP_RATIO).toBe(0.35);
  });
});

/* ==================== guardFetchedQuotes ==================== */

describe('guardFetchedQuotes', () => {
  it('حركة طبيعية (٢٪) تُقبل', () => {
    const result = guardFetchedQuotes({ USD: quote(15300, 15400) }, { USD: quote(15000, 15100) });
    expect(result.rejected).toEqual([]);
    expect(result.accepted.USD?.buy).toBe(15300);
  });

  it('قفزة ٤٠٪ في الشراء تُرفض ويُذكر سببها', () => {
    const result = guardFetchedQuotes({ USD: quote(21000, 21100) }, { USD: quote(15000, 15100) });
    expect(result.rejected).toEqual(['USD']);
    expect(result.accepted.USD).toBeUndefined();
  });

  it('قفزة في البيع وحدها تُرفض أيضاً', () => {
    const result = guardFetchedQuotes({ EUR: quote(16000, 22000) }, { EUR: quote(16000, 16100) });
    expect(result.rejected).toEqual(['EUR']);
    expect(result.accepted.EUR).toBeUndefined();
  });

  it('العملة غير المرتبطة تبقى مقبولة رغم رفض غيرها', () => {
    const result = guardFetchedQuotes(
      { USD: quote(21000, 21100), EUR: quote(16100, 16200) },
      { USD: quote(15000, 15100), EUR: quote(16000, 16100) }
    );
    expect(result.rejected).toEqual(['USD']);
    expect(result.accepted.EUR?.buy).toBe(16100);
    expect(result.accepted.USD).toBeUndefined();
  });

  it('بلا أسعار سابقة → كل شيء مقبول', () => {
    expect(guardFetchedQuotes({ USD: quote(21000, 21100) }, null).rejected).toEqual([]);
    expect(guardFetchedQuotes({ USD: quote(21000, 21100) }, undefined).rejected).toEqual([]);
  });

  it('سعر سابق صفر (غير معروف) لا يمنع القبول', () => {
    const result = guardFetchedQuotes({ USD: quote(21000, 21100) }, { USD: quote(0, 0) });
    expect(result.rejected).toEqual([]);
    expect(result.accepted.USD?.buy).toBe(21000);
  });

  it('لا يُعدّل مدخلاته إطلاقاً، والمقبول نسخة مستقلة', () => {
    const fetched = { USD: quote(15300, 15400) };
    const previous = { USD: quote(15000, 15100) };
    const before = JSON.stringify({ fetched, previous });

    const result = guardFetchedQuotes(fetched, previous);
    expect(JSON.stringify({ fetched, previous })).toBe(before);

    // تعديل الناتج لا يمسّ المصدر
    expect(result.accepted.USD).not.toBe(fetched.USD);
    result.accepted.USD!.buy = 1;
    expect(fetched.USD.buy).toBe(15300);
  });
});

/* ==================== fetchRatesSafe ==================== */

describe('fetchRatesSafe — النجاح', () => {
  it('parseRatesFromHtml يقرأ الحمولة المصغّرة (شراء/بيع/وقت)', () => {
    const quotes = parseRatesFromHtml(samplePage());
    expect(quotes.USD?.buy).toBe(159);
    expect(quotes.USD?.sell).toBe(159.5);
    expect(quotes.EUR?.buy).toBe(175);
    expect(quotes.USD?.updatedAt).toBe('2026-12-07T09:00:00.000Z');
  });

  it('يعتمد الليرة الجديدة ويهمل الأسعار القديمة ذات أربعة أرقام فأكثر', () => {
    const entry = (buy: string, sell: string): string =>
      `\\"code\\":\\"USD\\",\\"cities\\":{\\"damascus\\":{\\"buy\\":${buy},\\"sell\\":${sell}}}`;
    const html = `<html><script>self.__next_f.push([1,"\\"rates\\":[{${entry('159', '159.5')}},{${entry('15900', '15950')}}]"])</script></html>`;
    const quotes = parseRatesFromHtml(html);

    expect(quotes.USD?.buy).toBe(159);
    expect(quotes.USD?.sell).toBe(159.5);
  });

  it.each([15900, 15950, 1000, '15,900', '15,950'])('rejects legacy USD quote %s without rescaling it', (oldRate) => {
    const entry = { code: 'USD', cities: { damascus: { buy: oldRate, sell: oldRate } } };
    expect(parseRatesFromHtml(JSON.stringify({ rates: [entry] })).USD).toBeUndefined();
  });

  it.each([false, true])('selects the new denomination regardless of entry order (%s)', (oldFirst) => {
    const entry = (buy: number, sell: number) => ({ code: 'USD', cities: { damascus: { buy, sell } } });
    const entries = [entry(15900, 15950), entry(159, 159.5)];
    if (!oldFirst) entries.reverse();
    expect(parseRatesFromHtml(JSON.stringify({ rates: entries })).USD).toMatchObject({ buy: 159, sell: 159.5 });
  });

  it('does not borrow a Damascus quote from a different currency', () => {
    const rates = [{ code: 'USD' }, { code: 'EUR', cities: { damascus: { buy: 175, sell: 176 } } }];
    expect(parseRatesFromHtml(JSON.stringify({ rates })).USD).toBeUndefined();
  });

  it('جلب ناجح → أسعار مقبولة ومصدر معروف بلا رفض', async () => {
    mockFetch(async () => fakeResponse({ body: samplePage() }));
    const result = await fetchRatesSafe();
    expect(result.sourceUnavailable).toBeUndefined();
    expect(result.quotes.USD?.buy).toBe(159);
    expect(result.found).toContain('USD');
    expect(result.source.length).toBeGreaterThan(0);
    expect(result.rejected).toEqual([]);
  });

  it('السعر الشاذ يُرفض ويُذكر، والسعر السليم يبقى', async () => {
    mockFetch(async () => fakeResponse({ body: samplePage() }));
    const result = await fetchRatesSafe({
      USD: quote(100, 101), // سعر الليرة الجديدة قفزة أكبر من ٣٥٪
      EUR: quote(175, 176),
    });
    expect(result.rejected).toEqual(['USD']);
    expect(result.quotes.USD).toBeUndefined();
    expect(result.quotes.EUR?.buy).toBe(175);
    expect(result.found).toContain('EUR');
  });
});

describe('fetchRatesSafe — الفشل لا يرمي ولا يُلفّق أصفاراً', () => {
  it('شبكة مقطوعة (fetch يرفض) → sourceUnavailable ونتيجة فارغة', async () => {
    mockFetch(async () => {
      throw new Error('network down');
    });
    const result = await fetchRatesSafe();
    expect(result).toEqual({ quotes: {}, found: [], source: '', sourceUnavailable: true });
  });

  it('HTTP 500 → sourceUnavailable', async () => {
    mockFetch(async () => fakeResponse({ status: 500, body: '<html>error</html>' }));
    const result = await fetchRatesSafe();
    expect(result.sourceUnavailable).toBe(true);
    expect(result.quotes).toEqual({});
  });

  it('نوع محتوى خاطئ (JSON) → sourceUnavailable', async () => {
    mockFetch(async () => fakeResponse({ contentType: 'application/json', body: '{"rates":[]}' }));
    const result = await fetchRatesSafe();
    expect(result.sourceUnavailable).toBe(true);
  });

  it('نوع المحتوى غائب تماماً → sourceUnavailable', async () => {
    mockFetch(async () => fakeResponse({ contentType: null, body: samplePage() }));
    const result = await fetchRatesSafe();
    expect(result.sourceUnavailable).toBe(true);
  });

  it('content-length أكبر من السقف → رفض قبل قراءة الجسم', async () => {
    const res = fakeResponse({
      contentLength: String(MAX_RESPONSE_BYTES + 1),
      body: samplePage(),
    });
    mockFetch(async () => res);
    const result = await fetchRatesSafe();
    expect(result.sourceUnavailable).toBe(true);
    // الجسم لم يُقرأ إطلاقاً
    expect(res.text).not.toHaveBeenCalled();
  });

  it('جسم ضخم بلا content-length → رفض بعد القراءة', async () => {
    const huge = 'x'.repeat(MAX_RESPONSE_BYTES + 1);
    mockFetch(async () => fakeResponse({ body: huge }));
    const result = await fetchRatesSafe();
    expect(result.sourceUnavailable).toBe(true);
  });

  it('صفحة بلا أسعار صالحة → sourceUnavailable (لا أسعار ملفّقة)', async () => {
    mockFetch(async () => fakeResponse({ body: '<html><body>لا شيء</body></html>' }));
    const result = await fetchRatesSafe();
    expect(result).toEqual({ quotes: {}, found: [], source: '', sourceUnavailable: true });
  });

  it('fetchRates (البدائي) يبقى يرمي عند الفشل — العقد القديم محفوظ', async () => {
    mockFetch(async () => fakeResponse({ status: 503, body: '' }));
    await expect(fetchRates()).rejects.toThrow();
  });
});
