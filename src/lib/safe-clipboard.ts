/**
 * SafeClipboard — the only place the recovery screens touch the clipboard (WS-H1)
 *
 * Why a wrapper and not `Clipboard` calls in the screens:
 *  - `expo-clipboard` is NOT installed and `package.json` must not change in this
 *    phase, so the platform `Clipboard` of `react-native` is behind this layer and
 *    the screens never import it directly;
 *  - every call is guarded: a device/OS that refuses clipboard access returns
 *    `false`/`null` instead of throwing inside a render or an effect;
 *  - the paper key must never outlive its 60-second copy window. `clearIfMatches`
 *    re-reads the clipboard and clears it ONLY when it still holds the very key we
 *    put there — a user who copied something else in the meantime keeps that.
 *
 * Honest limit (Android 13+): the OS can hide clipboard content from a background
 * app, so `readText()` may return `null` while the key is still in the clipboard.
 * We never treat `null` as "clear it" — we only clear on an exact normalized match.
 *
 * No secret is logged, stored or kept in this module after a call returns.
 */

import React from 'react';
import { Clipboard } from 'react-native';

/** How long a copied recovery key stays in the clipboard before auto-clearing. */
export const TEMPORARY_CLIPBOARD_TTL_MS = 60_000;

/**
 * Whole seconds left before `deadlineMs` — the visible countdown of the copy
 * window. Pure so it can be tested without a running timer: `60_000` ms left
 * reads `60`, and anything at or past the deadline reads `0` (never negative,
 * never `NaN`), which is exactly the moment the guarded clear may run.
 */
export function clipboardSecondsLeft(deadlineMs: number, nowMs: number): number {
  const remainingMs = deadlineMs - nowMs;
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return 0;
  return Math.ceil(remainingMs / 1000);
}

/** Optional canonical form used to compare two clipboard values. */
export type ClipboardNormalizer = (value: string) => string;

const trimOnly: ClipboardNormalizer = (value) => value.trim();

function canonical(value: string, normalize?: ClipboardNormalizer): string {
  try {
    return (normalize ?? trimOnly)(value);
  } catch {
    return value.trim();
  }
}

function hasClipboard(): boolean {
  try {
    return (
      Clipboard !== null &&
      typeof Clipboard !== 'undefined' &&
      typeof Clipboard.setString === 'function' &&
      typeof Clipboard.getString === 'function'
    );
  } catch {
    return false;
  }
}

/** Is the platform clipboard reachable at all? */
export function isClipboardAvailable(): boolean {
  return hasClipboard();
}

/**
 * Put `text` in the clipboard. Returns `false` (never throws) when the platform
 * refuses, so the caller can tell the user to write the key down by hand.
 */
export function copyToClipboard(text: string): boolean {
  if (typeof text !== 'string') return false;
  if (!hasClipboard()) return false;
  try {
    // An empty string is a valid request: it is how a key is wiped again.
    Clipboard.setString(text);
    return true;
  } catch {
    return false;
  }
}

/** Current clipboard text, or `null` when it is empty/unreadable. */
export async function readClipboard(): Promise<string | null> {
  if (!hasClipboard()) return null;
  try {
    const value = await Clipboard.getString();
    return typeof value === 'string' ? value : null;
  } catch {
    return null;
  }
}

/**
 * Does the clipboard still hold `expected` (after normalization)?
 * `null`/empty clipboard and unreadable clipboards both answer `false`.
 */
export async function clipboardContains(
  expected: string,
  normalize?: ClipboardNormalizer
): Promise<boolean> {
  if (typeof expected !== 'string' || canonical(expected, normalize).length === 0) return false;
  const current = await readClipboard();
  if (current === null) return false;
  return canonical(current, normalize) === canonical(expected, normalize);
}

/**
 * Clear the clipboard only if it still contains `expected`.
 * Returns `true` only when a clear actually happened.
 */
export async function clearClipboardIfMatches(
  expected: string,
  normalize?: ClipboardNormalizer
): Promise<boolean> {
  const matches = await clipboardContains(expected, normalize);
  if (!matches) return false;
  return copyToClipboard('');
}

/** Same functions under the name the recovery screens use. */
export const SafeClipboard = {
  isAvailable: isClipboardAvailable,
  copyText: copyToClipboard,
  readText: readClipboard,
  contains: clipboardContains,
  clearIfMatches: clearClipboardIfMatches,
} as const;

export interface TemporaryClipboardOptions {
  /** Milliseconds before the value is cleared again (default 60s). */
  ttlMs?: number;
  /**
   * Canonical form used when re-reading the clipboard, so the key is cleared even
   * if the user pasted it back with different separators/case.
   */
  normalize?: ClipboardNormalizer;
}

export interface TemporaryClipboardState {
  /** `true` while the value sits in the clipboard and the countdown is running. */
  copied: boolean;
  /** Whole seconds left before the auto-clear (0 when not copied). */
  secondsLeft: number;
  /** Total window in seconds — handy for a progress bar. */
  totalSeconds: number;
  /** `true` when the platform refused the copy (show a manual-copy hint). */
  unavailable: boolean;
  /** Copy `value` again and restart the countdown. */
  copy: () => void;
  /** Clear now (only if the clipboard still holds our value). */
  clearNow: () => void;
}

/**
 * Copy-on-demand with a visible countdown and a guaranteed cleanup:
 *  - at the end of the window the clipboard is cleared only if it still holds the
 *    very value we copied;
 *  - leaving the screen (unmount) performs the same guarded clear, so a key does
 *    not survive in the clipboard after the user walks away.
 */
export function useTemporaryClipboard(
  value: string | null,
  options: TemporaryClipboardOptions = {}
): TemporaryClipboardState {
  const ttlMs = options.ttlMs ?? TEMPORARY_CLIPBOARD_TTL_MS;
  const totalSeconds = Math.max(1, Math.ceil(ttlMs / 1000));
  const normalize = options.normalize;

  const [secondsLeft, setSecondsLeft] = React.useState(0);
  const [unavailable, setUnavailable] = React.useState(false);
  const [copiedValue, setCopiedValue] = React.useState<string | null>(null);

  const valueRef = React.useRef<string | null>(value);
  const normalizeRef = React.useRef<ClipboardNormalizer | undefined>(normalize);
  const armedValueRef = React.useRef<string | null>(null);
  const timerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  valueRef.current = value;
  normalizeRef.current = normalize;

  const stopTimer = React.useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearArmed = React.useCallback(() => {
    const armed = armedValueRef.current;
    armedValueRef.current = null;
    if (armed) void SafeClipboard.clearIfMatches(armed, normalizeRef.current);
  }, []);

  const clearNow = React.useCallback(() => {
    stopTimer();
    clearArmed();
    setSecondsLeft(0);
    setCopiedValue(null);
  }, [clearArmed, stopTimer]);

  const copy = React.useCallback(() => {
    const target = valueRef.current;
    if (!target) return;
    const ok = SafeClipboard.copyText(target);
    setUnavailable(!ok);
    if (!ok) return;

    // A previous key must not stay armed when a new one is copied.
    if (armedValueRef.current && armedValueRef.current !== target) clearArmed();
    armedValueRef.current = target;
    setCopiedValue(target);
    setSecondsLeft(totalSeconds);

    stopTimer();
    const deadline = Date.now() + ttlMs;
    timerRef.current = setInterval(() => {
      const seconds = clipboardSecondsLeft(deadline, Date.now());
      if (seconds <= 0) {
        stopTimer();
        clearArmed();
        setSecondsLeft(0);
        setCopiedValue(null);
        return;
      }
      setSecondsLeft(seconds);
    }, 250);
  }, [clearArmed, stopTimer, ttlMs, totalSeconds]);

  // A different key (or losing the key) invalidates the current window.
  React.useEffect(() => {
    if (armedValueRef.current !== null && armedValueRef.current !== value) {
      stopTimer();
      clearArmed();
      setSecondsLeft(0);
      setCopiedValue(null);
    }
  }, [value, clearArmed, stopTimer]);

  // Leaving the screen must not leave the paper key in the clipboard.
  React.useEffect(() => {
    return () => {
      stopTimer();
      const armed = armedValueRef.current;
      armedValueRef.current = null;
      if (armed) void SafeClipboard.clearIfMatches(armed, normalizeRef.current);
    };
  }, [stopTimer]);

  return {
    copied: copiedValue !== null && secondsLeft > 0,
    secondsLeft,
    totalSeconds,
    unavailable,
    copy,
    clearNow,
  };
}
