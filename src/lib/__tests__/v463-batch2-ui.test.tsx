// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import fs from 'node:fs';
import path from 'node:path';
import { swipeActionFor } from '../swipe-policy';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (relative: string): string => fs.readFileSync(path.join(ROOT, relative), 'utf8');

describe('Batch 2 — UI, swipe layers, touch targets & navigation contracts', () => {
  it('separates edit and delete swipe layers strictly by swipe direction (RTL & LTR)', () => {
    const src = read('src/components/SwipeableTransactionRow.tsx');
    expect(src).toContain('swipeActionFor(rtl, translateX.value) === \'edit\' ? 1 : 0');
    expect(src).toContain('swipeActionFor(rtl, translateX.value) === \'delete\' ? 1 : 0');
    expect(src).toContain('isEdit ? editSurfaceStyle : deleteSurfaceStyle');
    expect(src).toContain('isEdit ? editHighlightStyle : deleteHighlightStyle');

    // Confirm policy directions
    expect(swipeActionFor(true, -50)).toBe('edit');
    expect(swipeActionFor(true, 50)).toBe('delete');
    expect(swipeActionFor(false, 50)).toBe('edit');
    expect(swipeActionFor(false, -50)).toBe('delete');
    expect(swipeActionFor(true, 0)).toBeNull();
    expect(swipeActionFor(false, 0)).toBeNull();
  });

  it('keeps AccountReorderList drag handle touch target >= 48dp x 48dp', () => {
    const src = read('src/components/AccountReorderList.tsx');
    expect(src).toContain('minWidth: 56, minHeight: 48');
    expect(src).not.toContain('minHeight: 24');
  });

  it('wires UndoSnackbar to MotionProvider, GPU scaleX transform, and phone/tablet clearance', () => {
    const src = read('src/components/UndoSnackbar.tsx');
    expect(src).toContain('useReducedMotionSetting()');
    expect(src).not.toContain('AccessibilityInfo.isReduceMotionEnabled');
    expect(src).toContain('phoneTabOverlay(insets.bottom) + EDGE');
    expect(src).toContain('isRail');
    expect(src).toContain('transform: [{ scaleX: progress }]');
    expect(src).toContain("transformOrigin: layout.isRTL ? 'right center' : 'left center'");
    expect(src).toContain('useNativeDriver: USE_NATIVE_DRIVER');
  });

  it('fixes TabBar crossfade, guards duplicate Settings push, and hides capsule on Settings', () => {
    const tabBar = read('src/components/TabBar.tsx');
    const nav = read('src/components/ResponsiveNavigation.tsx');
    const capsule = read('src/components/NavCapsule.tsx');

    expect(tabBar).toContain('color={activeInk}');
    expect(tabBar).not.toContain('color={ink}');
    expect(nav).toContain("if (pathname === '/settings') return; router.push('/settings');");
    for (const surface of [tabBar, nav]) {
      expect(surface).toContain('useNavCapsuleTransition({');
      expect(surface).toContain('ready && <Animated.View testID="nav-capsule"');
    }
    expect(capsule).toContain("pathname === '/savings' ? '/accounts' : pathname");
    expect(capsule).toContain('enabled && activeIndex >= 0');
    expect(capsule).toContain('containerWidth / visibleTabs.length');
  });
});
