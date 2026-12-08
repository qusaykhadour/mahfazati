import {
  AUTH_GRACE_MS,
  AUTO_TRIGGER_COOLDOWN_MS,
  BOOT_LOOP_THRESHOLD,
  BOOT_LOOP_WINDOW_MS,
  PERSISTENT_UNLOCK_MS,
  __resetLockGuardSessionForTests,
  armAutoAttempt,
  canAutoPromptNow,
  clearPersistedUnlock,
  decideAppStateEvent,
  hasAutoAttempted,
  isBiometricWindow,
  isBootLoop,
  isSessionUnlocked,
  isUnlockStillFresh,
  markSessionLocked,
  markSessionUnlocked,
  noteAutoTrigger,
  peekPersistedLockState,
  persistUnlock,
  pruneBootTimes,
  registerBoot,
  shouldAutoTrigger,
  shouldRelockAfterReturn,
  shouldShowPrivacyCover,
  shouldTripRenderStorm,
} from '../lock-guard';
import { __reset as resetAsyncStorage } from '../../__mocks__/async-storage';

/**
 * اختبارات عطل ميداني: حلقة البصمة اللانهائية على أندرويد (MIUI/HyperOS).
 *
 * نافذة البصمة النظامية تُطلق `AppState`: active → inactive → active عند فتحها وإغلاقها،
 * وبعض أجهزة MIUI تُوصل هذه الأحداث **متأخرة** بعد نجاح التحقق. قبل الإصلاح كان المستمع
 * يحسبها خمولاً طويلاً فيعيد `locked = true` فور النجاح ويطلب البصمة من جديد → حلقة.
 *
 * هنا نحاكي نفس التتابع بنفس دوال القرار التي تستعملها البوابة
 * (`src/lib/lock-guard.ts`)، وبنفس ترتيب LockGate.tsx، ونثبت:
 *  - لا إعادة قفل بعد النجاح مهما تأخرت أحداث MIUI أو تكرّرت،
 *  - لا أكثر من مصادقة تلقائية واحدة كل ١٠ ثوانٍ،
 *  - حفظ الجلسة ينجو من إعادة تركيب المكوّن.
 */

const AUTO_LOCK_MS = 15 * 60 * 1000; // ربع ساعة — نفس الثابت في security.ts
const T0 = 1_000_000;

beforeEach(() => {
  __resetLockGuardSessionForTests();
  resetAsyncStorage();
});

/** سياق مصغّر يحاكي حراس LockGate (refs + useState) بلا React */
interface GateContext {
  now: number;
  enabled: boolean;
  locked: boolean;
  authenticating: boolean;
  authEndedAt: number;
  backgroundedAt: number | null;
  autoTriggered: boolean;
  prompts: number;
  relocks: number;
}

function newGate(overrides: Partial<GateContext> = {}): GateContext {
  return {
    now: T0,
    enabled: true,
    locked: true,
    authenticating: false,
    authEndedAt: 0,
    backgroundedAt: null,
    autoTriggered: false,
    prompts: 0,
    relocks: 0,
    ...overrides,
  };
}

/** نفس مستمع AppState في LockGate.tsx حرفياً (بلا JSX) */
function deliverAppState(gate: GateContext, state: string): boolean {
  const decision = decideAppStateEvent({
    state,
    now: gate.now,
    enabled: gate.enabled,
    autoLockMs: AUTO_LOCK_MS,
    authenticating: gate.authenticating,
    authEndedAt: gate.authEndedAt,
    backgroundedAt: gate.backgroundedAt,
  });
  if (decision.ignored) return true;
  gate.backgroundedAt = decision.backgroundedAt;
  if (decision.relock) {
    gate.autoTriggered = false;
    armAutoAttempt(); // قفل حقيقي بعد خمول = تسليح محاولة تلقائية واحدة
    markSessionLocked();
    gate.locked = true;
    gate.relocks += 1;
  }
  return false;
}

/** نفس حارس التزامن: محاولة واحدة في أي لحظة (isAuthenticatingRef) */
function startAttempt(gate: GateContext): boolean {
  if (gate.authenticating) return false;
  gate.authenticating = true;
  gate.prompts += 1;
  return true;
}

/** نفس ما يفعله نجاح/فشل authenticateAsync + الـfinally في البوابة */
function finishAuth(gate: GateContext, ok: boolean): void {
  gate.authenticating = false;
  if (ok) {
    gate.backgroundedAt = null; // تصفير الخمول فور النجاح
    markSessionUnlocked();
    gate.locked = false;
  }
  gate.authEndedAt = gate.now; // فترة السماح تبدأ من انتهاء المصادقة
}

/** نفس تأثير المصادقة التلقائية في LockGate.tsx (مع قاطع التيار) */
function autoAttempt(gate: GateContext): boolean {
  if (!gate.locked) return false;
  if (!canAutoPromptNow(gate.autoTriggered, gate.now)) return false;
  gate.autoTriggered = true;
  noteAutoTrigger(gate.now);
  return startAttempt(gate);
}

describe('حلقة MIUI: النجاح يصفّر الخمول فلا إعادة قفل مهما تأخرت الأحداث', () => {
  it('تتابع MIUI المتأخر: نجاح ثم بعد 2.5 ثانية inactive → active مع خمول قديم عالق', () => {
    // خمول حقيقي قديم (٢٠ دقيقة) — وهو ما كان يُعيد القفل بعد النجاح قبل الإصلاح
    const gate = newGate({ backgroundedAt: T0 - 20 * 60 * 1000 });

    // ١) القفل التلقائي الأول: نافذة واحدة فقط
    expect(autoAttempt(gate)).toBe(true);
    expect(gate.prompts).toBe(1);

    // ٢) أثناء المصادقة: أحداث MIUI تُهمل كلياً (حتى لا يُسجَّل خمول وهمي)
    gate.now = T0 + 120;
    expect(deliverAppState(gate, 'inactive')).toBe(true);

    // ٣) نجاح المصادقة: الخمول يُصفَّر وتبدأ فترة السماح من **انتهاء** المصادقة
    gate.now = T0 + 1500;
    finishAuth(gate, true);
    expect(gate.locked).toBe(false);
    expect(gate.backgroundedAt).toBeNull();
    expect(gate.authEndedAt).toBe(T0 + 1500);

    // ٤) MIUI تُوصل inactive → active متأخرة بعد ٢٫٥ ثانية (داخل فترة السماح ٤ ثوانٍ)
    gate.now = T0 + 4000; // 2500ms بعد الانتهاء
    expect(deliverAppState(gate, 'inactive')).toBe(true);
    gate.now = T0 + 4100;
    expect(deliverAppState(gate, 'active')).toBe(true);

    // ٥) وحتى لو وصلت بعد انتهاء فترة السماح: الخمول null ⇒ لا إعادة قفل
    gate.now = T0 + 5600; // 4100ms بعد الانتهاء (> 4000)
    expect(deliverAppState(gate, 'inactive')).toBe(false);
    expect(gate.backgroundedAt).toBe(T0 + 5600); // خروج حقيقي يُسجَّل الآن
    gate.now = T0 + 5700;
    expect(deliverAppState(gate, 'active')).toBe(false);

    expect(gate.relocks).toBe(0);
    expect(gate.locked).toBe(false);
    expect(gate.prompts).toBe(1); // لا نافذة بصمة ثانية
    expect(isSessionUnlocked()).toBe(true);
  });

  it('حتى لو أُعيد تركيب المكوّن بعد النجاح، جلسة الفتح تمنع القفل والمصادقة', () => {
    const gate = newGate();
    autoAttempt(gate);
    gate.now = T0 + 800;
    finishAuth(gate, true);
    expect(gate.locked).toBe(false);

    // إعادة تركيب: حالة useState جديدة = القفل يبدأ من الجلسة لا من false
    expect(isSessionUnlocked()).toBe(true);
    const remounted = newGate({ locked: !isSessionUnlocked() });
    expect(remounted.locked).toBe(false);

    // ومع ذلك، لو قُفل التطبيق لسبب خارجي: لا مصادقة تلقائية داخل نافذة ١٠ ثوانٍ
    remounted.locked = true;
    remounted.now = T0 + 3000;
    expect(autoAttempt(remounted)).toBe(false);
    expect(remounted.prompts).toBe(0);
  });

  it('محاولة متداخلة أثناء التحقق تُرفض (حارس التزامن)', () => {
    const gate = newGate();
    expect(startAttempt(gate)).toBe(true);
    expect(startAttempt(gate)).toBe(false);
    expect(startAttempt(gate)).toBe(false);
    expect(gate.prompts).toBe(1);
    finishAuth(gate, false);
    expect(startAttempt(gate)).toBe(true); // زر الفتح اليدوي بعد الإلغاء
    expect(gate.prompts).toBe(2);
  });

  it('فشل المصادقة يبقي القفل ولا يعيد الإطلاق تلقائياً', () => {
    const gate = newGate({ autoTriggered: true });
    startAttempt(gate);
    gate.now = T0 + 500;
    expect(deliverAppState(gate, 'inactive')).toBe(true); // داخل نافذة التحقق
    gate.now = T0 + 800;
    finishAuth(gate, false);
    expect(gate.locked).toBe(true);
    expect(gate.relocks).toBe(0);
    expect(gate.prompts).toBe(1);
    expect(startAttempt(gate)).toBe(true); // يدوي فقط
  });
});

describe('قاطع التيار ضد التكرار التلقائي', () => {
  it('لا يسمح بمحاولة تلقائية ثانية قبل ١٠ ثوانٍ ولا بعدها إلا بقفل حقيقي', () => {
    const gate = newGate();
    expect(autoAttempt(gate)).toBe(true);
    finishAuth(gate, true);

    // قفل غير متوقع بعد ثانيتين (قفل جديد يصفّر مؤشر القفل) — يُمنع بقاطع التيار
    gate.now = T0 + 2000;
    gate.locked = true;
    gate.autoTriggered = false;
    expect(autoAttempt(gate)).toBe(false); // يظهر الزر اليدوي فقط
    expect(gate.prompts).toBe(1);

    // وحتى بعد انتهاء نافذة العشر ثوانٍ: المحاولة التلقائية مصروفة لهذه العملية
    gate.now = T0 + AUTO_TRIGGER_COOLDOWN_MS + 1;
    gate.autoTriggered = false;
    expect(autoAttempt(gate)).toBe(false);
    expect(gate.prompts).toBe(1);
  });

  it('armAutoAttempt: المحاولة الواحدة محجوزة على مستوى العملية', () => {
    expect(hasAutoAttempted()).toBe(false);
    expect(canAutoPromptNow(false, T0)).toBe(true);

    noteAutoTrigger(T0);
    expect(hasAutoAttempted()).toBe(true);
    // حتى بعد وقت طويل: لا محاولة تلقائية ثانية في نفس العملية
    expect(canAutoPromptNow(false, T0 + AUTO_TRIGGER_COOLDOWN_MS * 10)).toBe(false);

    // قفل حقيقي بعد خمول (أو إعادة تفعيل القفل) يعيد التسليح
    armAutoAttempt();
    expect(hasAutoAttempted()).toBe(false);
    expect(canAutoPromptNow(false, T0 + AUTO_TRIGGER_COOLDOWN_MS * 10)).toBe(true);
  });

  it('shouldTripRenderStorm: يكشف حلقة تصيير ويوقف التلقائي', () => {
    const rapid = Array.from({ length: 41 }, (_, i) => T0 + i * 10);
    expect(shouldTripRenderStorm(rapid, T0 + 500)).toBe(true);
    expect(shouldTripRenderStorm(rapid.slice(0, 40), T0 + 500)).toBe(false);
    expect(shouldTripRenderStorm([], T0)).toBe(false);
    // تصييرات قديمة خارج النافذة لا تُحسب
    const old = Array.from({ length: 45 }, (_, i) => T0 - 10_000 + i);
    expect(shouldTripRenderStorm(old, T0)).toBe(false);
  });

  it('shouldAutoTrigger: مرة واحدة لكل قفل + فاصل زمني', () => {
    expect(shouldAutoTrigger(false, 0, T0)).toBe(true);
    expect(shouldAutoTrigger(true, 0, T0)).toBe(false); // صُرفت لهذا القفل
    expect(shouldAutoTrigger(false, T0, T0 + 9999)).toBe(false);
    expect(shouldAutoTrigger(false, T0, T0 + AUTO_TRIGGER_COOLDOWN_MS)).toBe(true);
    expect(AUTO_TRIGGER_COOLDOWN_MS).toBe(10_000);
  });

  it('الخروج الحقيقي الطويل يُعيد القفل ويُصفّر القاطع', () => {
    const gate = newGate({ locked: false, autoTriggered: true });

    gate.now = T0 + 1000;
    expect(deliverAppState(gate, 'inactive')).toBe(false);
    expect(gate.backgroundedAt).toBe(T0 + 1000);

    // عودة بعد ١٦ دقيقة → قفل حقيقي
    gate.now = T0 + 1000 + 16 * 60 * 1000;
    expect(deliverAppState(gate, 'active')).toBe(false);
    expect(gate.relocks).toBe(1);
    expect(gate.locked).toBe(true);
    expect(gate.autoTriggered).toBe(false); // سُمح بمحاولة تلقائية لهذا القفل

    expect(autoAttempt(gate)).toBe(true);
    expect(gate.prompts).toBe(1);
  });

  it('قفل معطّل ⇒ كل الأحداث تُهمل ولا تُسجّل خمولاً', () => {
    const gate = newGate({ enabled: false, locked: false });
    gate.now = T0;
    expect(deliverAppState(gate, 'inactive')).toBe(true);
    expect(gate.backgroundedAt).toBeNull();
    gate.now = T0 + 16 * 60 * 1000;
    expect(deliverAppState(gate, 'active')).toBe(true);
    expect(gate.relocks).toBe(0);
  });
});

describe('حارس الجلسة — ينجو من إعادة التركيب', () => {
  it('markSessionUnlocked ثم markSessionLocked يعيد الحماية', () => {
    expect(isSessionUnlocked()).toBe(false);
    markSessionUnlocked();
    expect(isSessionUnlocked()).toBe(true);
    markSessionLocked();
    expect(isSessionUnlocked()).toBe(false);
  });
});

describe('دوال الحارس النقية — الحدود الزمنية', () => {
  it('isBiometricWindow: صحيح أثناء التحقق وفي فترة السماح (٤ ثوانٍ) فقط', () => {
    expect(isBiometricWindow(true, 0, T0)).toBe(true);
    expect(isBiometricWindow(true, T0 - 10_000, T0)).toBe(true);
    expect(isBiometricWindow(false, T0, T0)).toBe(true);
    expect(isBiometricWindow(false, T0, T0 + AUTH_GRACE_MS - 1)).toBe(true);
    expect(isBiometricWindow(false, T0, T0 + AUTH_GRACE_MS)).toBe(false);
    expect(isBiometricWindow(false, T0, T0 + AUTH_GRACE_MS + 1)).toBe(false);
    expect(isBiometricWindow(false, 0, T0)).toBe(false);
    // رجوع ساعة النظام للخلف يبقى داخل النافذة (احتياط من قفل خاطئ)
    expect(isBiometricWindow(false, T0 + 5000, T0)).toBe(true);
    expect(AUTH_GRACE_MS).toBe(4000);
  });

  it('shouldRelockAfterReturn: يتطلب وقت خروج مسجّلاً يتجاوز المدة', () => {
    expect(shouldRelockAfterReturn(null, T0, AUTO_LOCK_MS)).toBe(false);
    expect(shouldRelockAfterReturn(T0, T0 + AUTO_LOCK_MS, AUTO_LOCK_MS)).toBe(false);
    expect(shouldRelockAfterReturn(T0, T0 + AUTO_LOCK_MS + 1, AUTO_LOCK_MS)).toBe(true);
    expect(shouldRelockAfterReturn(T0, T0 + 1000, 0)).toBe(false);
  });
});

describe('الفتح المستمر عبر إعادة تشغيل JS (MIUI Activity recreation)', () => {
  it('isUnlockStillFresh: نافذة ١٥ ثانية فقط، وساعة راجعة = غير حديث', () => {
    expect(isUnlockStillFresh(0, T0)).toBe(false);
    expect(isUnlockStillFresh(T0, T0)).toBe(true);
    expect(isUnlockStillFresh(T0, T0 + PERSISTENT_UNLOCK_MS - 1)).toBe(true);
    expect(isUnlockStillFresh(T0, T0 + PERSISTENT_UNLOCK_MS)).toBe(false);
    expect(isUnlockStillFresh(T0, T0 - 1)).toBe(false); // ساعة النظام رجعت للخلف
    expect(PERSISTENT_UNLOCK_MS).toBe(15_000);
  });

  it('نجاح البصمة يُحفظ في التخزين: إعادة تشغيل JS بعد ٣ ثوانٍ تفتح بلا بصمة', async () => {
    await persistUnlock(T0);

    // محاكاة إعادة تشغيل JS الكامل: ذاكرة الوحدة تُمسح بالكامل
    __resetLockGuardSessionForTests();
    expect(isSessionUnlocked()).toBe(false);

    const boot = await registerBoot(T0 + 3000);
    expect(boot.unlockedRecently).toBe(true);
    expect(boot.bootLoop).toBe(false);

    // وبعد انتهاء النافذة (١٦ ثانية) يُطلب القفل من جديد
    const later = await registerBoot(T0 + 16_000);
    expect(later.unlockedRecently).toBe(false);
  });

  it('registerBoot: الإقلاع الأول لا يفتح تلقائياً ولا يُعدّ حلقة', async () => {
    const first = await registerBoot(T0);
    expect(first.unlockedRecently).toBe(false);
    expect(first.bootLoop).toBe(false);
    expect(first.boots).toEqual([T0]);
    expect((await peekPersistedLockState()).boots).toEqual([T0]);
  });

  it('ثلاثة إقلاعات خلال ٢٠ ثانية = حلقة إقلاع (أكثر من مرتين)', async () => {
    await clearPersistedUnlock();
    await registerBoot(T0);
    await registerBoot(T0 + 1000);
    const third = await registerBoot(T0 + 2000);
    expect(third.bootLoop).toBe(true);
    expect(third.boots).toHaveLength(3);
    expect(BOOT_LOOP_THRESHOLD).toBe(2);
    expect(BOOT_LOOP_WINDOW_MS).toBe(20_000);
  });

  it('إقلاعات متباعدة لا تُعدّ حلقة، والقديم يُقصّ من النافذة', async () => {
    await clearPersistedUnlock();
    await registerBoot(T0);
    await registerBoot(T0 + 5000);
    const third = await registerBoot(T0 + 25_000); // الإقلاع الأول خارج النافذة
    expect(third.bootLoop).toBe(false);
    expect(third.boots).toEqual([T0 + 5000, T0 + 25_000]);
  });

  it('isBootLoop وpruneBootTimes: الحدود والحالات الفاسدة', () => {
    expect(isBootLoop([], T0)).toBe(false);
    expect(isBootLoop([T0, T0 + 1000], T0 + 2000)).toBe(false);
    expect(isBootLoop([T0, T0 + 1000, T0 + 2000], T0 + 2000)).toBe(true);
    expect(isBootLoop([T0, NaN, T0 + 1000, T0 + 2000], T0 + 2000)).toBe(true);
    expect(pruneBootTimes([T0, T0 + 25_000], T0 + 26_000)).toEqual([T0 + 25_000]);
    expect(pruneBootTimes([], T0)).toEqual([]);
  });

  it('clearPersistedUnlock يُنهي نافذة الفتح (قفل حقيقي)', async () => {
    await persistUnlock(T0);
    await clearPersistedUnlock();
    const boot = await registerBoot(T0 + 1000);
    expect(boot.unlockedRecently).toBe(false);
    expect((await peekPersistedLockState()).unlockedAt).toBe(0);
  });

  it('تخزين تالف أو غائب لا يرمي: يعود الحالة الافتراضية الآمنة', async () => {
    resetAsyncStorage();
    const boot = await registerBoot(T0);
    expect(boot.unlockedRecently).toBe(false);
    expect(boot.bootLoop).toBe(false);
  });
});

/**
 * ستارة الخصوصية: دالة قرار نقية واحدة، تستعملها طبقة الغطاء في الجذر.
 * المطلوب إثباته: قرار العرض مستقل تماماً عن قرار القفل — لا يُعيد القفل ولا
 * يُلغيه، ولا يتأثر بفترة السماح الحيوية.
 */
describe('ستارة الخصوصية — قرار الظهور وحده', () => {
  it('تظهر في background وinactive ولا تظهر في active', () => {
    expect(shouldShowPrivacyCover('background')).toBe(true);
    expect(shouldShowPrivacyCover('inactive')).toBe(true);
    expect(shouldShowPrivacyCover('active')).toBe(false);
  });

  it('أي حالة غير معروفة أو قيمة فاسدة ⇒ لا ستارة (لا تغطية خاطئة لواجهة مرئية)', () => {
    expect(shouldShowPrivacyCover('unknown')).toBe(false);
    expect(shouldShowPrivacyCover('extension')).toBe(false);
    expect(shouldShowPrivacyCover('')).toBe(false);
    expect(shouldShowPrivacyCover('BACKGROUND')).toBe(false); // حالة أحرف كبيرة ليست حالة نظام
    expect(shouldShowPrivacyCover(undefined as unknown as string)).toBe(false);
    expect(shouldShowPrivacyCover(null as unknown as string)).toBe(false);
  });

  it('التتابع background → inactive → active: متكرر (idempotent) بلا حالة داخلية عالقة', () => {
    // الخروج: inactive ثم background — الستارة مطلوبة في الحالتين معاً
    expect(shouldShowPrivacyCover('inactive')).toBe(true);
    expect(shouldShowPrivacyCover('background')).toBe(true);
    // العودة: active مرتين متتاليتين ⇒ false في المرتين (لا تنقّل عكسي)
    expect(shouldShowPrivacyCover('active')).toBe(false);
    expect(shouldShowPrivacyCover('active')).toBe(false);
    // دورة كاملة تعيد نفس القيم حرفياً: الدالة بلا ذاكرة
    expect(shouldShowPrivacyCover('background')).toBe(true);
    expect(shouldShowPrivacyCover('active')).toBe(false);
  });

  it('ظهور الستارة عند الخروج لا يقفل التطبيق ولا يُسجّل إعادة قفل', () => {
    const gate = newGate({ locked: false });
    gate.now = T0;
    expect(shouldShowPrivacyCover('background')).toBe(true);
    expect(deliverAppState(gate, 'background')).toBe(false);
    expect(gate.locked).toBe(false);
    expect(gate.relocks).toBe(0);
    expect(gate.backgroundedAt).toBe(T0); // خروج حقيقي يُسجَّل كما كان
  });

  it('الستارة لا تُعطّل إعادة القفل بعد خمول فعلي (٥ دقائق عودة بعد ربع ساعة)', () => {
    const gate = newGate({ locked: false });
    gate.now = T0;
    expect(shouldShowPrivacyCover('inactive')).toBe(true);
    expect(deliverAppState(gate, 'inactive')).toBe(false);

    gate.now = T0 + 16 * 60 * 1000;
    expect(shouldShowPrivacyCover('active')).toBe(false);
    expect(deliverAppState(gate, 'active')).toBe(false);

    expect(gate.relocks).toBe(1);
    expect(gate.locked).toBe(true);
    expect(gate.backgroundedAt).toBeNull();
  });

  it('الستارة لا تلغي حارس نافذة البصمة: الحدث يبقى مُهمَلاً كما هو', () => {
    const gate = newGate({ authenticating: true, backgroundedAt: T0 - 20 * 60 * 1000 });
    // نافذة البصمة مفتوحة: الستارة تظهر (مقصود)، لكن القفل يُهمل الحدث تماماً
    expect(shouldShowPrivacyCover('inactive')).toBe(true);
    expect(deliverAppState(gate, 'inactive')).toBe(true);
    expect(gate.backgroundedAt).toBe(T0 - 20 * 60 * 1000); // لم يُسجَّل خمول وهمي
    expect(gate.relocks).toBe(0);
    expect(gate.locked).toBe(true);
  });

  it('قفل معطّل: الستارة قرار عرض مستقل يظهر حتى مع تعطيل القفل', () => {
    const gate = newGate({ enabled: false, locked: false });
    expect(shouldShowPrivacyCover('background')).toBe(true);
    expect(deliverAppState(gate, 'background')).toBe(true); // قرار القفل لم يتغيّر
    expect(gate.backgroundedAt).toBeNull();
    expect(gate.relocks).toBe(0);
  });
});
