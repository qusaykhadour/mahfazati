import {
  AUTH_GRACE_MS,
  decideAppStateEvent,
  isBiometricWindow,
  shouldRelockAfterReturn,
} from '../lock-guard';

/**
 * اختبار عطل ميداني: حلقة البصمة اللانهائية على أندرويد (MIUI/HyperOS).
 *
 * نافذة البصمة النظامية تُطلق `AppState`: active → inactive → active عند فتحها وإغلاقها.
 * قبل الإصلاح كان المستمع يحسب هذا "غياباً" طويلاً فيعيد `locked = true` فور نجاح
 * المصادقة ويستدعي البصمة من جديد → حلقة بلا فتح.
 *
 * هنا نحاكي نفس تتابع الأحداث بنفس دالة القرار التي تستعملها البوابة
 * (`decideAppStateEvent` من `src/lib/lock-guard.ts`)، مع مصادقة وهمية تنجح،
 * ونثبت: لا إعادة قفل، ولا موجة استدعاءات جديدة، ولا تسجيل خمول وهمي.
 */

const AUTO_LOCK_MS = 15 * 60 * 1000; // ربع ساعة — نفس الثابت في security.ts
const T0 = 1_000_000;

/** سياق مصغّر يحاكي حراس LockGate الثلاثة (refs) بلا React */
interface GateContext {
  now: number;
  enabled: boolean;
  locked: boolean;
  authenticating: boolean;
  lastAuthSuccessAt: number;
  lastAwayAt: number | null;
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
    lastAuthSuccessAt: 0,
    lastAwayAt: null,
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
    lastAuthSuccessAt: gate.lastAuthSuccessAt,
    lastAwayAt: gate.lastAwayAt,
  });
  if (decision.ignored) return true;
  gate.lastAwayAt = decision.lastAwayAt;
  if (decision.clearAutoTriggered) gate.autoTriggered = false;
  if (decision.relock) {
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

/** نفس ما يفعله نجاح authenticateAsync في البوابة */
function authSucceeded(gate: GateContext): void {
  gate.authenticating = false;
  gate.lastAuthSuccessAt = gate.now;
  gate.locked = false;
}

function authFailed(gate: GateContext): void {
  gate.authenticating = false;
}

describe('حارس بوابة القفل — منع حلقة إعادة القفل بعد نجاح البصمة', () => {
  it('نجاح المصادقة مع تتابع AppState (inactive/active) لا يعيد القفل ولا يطلب بصمة جديدة', () => {
    const gate = newGate();

    // ١) قفل حقيقي جديد → محاولة تلقائية واحدة (autoTriggeredRef)
    expect(startAttempt(gate)).toBe(true);
    expect(gate.prompts).toBe(1);
    gate.autoTriggered = true;

    // ٢) نافذة البصمة تُطلق انتقالات AppState أثناء التحقق — تُهمل كلياً
    gate.now = T0 + 120;
    expect(deliverAppState(gate, 'inactive')).toBe(true);
    gate.now = T0 + 240;
    expect(deliverAppState(gate, 'active')).toBe(true);

    // ٣) نجاح المصادقة: يُفتح القفل وتُسجَّل فترة السماح
    gate.now = T0 + 900;
    authSucceeded(gate);
    expect(gate.locked).toBe(false);

    // ٤) أحداث ما بعد الإغلاق داخل فترة السماح — تُهمل ولا تُسجّل خمولاً
    gate.now = T0 + 950;
    expect(deliverAppState(gate, 'active')).toBe(true);
    gate.now = T0 + 1200;
    expect(deliverAppState(gate, 'inactive')).toBe(true);
    gate.now = T0 + 1500;
    expect(deliverAppState(gate, 'active')).toBe(true);

    // ٥) حتى لو وصل حدث متأخر بعد ١٦ دقيقة: لا يوجد وقت خمول مسجّل ⇒ لا إعادة قفل
    gate.now = T0 + 16 * 60 * 1000;
    deliverAppState(gate, 'active');

    expect(gate.relocks).toBe(0);
    expect(gate.locked).toBe(false);
    expect(gate.prompts).toBe(1); // لا موجة استدعاءات جديدة
  });

  it('محاولة متداخلة أثناء التحقق تُرفض (حارس التزامن)', () => {
    const gate = newGate();
    expect(startAttempt(gate)).toBe(true);
    expect(startAttempt(gate)).toBe(false); // نقرة ثانية أو تأثير آخر
    expect(startAttempt(gate)).toBe(false);
    expect(gate.prompts).toBe(1);
    // وبعد انتهاء النافذة (نجاح أو فشل) يُسمح بمحاولة جديدة
    authFailed(gate);
    expect(startAttempt(gate)).toBe(true);
    expect(gate.prompts).toBe(2);
  });

  it('فشل المصادقة يبقي القفل ولا يعيد الإطلاق تلقائياً', () => {
    const gate = newGate({ autoTriggered: true });
    startAttempt(gate);
    gate.now = T0 + 500;
    deliverAppState(gate, 'inactive'); // داخل نافذة التحقق ⇒ مهمل
    gate.now = T0 + 800;
    authFailed(gate);
    expect(gate.locked).toBe(true);
    expect(gate.relocks).toBe(0);
    expect(gate.prompts).toBe(1);
    // زر الفتح اليدوي يعمل بعد الإلغاء
    expect(startAttempt(gate)).toBe(true);
  });

  it('القفل الحقيقي بعد خمول فعلي يعمل ويعيد السماح بمحاولة تلقائية واحدة فقط', () => {
    const gate = newGate({ locked: false, autoTriggered: true });

    gate.now = T0 + 1000;
    expect(deliverAppState(gate, 'inactive')).toBe(false);
    expect(gate.lastAwayAt).toBe(T0 + 1000);

    // عودة بعد ١٦ دقيقة → قفل حقيقي
    gate.now = T0 + 1000 + 16 * 60 * 1000;
    expect(deliverAppState(gate, 'active')).toBe(false);
    expect(gate.relocks).toBe(1);
    expect(gate.locked).toBe(true);
    expect(gate.autoTriggered).toBe(false); // سُمح بمحاولة تلقائية واحدة لهذا القفل

    // محاولة واحدة فقط لهذا القفل
    expect(startAttempt(gate)).toBe(true);
    gate.autoTriggered = true;
    expect(startAttempt(gate)).toBe(false);
    expect(gate.prompts).toBe(1);
  });

  it('العودة قبل مدة الخمول لا تقفل (وتُصفّر وقت الغياب)', () => {
    const gate = newGate({ locked: false });
    gate.now = T0;
    deliverAppState(gate, 'background');
    gate.now = T0 + 60 * 1000; // دقيقة واحدة
    expect(deliverAppState(gate, 'active')).toBe(false);
    expect(gate.relocks).toBe(0);
    expect(gate.locked).toBe(false);
    expect(gate.lastAwayAt).toBeNull();
  });
});

describe('دوال الحارس النقية — الحدود الزمنية', () => {
  it('isBiometricWindow: صحيح أثناء التحقق وفي أي لحظة من فترة السماح فقط', () => {
    expect(isBiometricWindow(true, 0, T0)).toBe(true);
    expect(isBiometricWindow(true, T0 - 10_000, T0)).toBe(true);
    expect(isBiometricWindow(false, T0, T0)).toBe(true);
    expect(isBiometricWindow(false, T0, T0 + AUTH_GRACE_MS - 1)).toBe(true);
    expect(isBiometricWindow(false, T0, T0 + AUTH_GRACE_MS)).toBe(false);
    expect(isBiometricWindow(false, T0, T0 + AUTH_GRACE_MS + 1)).toBe(false);
    // بلا نجاح سابق: لا نافذة
    expect(isBiometricWindow(false, 0, T0)).toBe(false);
    // رجوع ساعة النظام للخلف يبقى داخل النافذة (احتياط من قفل خاطئ)
    expect(isBiometricWindow(false, T0 + 5000, T0)).toBe(true);
    expect(AUTH_GRACE_MS).toBe(2000);
  });

  it('shouldRelockAfterReturn: يتطلب وقت خمول مسجّلاً يتجاوز المدة', () => {
    expect(shouldRelockAfterReturn(null, T0, AUTO_LOCK_MS)).toBe(false);
    expect(shouldRelockAfterReturn(T0, T0 + AUTO_LOCK_MS, AUTO_LOCK_MS)).toBe(false); // بالتساوي لا يقفل
    expect(shouldRelockAfterReturn(T0, T0 + AUTO_LOCK_MS + 1, AUTO_LOCK_MS)).toBe(true);
    expect(shouldRelockAfterReturn(T0, T0 + 1000, 0)).toBe(false);
  });

  it('قفل معطّل ⇒ كل أحداث AppState تُهمل ولا تُسجّل خمولاً', () => {
    const gate = newGate({ enabled: false, locked: false });
    gate.now = T0;
    expect(deliverAppState(gate, 'inactive')).toBe(true);
    expect(gate.lastAwayAt).toBeNull();
    gate.now = T0 + 16 * 60 * 1000;
    expect(deliverAppState(gate, 'active')).toBe(true);
    expect(gate.relocks).toBe(0);
    expect(gate.locked).toBe(false);
  });
});
