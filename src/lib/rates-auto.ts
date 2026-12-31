/**
 * 💱 v4.0.0 / Phase 4B-1 — قفل التحديث التلقائي لأسعار الصرف (طلب واحد فقط).
 *
 * العطل الميداني: كان التحديث التلقائي يُحاول عند كل تركيز/إعادة تركيب للشاشة
 * الرئيسية لأن الحارس كان `useRef` داخل المكوّن (يُصفَّر مع كل Remount)، فتسافر
 * عشرات الطلبات عند التنقّل بين الشاشات — وعلى الويب يملأ كلٌّ منها Console
 * بأخطاء CORS، وعلى الشبكة تظهر طلبات `sp-today.com` متكررة في نفس اللحظة.
 *
 * الحلّ هنا: **قفل ذاكري على مستوى الوحدة** (Singleton Flag) لا يتبع دورة حياة
 * أي مكوّن + نافذة TTL مدّتها ٣٠ دقيقة. النتيجة:
 *   - أول فتح للتطبيق ⇒ محاولة واحدة فقط.
 *   - التنقّل بين عشر شاشات ⇒ صفر طلبات إضافية.
 *   - مضت ٣٠ دقيقة على المحاولة الأخيرة ⇒ محاولة واحدة جديدة كحدّ أقصى.
 *   - طلب جارٍ ⇒ لا طلب ثانٍ متوازٍ (`inFlight`).
 *
 * 🔒 **قاعدة الحجز المتزامن (Synchronous Claim) — غير قابلة للكسر:**
 * الحجز (`inFlight = true` و`lastAttemptMs = now`) يقع في **أول سطر متزامن** من
 * الدالة، *قبل* أي `await` وقبل أي فحص آخر. سبب ذلك أن JavaScript لا تُوقف دالة
 * `async` إلا عند أول `await`: فكل مناداة تُنفّذ حتى أوّل `await` فوراً. لو كان
 * الحجز بعد فحص «هل الأسعار حديثة؟» أو بعد أي `Promise`، لأمكن لدالتين في نفس
 * النوبة (نقرة/تركيز/إعادة تصيير) أن تتجاوزا الحارس معاً قبل أن يُغلق — وهو
 * بالضبط السبق (Race) الذي أطلق الطلبات المكرّرة في المعاينة الحيّة.
 *
 * الوحدة نقية من React (لا خطّافات، لا حالة عرض) كي تُختبر مباشرة، وكل نتيجة
 * فشل تبقى «لا شيء يجب فعله»: لا رمي، ولا صفر مُلفَّق، ولا مساس بالأسعار المحفوظة.
 */

import type { Currency, RateQuote, Settings } from './types';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AUTO_RATE_CURRENCIES,
  fetchRatesSafe,
  isLegacyProviderQuote,
  isStale,
  type FetchedRates,
} from './rates';

/**
 * نافذة إعادة المحاولة: ٣٠ دقيقة.
 * سبب اختيارها: أسرع من `RATE_STALE_MS` (٢٤ ساعة) بكثير، فلا نضرب المصدر خلال
 * جلسة عمل عادية، ومع ذلك لا يبقى التطبيق بلا تحديث لو ظلّ مفتوحاً ساعات.
 */
export const AUTO_RATES_TTL_MS = 30 * 60 * 1000;
export const AUTO_RATES_ATTEMPT_KEY = 'mahfazati.rates.auto.last-attempt.v1';

/** وقت آخر محاولة (ms) — 0 يعني «لم تُجرَّب بعد في هذه العملية» */
let lastAttemptMs = 0;
/** هل هناك طلب جارٍ الآن؟ يمنع التوازي عند التنقّل السريع */
let inFlight = false;

/**
 * 🔒 حجز المحاولة **متزامناً** — يُستدعى في أول سطر من `maybeAutoRefreshRates`.
 *
 * يعيد `true` فقط للمنادي الوحيد الذي حجز، ويضبط القفلين معاً في نفس النوبة
 * الذرّية (لا `await` بين القراءة والكتابة). أي مناداة أخرى — قبل أو أثناء
 * الطلب أو داخل نافذة الـ٣٠ دقيقة — تعود `false` فوراً بلا شبكة.
 */
export function claimAutoRatesAttempt(nowMs: number = Date.now()): boolean {
  // ١) طلب جارٍ الآن ⇒ لا أحد يسبقه
  if (inFlight) return false;
  // ٢) مضت أقل من نافذة الـTTL على آخر محاولة ⇒ لا محاولة
  if (lastAttemptMs !== 0 && nowMs - lastAttemptMs < AUTO_RATES_TTL_MS) return false;
  // ٣) الحجز نفسه — سطران متزامنان لا يفصلهما أي `await`
  inFlight = true;
  lastAttemptMs = nowMs;
  return true;
}

/** هل يُسمح بمحاولة الآن؟ (قراءة فقط — لا تحجز؛ تُختبر بـ`now`) */
export function autoRatesAttemptAllowed(nowMs: number = Date.now()): boolean {
  if (inFlight) return false;
  if (lastAttemptMs === 0) return true;
  return nowMs - lastAttemptMs >= AUTO_RATES_TTL_MS;
}

/**
 * 🔁 إعادة تصفير القفل — للاختبارات فقط.
 * في الإنتاج لا تُستدعى أبداً: القفل يجب أن يعيش ما دامت العملية حيّة.
 */
export function __resetAutoRatesLockForTests(): void {
  lastAttemptMs = 0;
  inFlight = false;
}

/** الأسعار السابقة (السوق المعتد) التي يُقاس عليها حارس الشذوذ */
export function previousRatesOf(settings: Settings): Partial<Record<Currency, RateQuote>> {
  const previous: Partial<Record<Currency, RateQuote>> = {};
  for (const code of Object.keys(settings.rates) as Currency[]) {
    const quote = settings.rates[code]?.parallel;
    if (quote) previous[code] = quote;
  }
  return previous;
}

export interface MaybeAutoRefreshOptions {
  /** مصادر للاختبار: الساعة والجالب والتخزين الدائم */
  now?: () => number;
  fetchSafe?: (previous?: Partial<Record<Currency, RateQuote>>) => Promise<FetchedRates>;
  storage?: {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
  };
}

/**
 * المحاولة الوحيدة: تُرجع النتيجة عند جلب ناجح، و`null` عند التخطّي أو الفشل.
 *
 * ترتيب التنفيذ مقصود ومُختبَر:
 *  ١) **الحجز المتزامن أولاً** (أول سطر — قبل أي `await`): طلب واحد لكل نافذة ٣٠ دقيقة.
 *  ٢) ثم فحص كل زوج موازٍ قابل للجلب على حدة — إن كانت كلها حديثة فلا شبكة، لكن الحجز
 *     يبقى مستهلكاً فلا تتكرّر حتى هذه القراءة قبل انقضاء النافذة.
 *  ٣) ثم الجلب الآمن (`fetchRatesSafe` لا يرمي)، وتحرير `inFlight` في `finally`.
 * أي فشل شبكة/CORS يقع داخل `fetchRatesSafe` فتُعاد `null` بصمت.
 */
export async function maybeAutoRefreshRates(
  settings: Settings,
  options: MaybeAutoRefreshOptions = {}
): Promise<FetchedRates | null> {
  const now = options.now ?? Date.now;
  const fetchSafe = options.fetchSafe ?? fetchRatesSafe;
  const storage = options.storage ?? AsyncStorage;
  const attemptAt = now();

  // ١) الحجز الذرّي — أول سطر متزامن في الدالة، لا شيء قبله
  if (!claimAutoRatesAttempt(attemptAt)) return null;

  try {
    // ٢) اقرأ القفل الدائم بعد حجز الذاكرة؛ فشل التخزين يمنع الشبكة (fail closed).
    const persisted = Number(await storage.getItem(AUTO_RATES_ATTEMPT_KEY));
    if (Number.isFinite(persisted) && persisted > 0 && attemptAt - persisted < AUTO_RATES_TTL_MS) {
      lastAttemptMs = Math.max(lastAttemptMs, persisted);
      return null;
    }

    // ٣) Use the same stored parallel quotes for freshness and the jump guard.
    const previous = previousRatesOf(settings);
    const asOf = new Date(attemptAt);
    if (AUTO_RATE_CURRENCIES.every(code => {
      const quote = previous[code];
      return !isStale(quote, asOf) && !isLegacyProviderQuote(code, quote);
    })) return null;

    // ٤) احفظ الحجز الدائم قبل الشبكة؛ فشل الكتابة يمنع أي طلب غير مضمون.
    await storage.setItem(AUTO_RATES_ATTEMPT_KEY, String(attemptAt));

    // ٥) الشبكة — طلب واحد لا غير
    const result = await fetchSafe(previous);
    if (result.sourceUnavailable || result.found.length === 0) return null;
    return result;
  } catch {
    // صامت بقصد: فشل الشبكة/CORS على الويب ليس عطلاً — الأسعار المحفوظة تكفي
    return null;
  } finally {
    inFlight = false;
  }
}
