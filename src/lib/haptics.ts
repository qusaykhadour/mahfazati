// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { Platform } from 'react-native';

/**
 * خريطة الرجعة اللمسية المركزية — v4.6.0 / M1.
 *
 * الواجهة الوحيدة التي تستدعي `expo-haptics` في التطبيق. كل حدث يناظر بنداً في
 * §3.2 من مواصفات الحركة. القواعد الملزمة:
 *  - رجعة واحدة كحد أقصى كل 150 ملّي ثانية.
 *  - لا شيء على الويب (الواجهة صامتة تماماً).
 *  - فشل الرجعة أو رفضها لا يعطّل الإجراء أبداً.
 *  - لا إعداد مستخدم جديد ولا رجعة أثناء الحركة لكل إطار.
 *  - نجاح حفظ الحركة (`txSaved`) لا يُستدعى إلا بعد الالتزام الدائم (M3)؛
 *    لا مستدعي له الآن لأن `addTx` يعود قبل استقرار الكتابة على القرص.
 */

export const HAPTIC_MIN_INTERVAL_MS = 150;

export type HapticEvent =
  | 'authSuccess'
  | 'authError'
  | 'swipeThreshold'
  | 'txSaved'
  | 'tabSwitch'
  | 'deleteOrUndo'
  /** v4.6.1 — البند #8: لمسة خفيفة عند ضغط أي زر/مبدّل/FAB. */
  | 'press';

export interface HapticsDriver {
  notification(type: 'success' | 'error'): Promise<void> | void;
  impact(style: 'light' | 'medium'): Promise<void> | void;
  selection(): Promise<void> | void;
}

let driver: HapticsDriver | null | undefined;
let injected: HapticsDriver | null = null;
let lastFiredAt = -Infinity;
let clock: () => number = () => Date.now();

function resolveDriver(): HapticsDriver | null {
  if (injected) return injected;
  if (driver !== undefined) return driver;
  if (Platform.OS === 'web') {
    driver = null;
    return null;
  }
  try {
    // Lazy load: web and Jest must never pull the native module eagerly.
    const mod = require('expo-haptics') as {
      default?: Record<string, unknown>;
      notificationAsync?: unknown;
    } & Record<string, unknown>;
    const api = (mod && typeof mod.notificationAsync === 'function' ? mod : mod?.default) as
      | Record<string, unknown>
      | undefined;
    if (!api || typeof api.notificationAsync !== 'function' || typeof api.impactAsync !== 'function'
      || typeof api.selectionAsync !== 'function') {
      driver = null;
      return null;
    }
    const notificationEnum = (api.NotificationFeedbackType ?? {}) as Record<string, unknown>;
    const impactEnum = (api.ImpactFeedbackStyle ?? {}) as Record<string, unknown>;
    const notificationAsync = api.notificationAsync as (type: unknown) => Promise<void>;
    const impactAsync = api.impactAsync as (style: unknown) => Promise<void>;
    const selectionAsync = api.selectionAsync as () => Promise<void>;
    driver = {
      notification: (type) => notificationAsync(type === 'success' ? notificationEnum.Success : notificationEnum.Error),
      impact: (style) => impactAsync(style === 'medium' ? impactEnum.Medium : impactEnum.Light),
      selection: () => selectionAsync(),
    };
    return driver;
  } catch {
    driver = null;
    return null;
  }
}

function run(event: HapticEvent): void {
  if (Platform.OS === 'web') return;
  const now = clock();
  if (now - lastFiredAt < HAPTIC_MIN_INTERVAL_MS) return;
  const api = resolveDriver();
  if (!api) return;
  lastFiredAt = now;
  try {
    let result: Promise<void> | void;
    switch (event) {
      case 'authSuccess':
        result = api.notification('success');
        break;
      case 'authError':
        result = api.notification('error');
        break;
      case 'swipeThreshold':
        result = api.impact('medium');
        break;
      case 'txSaved':
      case 'deleteOrUndo':
      case 'press':
        result = api.impact('light');
        break;
      case 'tabSwitch':
        result = api.selection();
        break;
    }
    if (result && typeof result.catch === 'function') result.catch(() => undefined);
  } catch {
    // Haptics are best effort and never block a financial or privacy action.
  }
}

/** نقطة واحدة لكل الأحداث؛ تحترم الحد الزمني والويب ولا ترمي. */
export function triggerHaptic(event: HapticEvent): void {
  run(event);
}

export const hapticAuthSuccess = (): void => run('authSuccess');
export const hapticAuthError = (): void => run('authError');
export const hapticSwipeThreshold = (): void => run('swipeThreshold');
/** Call only after the ledger write is durably committed (M3). */
export const hapticTxSaved = (): void => run('txSaved');
export const hapticTabSwitch = (): void => run('tabSwitch');
export const hapticDeleteOrUndo = (): void => run('deleteOrUndo');
/** v4.6.1 — البند #8: رجعة خفيفة (`ImpactFeedbackStyle.Light`) للضغط اللمسي. */
export const hapticPress = (): void => run('press');

/** Test hooks: inject a driver and a clock without touching native modules. */
export function __setHapticsDriverForTests(next: HapticsDriver | null): void {
  injected = next;
}

export function __setHapticsClockForTests(next: (() => number) | null): void {
  clock = next ?? (() => Date.now());
}

export function __resetHapticsForTests(): void {
  injected = null;
  driver = undefined;
  lastFiredAt = -Infinity;
  clock = () => Date.now();
}
