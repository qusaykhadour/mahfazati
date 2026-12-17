import { acceptsResponseURL } from '../../lib/response-origin';
/**
 * مزوّد أسعار الصرف عبر HTTP (المحصّن) — WS-E
 *
 * التنفيذ المحصّن حسب مواصفة WS-E:
 *  ١) سقف استجابة 2 MB **أثناء القراءة المتدفقة**: تُقرأ `response.body`
 *     chunk-by-chunk عبر reader، ويُراكم الحجم، وقطع فوري
 *     (`reader.cancel()` + `controller.abort()`) عند التجاوز — ليس بعد
 *     `response.text()`.
 *  ٢) تحقق مبكر من `Content-Length` (رفض > 2MB قبل قراءة أي بايت)
 *     وقائمة سماح لـ `Content-Type` (`application/json` أو أي نوع ينتهي بـ `+json`).
 *  ٣) مهلة `AbortController`: 5 ثوانٍ للمزوّد الأساسي، 8 ثوانٍ للبدائل.
 *  ٤) قاطع دائرة (Circuit Breaker) لكل مزوّد: فشل N متتٍ (3) ⇒ فتح (60s)
 *     ⇒ رفض فوري بلا شبكة ⇒ نصف مفتوح ⇒ إغلاق عند نجاح. الساعة وقابض المؤقت
 *     قابلان للحقن (وقت وهمي في الاختبارات).
 *  ٥) لا fetch حقيقي: `fetchImpl` محقون (dependency injection).
 *
 * لا حسابات نقدية هنا إطلاقًا — المزوّد يعيد الحمولة الخام (unknown)
 * والتحقق من المخطط/النطاق/الإجماع يقع في المنسّق (rateOrchestrator).
 */

/** سقف الاستجابة: 2 ميغابايت */
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
/** مهلة المزوّد الأساسي: 5 ثوانٍ */
export const PRIMARY_TIMEOUT_MS = 5_000;
/** مهلة البدائل: 8 ثوانٍ */
export const FALLBACK_TIMEOUT_MS = 8_000;
/** عدد الفشل المتتالي قبل فتح الدائرة */
export const DEFAULT_BREAKER_FAILURES = 3;
/** مدة بقاء الدائرة مفتوحة قبل تجربة نصف مفتوح */
export const DEFAULT_BREAKER_OPEN_MS = 60_000;

/** دور المزوّد في سلسلة المصادر */
export type ProviderRole = 'primary' | 'fallback';

/** تهيئة fetch الحدنى (بحدود ما نحتاجه فعليًا) */
export type FetchInit = {
  redirect?: 'error';
  signal?: AbortSignal;
  headers?: Record<string, string>;
};

/** جسم استجابة قابل للقراءة المتدفقة: reader بأسلوب Web Streams أو async iterable */
export type ReadableBody =
  | {
      getReader(): {
        read(): Promise<{ done: boolean; value?: Uint8Array }>;
        cancel(reason?: unknown): Promise<void> | void;
      };
    }
  | AsyncIterable<Uint8Array>;

/** استجابة fetch الحدنى (بنيوية — تقبل Response الحقيقي و mocked) */
export type FetchLikeResponse = {
  url: string;
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  body?: ReadableBody | null;
};

/** عقد fetch المحقون — الاختبارات تحقّق mock هنا دائمًا */
export type FetchLike = (url: string, init?: FetchInit) => Promise<FetchLikeResponse>;

/** أكواد فشل المزوّد — صريحة وقابلة للاختبار */
export type FxProviderErrorCode =
  | 'timeout'
  | 'network'
  | 'http-5xx'
  | 'http-4xx'
  | 'bad-content-type'
  | 'oversized-content-length'
  | 'size-exceeded'
  | 'malformed-json'
  | 'circuit-open';

export type ProviderResult =
  | { ok: true; data: unknown; httpStatus: number; fetchedAt: number }
  | { ok: false; code: FxProviderErrorCode; message: string };

/** حالات قاطع الدائرة */
export type CircuitStateName = 'closed' | 'open' | 'half-open';

export type CircuitStateView = {
  state: CircuitStateName;
  consecutiveFailures: number;
  openedAt: number | null;
};

export type CircuitBreakerOptions = {
  failureThreshold?: number;
  openMs?: number;
};

export type HttpRateProviderOptions = {
  id: string;
  url: string;
  role: ProviderRole;
  /** fetch محقون — إلزامي (لا مسار شبكة افتراضي) */
  fetchImpl: FetchLike;
  /** ساعة حقن (وهمية في الاختبارات) */
  now?: () => number;
  /** قابض مؤقت حقن (وقت وهمي في الاختبارات) */
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** تجاوز المهلة (الافتراضي 5000/8000 حسب الدور) */
  timeoutMs?: number;
  breaker?: CircuitBreakerOptions;
};

type TimerFn = (callback: () => void, ms: number) => unknown;
type ClearTimerFn = (handle: unknown) => void;

const defaultSetTimer: TimerFn = (callback, ms) => setTimeout(callback, ms);
const defaultClearTimer: ClearTimerFn = (handle) => {
  clearTimeout(handle as ReturnType<typeof setTimeout> | number);
};

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

/**
 * مزوّد HTTP واحد مع قاطع دائرة خاص به.
 * `getRawPayload()` يعيد نتيجة صريحة (لا رمي استثناءات) ليسهل على
 * المنسّق تجميع الفشل والعودة لـ last-good دون اختلاق أسعار.
 */
export class HttpRateProvider {
  readonly id: string;
  readonly role: ProviderRole;
  readonly url: string;

  private readonly fetchImpl: FetchLike;
  private readonly now: () => number;
  private readonly setTimer: TimerFn;
  private readonly clearTimer: ClearTimerFn;
  private readonly timeoutMs: number;
  private readonly failureThreshold: number;
  private readonly openMs: number;

  private breakerState: CircuitStateName = 'closed';
  private consecutiveFailures = 0;
  private openedAt: number | null = null;
  private halfOpenProbeInFlight = false;

  constructor(options: HttpRateProviderOptions) {
    this.id = options.id;
    this.role = options.role;
    this.url = options.url;
    this.fetchImpl = options.fetchImpl;
    this.now = options.now ?? (() => Date.now());
    this.setTimer = options.setTimer ?? defaultSetTimer;
    this.clearTimer = options.clearTimer ?? defaultClearTimer;
    this.timeoutMs =
      options.timeoutMs ??
      (options.role === 'primary' ? PRIMARY_TIMEOUT_MS : FALLBACK_TIMEOUT_MS);
    this.failureThreshold =
      options.breaker?.failureThreshold ?? DEFAULT_BREAKER_FAILURES;
    this.openMs = options.breaker?.openMs ?? DEFAULT_BREAKER_OPEN_MS;
  }

  /** حالة الدائرة الحالية — مع انتقال كسول من open إلى half-open بانتهاء المهلة */
  getCircuitState(): CircuitStateView {
    if (
      this.breakerState === 'open' &&
      this.openedAt !== null &&
      this.now() - this.openedAt >= this.openMs
    ) {
      this.breakerState = 'half-open';
    }
    return {
      state: this.breakerState,
      consecutiveFailures: this.consecutiveFailures,
      openedAt: this.openedAt,
    };
  }

  /** جلب الحمولة الخام عبر الدائرة والمهلة وسقف 2MB المتدفق */
  async getRawPayload(): Promise<ProviderResult> {
    const circuit = this.getCircuitState();
    if (circuit.state === 'open') {
      // رفض فوري بدون أي نداء شبكة
      return {
        ok: false,
        code: 'circuit-open',
        message: `circuit open for provider '${this.id}' (retry after ${this.openMs}ms)`,
      };
    }
    if (circuit.state === 'half-open') {
      if (this.halfOpenProbeInFlight) {
        return {
          ok: false,
          code: 'circuit-open',
          message: `half-open probe already in flight for provider '${this.id}'`,
        };
      }
      this.halfOpenProbeInFlight = true;
    }
    try {
      const result = await this.fetchOnce();
      if (result.ok) this.onProviderSuccess();
      else this.onProviderFailure();
      return result;
    } finally {
      this.halfOpenProbeInFlight = false;
    }
  }

  private onProviderSuccess(): void {
    this.breakerState = 'closed';
    this.consecutiveFailures = 0;
    this.openedAt = null;
  }

  private onProviderFailure(): void {
    this.consecutiveFailures += 1;
    if (
      this.breakerState === 'half-open' ||
      this.consecutiveFailures >= this.failureThreshold
    ) {
      this.breakerState = 'open';
      this.openedAt = this.now();
    }
  }

  private async fetchOnce(): Promise<ProviderResult> {
    const controller = new AbortController();
    const timer = this.setTimer(() => controller.abort(), this.timeoutMs);
    try {
      let response: FetchLikeResponse;
      try {
        if (!acceptsResponseURL(this.url, this.url)) return {ok:false, code:'network', message:'untrusted-url'};
        response = await this.fetchImpl(this.url, {
          redirect: 'error',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) {
          return {
            ok: false,
            code: 'timeout',
            message: `request to '${this.id}' timed out after ${this.timeoutMs}ms`,
          };
        }
        return { ok: false, code: 'network', message: String(err) };
      }

      // 5xx/4xx قبل أي قراءة جسم
      if (!acceptsResponseURL(this.url, response.url)) return {ok:false, code:'network', message:'untrusted-response'};
      if (response.status >= 500) {
        return {
          ok: false,
          code: 'http-5xx',
          message: `HTTP ${response.status} from '${this.id}'`,
        };
      }
      if (!response.ok) {
        return {
          ok: false,
          code: 'http-4xx',
          message: `HTTP ${response.status} from '${this.id}'`,
        };
      }

      // قائمة سماح Content-Type: application/json أو أي نوع ينتهي بـ +json
      const rawContentType = response.headers.get('content-type') ?? '';
      const contentType = rawContentType.split(';')[0].trim().toLowerCase();
      const jsonAllowed =
        contentType === 'application/json' || contentType.endsWith('+json');
      if (!jsonAllowed) {
        return {
          ok: false,
          code: 'bad-content-type',
          message: `refusing content-type '${rawContentType}' from '${this.id}'`,
        };
      }

      // تحقق مبكر من Content-Length — رفض قبل قراءة أي بايت
      const contentLengthRaw = response.headers.get('content-length');
      if (contentLengthRaw !== null && contentLengthRaw.trim() !== '') {
        const contentLength = Number.parseInt(contentLengthRaw, 10);
        if (Number.isFinite(contentLength) && contentLength > MAX_RESPONSE_BYTES) {
          return {
            ok: false,
            code: 'oversized-content-length',
            message: `content-length ${contentLength} exceeds ${MAX_RESPONSE_BYTES} bytes`,
          };
        }
      }

      // قراءة متدفقة بسقف 2MB — قطع فوري أثناء التدفق عند التجاوز
      const body = await this.readBodyCapped(response.body, controller);
      if (!body.ok) return { ok: false, code: body.code, message: body.message };

      let data: unknown;
      try {
        data = JSON.parse(body.text);
      } catch {
        return {
          ok: false,
          code: 'malformed-json',
          message: `malformed JSON body from '${this.id}'`,
        };
      }
      return { ok: true, data, httpStatus: response.status, fetchedAt: this.now() };
    } finally {
      this.clearTimer(timer);
    }
  }

  /**
   * قراءة `body` chunk-by-chunk مع تراكم الحجم وقطع فوري
   * (`reader.cancel()` أو `iterator.return()` + `controller.abort()`)
   * بمجرد تجاوز `MAX_RESPONSE_BYTES` — أي قبل اكتمال التدفق.
   */
  private async readBodyCapped(
    body: ReadableBody | null | undefined,
    controller: AbortController
  ): Promise<
    | { ok: true; text: string }
    | { ok: false; code: 'size-exceeded' | 'timeout' | 'network'; message: string }
  > {
    if (body === null || body === undefined) {
      return { ok: false, code: 'network', message: 'response has no readable body' };
    }
    const chunks: Uint8Array[] = [];
    let total = 0;

    const overflow = async (): Promise<{
      ok: false;
      code: 'size-exceeded';
      message: string;
    }> => {
      // القطع يتم أثناء القراءة المتدفقة — ليس بعد استهلاك الجسم كاملًا
      controller.abort();
      return {
        ok: false,
        code: 'size-exceeded',
        message: `response stream exceeded ${MAX_RESPONSE_BYTES} bytes; connection cut mid-stream`,
      };
    };

    try {
      if (typeof (body as { getReader?: unknown }).getReader === 'function') {
        const reader = (body as Extract<ReadableBody, { getReader: unknown }>).getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value !== undefined) {
            total += value.byteLength;
            if (total > MAX_RESPONSE_BYTES) {
              try {
                await reader.cancel('size-exceeded');
              } catch {
                // تجاهل: القاطع أُتمّ عبر abort أسفله
              }
              return await overflow();
            }
            chunks.push(value);
          }
        }
      } else if (
        typeof (body as AsyncIterable<Uint8Array>)[Symbol.asyncIterator] === 'function'
      ) {
        const iterator = (body as AsyncIterable<Uint8Array>)[Symbol.asyncIterator]();
        for (;;) {
          const { done, value } = await iterator.next();
          if (done) break;
          if (value !== undefined) {
            total += value.byteLength;
            if (total > MAX_RESPONSE_BYTES) {
              try {
                await iterator.return?.(undefined);
              } catch {
                // تجاهل
              }
              return await overflow();
            }
            chunks.push(value);
          }
        }
      } else {
        return { ok: false, code: 'network', message: 'unsupported response body type' };
      }
    } catch (err) {
      if (controller.signal.aborted || isAbortError(err)) {
        return {
          ok: false,
          code: 'timeout',
          message: `body read timed out after ${this.timeoutMs}ms`,
        };
      }
      return { ok: false, code: 'network', message: String(err) };
    }

    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, text: new TextDecoder().decode(merged) };
  }
}

/** مصنع مختصر — نفس `createHttpRateProvider` للاستهلاك من المنسّق/الواجهة */
export function createHttpRateProvider(
  options: HttpRateProviderOptions
): HttpRateProvider {
  return new HttpRateProvider(options);
}
