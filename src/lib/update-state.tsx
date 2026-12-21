// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { withinDeadline } from './startup-deadline';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { checkForUpdates, isNewerVersion, DAY, openUpdatePage } from './update-checker';

// Device preference, separate from portable ledgers. An unreadable preference never opts a user in.
const AUTO = 'mahfazati.autoUpdateCheckEnabled';
const LATER = 'mahfazati.updateDismissedAt';
const LAST = 'mahfazati.updateCheckedAt';
const CACHE = 'mahfazati.updateVersion';
export function due(stamp: number, now = Date.now()) {
  return !Number.isSafeInteger(stamp) || stamp <= 0 || now - stamp >= DAY;
}

type Phase = 'idle' | 'checking' | 'current' | 'offline' | 'openFailed' | 'saveFailed';
interface State {
  autoUpdateCheckEnabled: boolean;
  loaded: boolean;
  version?: string;
  visible: boolean;
  phase: Phase;
  check: () => void;
  toggle: (on: boolean) => void;
  later: () => void;
  open: () => void;
}

const Updates = createContext<State>({
  autoUpdateCheckEnabled: true, loaded: false, visible: false, phase: 'idle',
  check: () => {}, toggle: () => {}, open: () => {}, later: () => {},
});
export const useUpdates = () => useContext(Updates);

export function UpdateProvider({ installed, children }: { installed: string; children: React.ReactNode }) {
  const [auto, setAuto] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [candidate, setVersion] = useState<string>();
  // A hot reload or a newer bundle must invalidate an already mounted banner immediately.
  const version = candidate && isNewerVersion(candidate, installed) ? candidate : undefined;
  const [dismissed, setDismissed] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const running = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const last = useRef(0);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    let alive = true;
    void withinDeadline(() => Promise.all([AUTO, LATER, LAST, CACHE].map(key => AsyncStorage.getItem(key))), 2000).then(
      ([enabled, hiddenAt, checkedAt, cached]) => {
        if (!alive) return;
        setAuto(enabled === null || enabled === 'true');
        setDismissed(Number(hiddenAt));
        last.current = Number(checkedAt);
        if (cached && !cached.startsWith('v') && isNewerVersion(cached, installed)) setVersion(cached);
        setLoaded(true);
      },
      () => {
        if (alive) { setAuto(false); setPhase('saveFailed'); setLoaded(true); }
      },
    );
    return () => { alive = false; running.current?.abort(); };
  }, [installed]);

  const check = React.useCallback(async (manual: boolean) => {
    if (running.current || !loaded || (!manual && (!auto || !due(last.current)))) return;
    let controller: AbortController;
    try { controller = new AbortController(); }
    catch { if (manual) setPhase('offline'); return; }
    running.current = controller;
    setPhase('checking');
    try {
      last.current = Date.now();
      await withinDeadline(() => AsyncStorage.setItem(LAST, String(last.current)), 2000);
      if (controller.signal.aborted) return;
      const result = await checkForUpdates(installed, controller.signal);
      if (controller.signal.aborted) return;
      if (result.status === 'offline') {
        setPhase(manual ? 'offline' : 'idle');
        return;
      }
      const next = result.status === 'available' ? result.version : undefined;
      setVersion(next);
      setPhase(next ? 'idle' : 'current');
      await withinDeadline(() => AsyncStorage.setItem(CACHE, next ?? ''), 2000);
    } catch {
      if (!controller.signal.aborted) setPhase(manual ? 'saveFailed' : 'idle');
    } finally {
      if (running.current === controller) running.current = null;
    }
  }, [auto, installed, loaded]);

  useEffect(() => {
    if (!loaded) return;
    const refresh = () => { setNow(Date.now()); void check(false); };
    refresh();
    try {
      const sub = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
      return () => sub?.remove();
    } catch { /* Manual checks still work without foreground events. */ }
  }, [check, loaded]);

  useEffect(() => {
    if (!version || due(dismissed, now)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(DAY, dismissed + DAY - now));
    return () => clearTimeout(timer);
  }, [version, dismissed, now]);

  async function toggle(on: boolean) {
    if (busy.current || !loaded) return;
    busy.current = true;
    if (!on) {
      running.current?.abort();
      running.current = null;
      setAuto(false);
    }
    setPhase('idle');
    try {
      await AsyncStorage.setItem(AUTO, String(on));
      setAuto(on);
    } catch {
      setPhase('saveFailed');
    } finally { busy.current = false; }
  }

  function later() {
    const stamp = Date.now();
    setDismissed(stamp);
    setNow(stamp);
    void AsyncStorage.setItem(LATER, String(stamp)).catch(() => setPhase('saveFailed'));
  }

  async function open() {
    if (version && !await openUpdatePage(version)) setPhase('openFailed');
  }

  return <Updates.Provider value={{
    autoUpdateCheckEnabled: auto, loaded, version, phase, check: () => void check(true),
    visible: !!version && due(dismissed, now), later, open, toggle,
  }}>{children}</Updates.Provider>;
}
