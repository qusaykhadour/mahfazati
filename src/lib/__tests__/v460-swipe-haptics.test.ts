// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { Platform } from 'react-native';
import {
  SWIPE_AXIS_START,
  SWIPE_OPEN_RATIO,
  SWIPE_VERTICAL_RELEASE,
  projectedSwipeDistance,
  resolveSwipeRelease,
  shouldDismissSheet,
  swipeActionFor,
  swipeAxis,
  swipeThreshold,
} from '../swipe-policy';
import { motion } from '../../theme/design-tokens';
import {
  HAPTIC_MIN_INTERVAL_MS,
  __resetHapticsForTests,
  __setHapticsClockForTests,
  __setHapticsDriverForTests,
  hapticAuthError,
  hapticAuthSuccess,
  hapticDeleteOrUndo,
  hapticSwipeThreshold,
  hapticTabSwitch,
  hapticTxSaved,
  triggerHaptic,
  type HapticsDriver,
} from '../haptics';

describe('swipe policy — directions, axis lock and thresholds', () => {
  it('uses semantic directions: Arabic left is edit, right is delete; English is the inverse', () => {
    expect(swipeActionFor(true, -30)).toBe('edit');
    expect(swipeActionFor(true, 30)).toBe('delete');
    expect(swipeActionFor(false, 30)).toBe('edit');
    expect(swipeActionFor(false, -30)).toBe('delete');
    expect(swipeActionFor(true, 0)).toBeNull();
  });

  it('locks horizontal only after 12dp and a 1.3 ratio, and yields to vertical scroll after 14dp', () => {
    expect(SWIPE_AXIS_START).toBe(12);
    expect(SWIPE_VERTICAL_RELEASE).toBe(14);
    expect(swipeAxis(10, 0)).toBe('pending');
    expect(swipeAxis(13, 12)).toBe('pending');
    expect(swipeAxis(20, 10)).toBe('horizontal');
    expect(swipeAxis(20, 16)).not.toBe('horizontal');
    expect(swipeAxis(3, 15)).toBe('vertical');
  });

  it('threshold is exactly 35% of the measured row width on phone and tablet rows', () => {
    expect(SWIPE_OPEN_RATIO).toBe(0.35);
    expect(swipeThreshold(350)).toBe(122.5);
    expect(swipeThreshold(800)).toBe(280);
    expect(resolveSwipeRelease(true, -122.4, 0, 350).action).toBeNull();
    expect(resolveSwipeRelease(true, -122.5, 0, 350).action).toBe('edit');
    expect(resolveSwipeRelease(false, 279, 0, 800).action).toBeNull();
    expect(resolveSwipeRelease(false, 280, 0, 800).action).toBe('edit');
    expect(resolveSwipeRelease(true, 280, 0, 800).action).toBe('delete');
  });

  it('adds a matching quick fling within motion.duration.fast and rejects opposite velocity', () => {
    const window = motion.duration.fast / 1000;
    expect(projectedSwipeDistance(-80, -300)).toBeCloseTo(80 + 300 * window);
    expect(projectedSwipeDistance(-80, 3000)).toBe(80);
    // Arabic edit: dx -80 with matching fling passes the 350dp threshold
    expect(resolveSwipeRelease(true, -80, -300, 350).action).toBe('edit');
    // Opposite fling never confirms the action
    expect(resolveSwipeRelease(true, -80, 3000, 350).action).toBeNull();
    // Below-threshold drag cancels without an action
    expect(resolveSwipeRelease(true, -40, 0, 350)).toMatchObject({ action: null, progressed: false });
    // Unmeasured row never commits
    expect(resolveSwipeRelease(true, -300, 0, 0).action).toBeNull();
  });

  it('dismisses a sheet only with enough distance or downward velocity', () => {
    expect(shouldDismissSheet(95, 200)).toBe(false);
    expect(shouldDismissSheet(96, 0)).toBe(true);
    expect(shouldDismissSheet(10, 800)).toBe(true);
  });
});

describe('central haptics map — throttle 150ms, web no-op, failure tolerant', () => {
  const originalOS = Platform.OS;
  let now = 1000;
  let driver: { notification: jest.Mock; impact: jest.Mock; selection: jest.Mock };

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    now = 1000;
    __resetHapticsForTests();
    __setHapticsClockForTests(() => now);
    driver = {
      notification: jest.fn(() => Promise.resolve()),
      impact: jest.fn(() => Promise.resolve()),
      selection: jest.fn(() => Promise.resolve()),
    };
    __setHapticsDriverForTests(driver as unknown as HapticsDriver);
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    __resetHapticsForTests();
  });

  it('maps every §3.2 event to its Expo Haptics call', () => {
    hapticAuthSuccess();
    now += HAPTIC_MIN_INTERVAL_MS;
    hapticAuthError();
    now += HAPTIC_MIN_INTERVAL_MS;
    hapticSwipeThreshold();
    now += HAPTIC_MIN_INTERVAL_MS;
    hapticTxSaved();
    now += HAPTIC_MIN_INTERVAL_MS;
    hapticTabSwitch();
    now += HAPTIC_MIN_INTERVAL_MS;
    hapticDeleteOrUndo();
    expect(driver.notification).toHaveBeenNthCalledWith(1, 'success');
    expect(driver.notification).toHaveBeenNthCalledWith(2, 'error');
    expect(driver.impact).toHaveBeenNthCalledWith(1, 'medium');
    expect(driver.impact).toHaveBeenNthCalledWith(2, 'light');
    expect(driver.selection).toHaveBeenCalledTimes(1);
    expect(driver.impact).toHaveBeenNthCalledWith(3, 'light');
  });

  it('fires at most once per 150ms and never once per animation frame', () => {
    hapticSwipeThreshold();
    for (let frame = 0; frame < 60; frame++) {
      now += 2;
      triggerHaptic('swipeThreshold');
    }
    expect(driver.impact).toHaveBeenCalledTimes(1);
    now += HAPTIC_MIN_INTERVAL_MS;
    hapticSwipeThreshold();
    expect(driver.impact).toHaveBeenCalledTimes(2);
  });

  it('is a complete no-op on web', () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    hapticAuthSuccess();
    hapticAuthError();
    hapticSwipeThreshold();
    hapticDeleteOrUndo();
    hapticTabSwitch();
    expect(driver.notification).not.toHaveBeenCalled();
    expect(driver.impact).not.toHaveBeenCalled();
    expect(driver.selection).not.toHaveBeenCalled();
  });

  it('never blocks or throws when the driver rejects or throws', () => {
    driver.impact.mockReturnValueOnce(Promise.reject(new Error('denied')) as never);
    expect(() => hapticDeleteOrUndo()).not.toThrow();
    now += HAPTIC_MIN_INTERVAL_MS;
    driver.selection.mockImplementationOnce(() => { throw new Error('unsupported'); });
    expect(() => hapticTabSwitch()).not.toThrow();
    expect(driver.impact).toHaveBeenCalledTimes(1);
  });
});
