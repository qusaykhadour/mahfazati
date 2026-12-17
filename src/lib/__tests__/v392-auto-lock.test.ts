// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * v3.9.2 — القفل التلقائي الصارم: مهلة قابلة للضبط، «فوري عند الخلفية» افتراضياً،
 * وعدم استئناف جلسة فُتحت برمز `PIN` عند الإقلاع البارد.
 *
 * المنطق كله مستخرج من الشاشة إلى دوال نقية في `src/lib/lock-guard.ts`، فهو يُختبر
 * هنا مباشرة، وفحوص نصية تُثبت أن `LockGate` وشاشة الإعدادات تستعملانه ولا تحسب شيئاً
 * بنفسها.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset as resetStorage } from '../../__mocks__/async-storage';
import {
  AUTO_LOCK_LABEL_KEYS,
  AUTO_LOCK_MODES,
  AUTO_LOCK_MS_BY_MODE,
  DEFAULT_AUTO_LOCK_MODE,
  autoLockMsForMode,
  decideAppStateEvent,
  isImmediateAutoLock,
  normalizeAutoLockMode,
  normalizeUnlockMethod,
  persistUnlock,
  registerBoot,
  resolveAutoLockMs,
  shouldRelockAfterReturn,
  shouldRestoreUnlockOnColdStart,
} from '../lock-guard';

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string => readFileSync(join(ROOT, relativePath), 'utf8');

const T0 = 1_700_000_000_000;

beforeEach(async () => {
  resetStorage();
  await AsyncStorage.removeItem('mahfazi.tests.reset');
});

describe('خيارات القفل التلقائي', () => {
  it('الفوري هو الافتراضي الآمن، والقيم الأربع متطابقة في المنطق والواجهة', () => {
    expect(DEFAULT_AUTO_LOCK_MODE).toBe('immediate');
    expect(AUTO_LOCK_MODES).toEqual(['immediate', '30s', '60s', '5m']);
    for (const mode of AUTO_LOCK_MODES) {
      expect(typeof AUTO_LOCK_LABEL_KEYS[mode]).toBe('string');
      expect(AUTO_LOCK_MS_BY_MODE[mode]).toBeGreaterThanOrEqual(0);
    }
    expect(AUTO_LOCK_MS_BY_MODE.immediate).toBe(0);
    expect(AUTO_LOCK_MS_BY_MODE['30s']).toBe(30_000);
    expect(AUTO_LOCK_MS_BY_MODE['60s']).toBe(60_000);
    expect(AUTO_LOCK_MS_BY_MODE['5m']).toBe(300_000);
  });

  it('الغياب أو القيمة الفاسدة ⇒ فوري (لا مهلة طويلة أبداً)', () => {
    expect(normalizeAutoLockMode(undefined)).toBe('immediate');
    expect(normalizeAutoLockMode('7m')).toBe('immediate');
    expect(normalizeAutoLockMode(42)).toBe('immediate');
    expect(normalizeAutoLockMode(null)).toBe('immediate');
    expect(resolveAutoLockMs({})).toBe(0);
    expect(resolveAutoLockMs(undefined)).toBe(0);
    expect(isImmediateAutoLock({ autoLockMode: 'immediate' })).toBe(true);
    expect(isImmediateAutoLock({ autoLockMode: '5m' })).toBe(false);
  });

  it('كل خيار يُترجم إلى مهلته بالمللي ثانية', () => {
    expect(autoLockMsForMode('immediate')).toBe(0);
    expect(autoLockMsForMode('30s')).toBe(30_000);
    expect(autoLockMsForMode('60s')).toBe(60_000);
    expect(autoLockMsForMode('5m')).toBe(300_000);
    expect(autoLockMsForMode('anything')).toBe(0);
  });
});

describe('قرار العودة بعد خلفية', () => {
  it('الوضع الفوري يقفل عند أي عودة بعد خروج حقيقي', () => {
    expect(shouldRelockAfterReturn(T0, T0 + 1, 0, true)).toBe(true);
    expect(shouldRelockAfterReturn(T0, T0 + 1000, 0, true)).toBe(true);
    // لا خروج مسجَّلاً ⇒ لا قفل: العودة بلا غياب ليست غياباً
    expect(shouldRelockAfterReturn(null, T0 + 1000, 0, true)).toBe(false);
  });

  it('المهلة المحددة تُقفل بعد تجاوزها فقط', () => {
    expect(shouldRelockAfterReturn(T0, T0 + 29_000, 30_000)).toBe(false);
    expect(shouldRelockAfterReturn(T0, T0 + 30_001, 30_000)).toBe(true);
  });

  it('decideAppStateEvent يمرّر الوضع الفوري إلى القرار', () => {
    const base = {
      state: 'active',
      now: T0 + 500,
      enabled: true,
      autoLockMs: 0,
      authenticating: false,
      authEndedAt: 0,
      backgroundedAt: T0,
    };
    expect(decideAppStateEvent({ ...base, immediateRelock: true }).relock).toBe(true);
    // بلا وضع فوري، صفر مهلة = لا قفل بالخمول (السلوك القديم محفوظ)
    expect(decideAppStateEvent({ ...base, immediateRelock: false }).relock).toBe(false);
  });

  it('الخروج أثناء المصادقة أو في فترة السماح لا يُقفل شيئاً', () => {
    const decision = decideAppStateEvent({
      state: 'active',
      now: T0 + 2000,
      enabled: true,
      autoLockMs: 0,
      authenticating: false,
      authEndedAt: T0 + 1000,
      backgroundedAt: T0,
      immediateRelock: true,
    });
    expect(decision.ignored).toBe(true);
    expect(decision.relock).toBe(false);
  });
});

describe('وسيلة الفتح وعدم استئناف جلسة الرمز', () => {
  it('normalizeUnlockMethod لا يخترع وسيلة', () => {
    expect(normalizeUnlockMethod('pin')).toBe('pin');
    expect(normalizeUnlockMethod('biometric')).toBe('biometric');
    expect(normalizeUnlockMethod('magic')).toBe('unknown');
    expect(normalizeUnlockMethod(undefined)).toBe('unknown');
  });

  it('فتحٌ برمز PIN لا يُستأنف عند الإقلاع البارد', async () => {
    await persistUnlock(T0, 'pin');
    const boot = await registerBoot(T0 + 2000);
    expect(boot.unlockedRecently).toBe(true);
    expect(boot.unlockMethod).toBe('pin');
    expect(shouldRestoreUnlockOnColdStart(boot)).toBe(false);
  });

  it('فتحٌ بالبصمة يستأنف داخل النافذة (علاج حلقة MIUI محفوظ)', async () => {
    await persistUnlock(T0, 'biometric');
    const boot = await registerBoot(T0 + 2000);
    expect(boot.unlockMethod).toBe('biometric');
    expect(shouldRestoreUnlockOnColdStart(boot)).toBe(true);
    // خارج النافذة (١٦ ثانية) لا استئناف إطلاقاً
    const later = await registerBoot(T0 + 16_000);
    expect(shouldRestoreUnlockOnColdStart(later)).toBe(false);
  });

  it('النسخة القديمة بلا وسيلة محفوظة تُعامل كالبصمة (توافق خلفي)', async () => {
    await AsyncStorage.setItem(
      'mahfazati.lock.state.v1',
      JSON.stringify({ unlockedAt: T0, boots: [] })
    );
    const boot = await registerBoot(T0 + 1000);
    expect(boot.unlockMethod).toBe('unknown');
    expect(shouldRestoreUnlockOnColdStart(boot)).toBe(true);
  });
});

describe('ربط الشاشات بالمنطق النقي', () => {
  const lockGate = readSource('src/components/LockGate.tsx');
  const settings = readSource('src/app/settings.tsx');

  it('LockGate يقرأ المهلة من الإعدادات ويستعمل قرار الاستئناف', () => {
    expect(lockGate).toContain('resolveAutoLockMs(db.settings)');
    expect(lockGate).toContain('immediateRelock: immediateLock');
    expect(lockGate).toContain('shouldRestoreUnlockOnColdStart');
    expect(lockGate).toContain("handleUnlocked('pin')");
    expect(lockGate).toContain("persistUnlock(Date.now(), method, activeUserIdRef.current)");
  });

  it('شاشة الإعدادات تعرض الخيارات الأربعة من المصدر الواحد', () => {
    expect(settings).toContain('AUTO_LOCK_MODES');
    expect(settings).toContain('AUTO_LOCK_LABEL_KEYS');
    expect(settings).toContain('normalizeAutoLockMode');
    expect(settings).toContain('security.autoLock.title');
  });

  it('البصمة تبقى طبقة اختيارية: لا شرط enrolled في مسار القفل', () => {
    expect(lockGate).not.toMatch(/biometric\.enrolled\s*\|/);
    // القرار كله من العقد النقي الوحيد، ولا شرط يدوي على بصمة مسجّلة
    expect(lockGate).toContain('computeLockAvailability');
    expect(lockGate).toContain('lockAvailability.biometricOffered');
  });
});
