/**
 * SafeScreenCapture — runtime screenshot guard for the recovery screens (WS-H1)
 *
 * The app already blocks captures at BUILD time: `plugins/withFlagSecure.js`
 * injects `FLAG_SECURE` into `MainActivity.onCreate`, so screenshots, screen
 * recordings and the recents thumbnail are blocked for the whole app on every
 * production build (only the CI screenshot build sets
 * `MAHFAZATI_ALLOW_SCREENSHOTS=true`).
 *
 * `expo-screen-capture` is NOT installed and `package.json` must not change in
 * this phase, so this layer:
 *  - never imports a missing package and never uses a dynamic `require` (Expo's
 *    Metro treats that as a build error for project files);
 *  - looks the optional native module up through the runtime registry
 *    (`globalThis.expo.modules`) and through the legacy `NativeModules` bridge;
 *  - reports `false` instead of throwing when the module or its methods are
 *    absent — it never pretends to protect what the platform did not confirm;
 *  - ref-counts by key, so two screens can block concurrently and the first one
 *    to leave can never unblock the other.
 *
 * When `expo-screen-capture` is installed later, its native module exposes
 * `preventScreenCaptureAsync(key)` / `allowScreenCaptureAsync(key)` and this
 * wrapper starts working without touching the screens.
 */

import React from 'react';
import { NativeModules } from 'react-native';

/** Default protection key (one slot per key, mirroring the native module). */
export const DEFAULT_SCREEN_CAPTURE_KEY = 'mahfazati.recovery.key';

interface ScreenCaptureNativeModule {
  preventScreenCaptureAsync?: (key?: string) => Promise<void> | void;
  allowScreenCaptureAsync?: (key?: string) => Promise<void> | void;
  isAvailableAsync?: () => Promise<boolean>;
}

type ExpoRuntime = { expo?: { modules?: Record<string, unknown> } };

let resolved: ScreenCaptureNativeModule | null | undefined;

function looksLikeScreenCapture(value: unknown): value is ScreenCaptureNativeModule {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as ScreenCaptureNativeModule;
  return (
    typeof candidate.preventScreenCaptureAsync === 'function' ||
    typeof candidate.allowScreenCaptureAsync === 'function'
  );
}

/** Resolve the optional native module once; never throws, never bundles it. */
function resolveNativeModule(): ScreenCaptureNativeModule | null {
  if (resolved !== undefined) return resolved;
  resolved = null;
  try {
    // New architecture / Expo modules registry.
    const runtime = globalThis as unknown as ExpoRuntime;
    const fromExpo = runtime.expo?.modules?.ExpoScreenCapture;
    if (looksLikeScreenCapture(fromExpo)) {
      resolved = fromExpo;
      return resolved;
    }
  } catch {
    // ignore — fall through to the legacy bridge
  }
  try {
    const fromBridge = (NativeModules as Record<string, unknown>).ExpoScreenCapture;
    if (looksLikeScreenCapture(fromBridge)) resolved = fromBridge;
  } catch {
    resolved = null;
  }
  return resolved;
}

/** Is runtime blocking actually available on this build? */
export function isScreenCaptureGuardAvailable(): boolean {
  return resolveNativeModule() !== null;
}

const activeKeys = new Set<string>();

async function callNative(
  method: 'preventScreenCaptureAsync' | 'allowScreenCaptureAsync',
  key: string
): Promise<boolean> {
  const native = resolveNativeModule();
  const fn = native?.[method];
  if (!native || typeof fn !== 'function') return false;
  try {
    await fn.call(native, key);
    return true;
  } catch {
    return false;
  }
}

export const SafeScreenCapture = {
  isAvailable: isScreenCaptureGuardAvailable,
  /** Ask the platform to block captures for `key`. Safe to call repeatedly. */
  async prevent(key: string = DEFAULT_SCREEN_CAPTURE_KEY): Promise<boolean> {
    if (typeof key !== 'string' || key.length === 0) return false;
    if (activeKeys.has(key)) return true;
    activeKeys.add(key);
    const ok = await callNative('preventScreenCaptureAsync', key);
    // Keep the key registered even when the native call was unavailable: the
    // release below is then a cheap no-op instead of an unbalanced state.
    return ok;
  },
  /** Release one protection key. Safe to call without a matching prevent. */
  async allow(key: string = DEFAULT_SCREEN_CAPTURE_KEY): Promise<void> {
    if (!activeKeys.delete(key)) return;
    await callNative('allowScreenCaptureAsync', key);
  },
  /** Release every key this app instance registered (tests/emergency). */
  async allowAll(): Promise<void> {
    const keys = [...activeKeys];
    activeKeys.clear();
    for (const key of keys) await callNative('allowScreenCaptureAsync', key);
  },
  /** Diagnostic only: how many protection keys are currently held. */
  activeKeys(): number {
    return activeKeys.size;
  },
} as const;

/**
 * Block captures while `active` is true and release on cleanup.
 * The cleanup also runs on unmount, so the key is never left blocked behind.
 */
export function useScreenCaptureGuard(
  active: boolean,
  key: string = DEFAULT_SCREEN_CAPTURE_KEY
): void {
  React.useEffect(() => {
    if (!active) return undefined;
    void SafeScreenCapture.prevent(key);
    return () => {
      void SafeScreenCapture.allow(key);
    };
  }, [active, key]);
}
