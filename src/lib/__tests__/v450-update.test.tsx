// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AccessibilityInfo, Linking, Pressable, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset } from '../../__mocks__/async-storage';
import { checkForUpdates, compareVersions, DAY, isNewerVersion, isSafeWebUrl, openUpdatePage,
  parseVersion, readRelease, RELEASES_LATEST_URL, RELEASES_PAGE } from '../update-checker';
import { due, UpdateProvider, useUpdates } from '../update-state';
import { counterDigits, MotionProvider, MotionPress } from '../../components/JadeMotion';
import * as animations from 'react-native-reanimated';
import { jadeSurfaces, contrastRatio, motion } from '../../theme/design-tokens';

const release = { tag_name: 'v4.10.0', prerelease: false, draft: false, html_url: RELEASES_PAGE + '/tag/v4.10.0' };
const response = (patch = {}) => ({
  status: 200, url: RELEASES_LATEST_URL, redirected: false, headers: { get: () => null },
  text: async () => JSON.stringify(release), ...patch,
});
const original = global.fetch;
const get = jest.fn();
const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const prior = env.IS_REACT_ACT_ENVIRONMENT;
let root: ReactTestRenderer | undefined;

beforeEach(() => {
  __reset();
  env.IS_REACT_ACT_ENVIRONMENT = true;
  global.fetch = get.mockReset().mockResolvedValue(response());
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = undefined;
  env.IS_REACT_ACT_ENVIRONMENT = prior;
  global.fetch = original;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('stable versions compare numeric major, minor and patch components', () => {
  expect(isNewerVersion('4.4.0', '4.5.0')).toBe(false);
  expect(isNewerVersion('v4.5.0', '4.5.0')).toBe(false);
  expect(isNewerVersion('v4.10.0', '4.5.0')).toBe(true);
  expect(compareVersions('v4.10.0', '4.9.99')).toBe(1);
  expect(compareVersions('5.0.0', '4.12.10')).toBe(1);
  expect(compareVersions('4.5.1', '4.5.2')).toBe(-1);
  expect(compareVersions('4.5.0', 'v4.5.0')).toBe(0);
  for (const bad of [null, '', '1', '1.0', 'v01.0.0', '4.5.0-rc.1', '4.5.0+meta', '4.5.0x',
    '4.5.0 ', '9007199254740992.0.0']) expect(parseVersion(bad)).toBeNull();
});

test('only the canonical HTTPS release page is accepted, never a network asset', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  for (const bad of ['https://github.com.evil.org/', 'https://github.com@evil.org/', 'https://github.io/',
    RELEASES_PAGE + '/download/v4.5.1/app.apk', release.html_url + '?path=1', release.html_url + '#x',
    release.html_url + '%2f', release.html_url.replace('mahfazati', 'other'), 'http://github.com/']) {
    expect(isSafeWebUrl(bad)).toBe(false);
    expect(await openUpdatePage(bad)).toBe(false);
  }
  expect(open).not.toHaveBeenCalled();
  expect(await openUpdatePage('4.10.0')).toBe(true);
  expect(open).toHaveBeenCalledWith(release.html_url);
});

test('requires published stable metadata, a matching URL and known installed version', () => {
  for (const patch of [{ draft: true }, { prerelease: true }, { draft: undefined }, { tag_name: 'v1' },
    { tag_name: 7 }, { html_url: RELEASES_PAGE }, { html_url: release.html_url + '/file.apk' }]) {
    expect(() => readRelease({ ...release, ...patch }, '4.5.0')).toThrow();
  }
  expect(() => readRelease(release, '')).toThrow();
  expect(readRelease({ ...release, tag_name: 'v4.4.0', html_url: RELEASES_PAGE + '/tag/v4.4.0' },
    '4.5.0')).toEqual({ status: 'current' });
  expect(readRelease(release, '4.10.0')).toEqual({ status: 'current' });
  expect(readRelease(release, '5.0.0')).toEqual({ status: 'current' });
});

test('one anonymous GET with no wallet data or installation metadata', async () => {
  expect(await checkForUpdates('4.5.0')).toEqual({ status: 'available', version: '4.10.0' });
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith(RELEASES_LATEST_URL, {
    method: 'GET', credentials: 'omit', redirect: 'error', signal: expect.anything(),
    referrerPolicy: 'no-referrer', headers: { Accept: 'application/vnd.github+json' },
  });
});

test('rejects redirects, bad responses, oversized metadata and offline failures', async () => {
  for (const patch of [{ status: 403 }, { url: '' }, { url: 'https://evil.org' }, { redirected: true },
    { headers: { get: () => '999999' } }, { text: async () => 'x'.repeat(262145) }, { text: async () => '{' }]) {
    get.mockResolvedValueOnce(response(patch));
    expect(await checkForUpdates('4.5.0')).toEqual({ status: 'offline' });
  }
  get.mockRejectedValueOnce(Error('offline'));
  expect(await checkForUpdates('4.5.0')).toEqual({ status: 'offline' });
});

test('five-second deadline covers body parsing even if the transport ignores cancellation', async () => {
  jest.useFakeTimers();
  get.mockResolvedValueOnce(response({ text: () => new Promise(() => {}) }));
  const result = checkForUpdates('4.5.0');
  await jest.advanceTimersByTimeAsync(4999);
  expect(get.mock.calls[0][1].signal.aborted).toBe(false);
  await jest.advanceTimersByTimeAsync(1);
  expect(await result).toEqual({ status: 'offline' });
  expect(get.mock.calls[0][1].signal.aborted).toBe(true);
  expect(jest.getTimerCount()).toBe(0);
});

let state: ReturnType<typeof useUpdates>;
function Probe() { state = useUpdates(); return null; }
async function mount() {
  await act(async () => {
    root?.unmount();
    root = create(<UpdateProvider installed="4.5.0"><Probe /></UpdateProvider>);
  });
}

test('dismissal and daily check survive relaunch up to the exact 24-hour boundary', async () => {
  jest.useFakeTimers();
  await AsyncStorage.setItem('mahfazati.updateVersion', '4.4.0');
  await AsyncStorage.setItem('mahfazati.updateCheckedAt', String(Date.now()));
  await mount();
  expect(state.version).toBeUndefined();
  expect(state.visible).toBe(false);
  await act(async () => state.check());
  expect(state.visible).toBe(true);
  await act(async () => state.later());
  await mount();
  expect(state.visible).toBe(false);
  expect(state.version).toBe('4.10.0');
  expect(get).toHaveBeenCalledTimes(1);
  await act(async () => { await jest.advanceTimersByTimeAsync(DAY - 1); });
  expect(state.visible).toBe(false);
  await act(async () => { await jest.advanceTimersByTimeAsync(1); });
  expect(state.visible).toBe(true);
  expect(due(50, DAY + 50)).toBe(true);
});

test('opt-out persists and manual checks still work', async () => {
  await mount();
  await act(async () => state.toggle(false));
  await mount();
  expect(state.autoUpdateCheckEnabled).toBe(false);
  expect(get).toHaveBeenCalledTimes(1);
  get.mockRejectedValueOnce(Error('offline'));
  await act(async () => state.check());
  expect(state.phase).toBe('offline');
  expect(get).toHaveBeenCalledTimes(2);
});

test('unreadable preference suppresses background traffic', async () => {
  jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(Error('unavailable'));
  await mount();
  expect(state.autoUpdateCheckEnabled).toBe(false);
  expect(get).not.toHaveBeenCalled();
});

test('background errors are silent and opt-out cancels an in-flight request', async () => {
  get.mockRejectedValueOnce(Error('offline'));
  await mount();
  expect(state.phase).toBe('idle');
  expect(state.visible).toBe(false);
  get.mockImplementationOnce(() => new Promise(() => {}));
  await act(async () => { state.check(); state.check(); });
  expect(state.phase).toBe('checking');
  await act(async () => state.toggle(false));
  expect(get).toHaveBeenCalledTimes(2);
  expect(get.mock.calls[1][1].signal.aborted).toBe(true);
  expect(state.visible).toBe(false);
});

test('balance frame formatting handles signs, grouping, integer and fractional currencies', () => {
  expect(counterDigits(1234567, 0)).toBe('1,234,567');
  expect(counterDigits(-123456, 2)).toBe('-1,234.56');
  expect(counterDigits(1, 2)).toBe('0.01');
  expect(counterDigits(0, 0)).toBe('0');
});

test('reduced motion defaults safely, suppresses spring presses and tracks live system changes', async () => {
  let update!: (on: boolean) => void;
  const remove = jest.fn();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockRejectedValue(Error('motion unavailable'));
  const subscribe = jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((_key, cb) => {
    update = cb as (on: boolean) => void;
    return { remove };
  });
  const spring = jest.spyOn(animations, 'withSpring');
  await act(async () => {
    root = create(<MotionProvider><MotionPress onPress={() => {}}><View /></MotionPress></MotionProvider>);
  });
  expect(subscribe).toHaveBeenCalledWith('reduceMotionChanged', expect.any(Function));
  const press = () => root!.root.findByType(Pressable).props.onPressIn();
  press();
  expect(spring).not.toHaveBeenCalled();
  await act(async () => update(false));
  press();
  expect(spring).toHaveBeenCalledWith(motion.press.scale, expect.any(Object));
  spring.mockClear();
  await act(async () => update(true));
  press();
  expect(spring).not.toHaveBeenCalled();
  await act(async () => root?.unmount());
  root = undefined;
  expect(remove).toHaveBeenCalled();
});

test('tinted button labels meet AA over light and dark gradient stops', () => {
  for (const p of Object.values(jadeSurfaces)) {
    const [r, g, b, alpha] = p.tint.slice(5, -1).split(',').map(Number);
    expect(alpha).toBeGreaterThanOrEqual(0.1);
    expect(alpha).toBeLessThanOrEqual(0.14);
    for (const bg of p.card) {
      const blended = '#' + [r, g, b].map((v, i) =>
        Math.round(v * alpha + parseInt(bg.slice(1 + 2*i, 3 + 2*i), 16) * (1-alpha))
          .toString(16).padStart(2, '0')).join('');
      expect(contrastRatio(p.label, blended)).toBeGreaterThanOrEqual(4.5);
    }
  }
});
