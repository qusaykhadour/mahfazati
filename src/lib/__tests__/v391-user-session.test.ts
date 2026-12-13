// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  __resetLockGuardSessionForTests,
  clearUserSession,
  getSessionUserId,
  getUserSessionUnlockedAt,
  isSessionUnlocked,
  isUserSessionUnlocked,
  markSessionLocked,
  markSessionUnlocked,
  markUserSessionUnlocked,
} from '../lock-guard';

/**
 * v3.9.1 — جلسة التحقق البيومتري **على مستوى المستخدم** (في الذاكرة فقط).
 *
 * الفكرة: المستخدم الواحد قد يملك عدة مساحات. إثبات حضوره مرة واحدة يجب أن يكفي
 * للتنقل بين مساحاته بلا طلب بصمة جديدة، ويُصفَّر فوراً عند الخمول/الخلفية/تبديل
 * المستخدم/تعطيل القفل. رمز PIN منفصل تماماً وله حراسه.
 */

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string =>
  readFileSync(join(ROOT, relativePath), 'utf8');

beforeEach(() => {
  __resetLockGuardSessionForTests();
});

describe('جلسة المستخدم — النسبة والعزل', () => {
  it('لا جلسة في البداية', () => {
    expect(isUserSessionUnlocked('u-1')).toBe(false);
    expect(getUserSessionUnlockedAt()).toBe(0);
    expect(getSessionUserId()).toBeNull();
  });

  it('جلسة مستخدم تُفتح له وحده ولا تُفتح لغيره', () => {
    markUserSessionUnlocked('u-1');
    expect(isUserSessionUnlocked('u-1')).toBe(true);
    expect(isUserSessionUnlocked('u-2')).toBe(false);
    // مستخدم غير معروف بعد (null) يُقبل من جلسة قائمة: لا نُحبس المستخدم بلا سبب
    expect(isUserSessionUnlocked(null)).toBe(true);
    expect(getSessionUserId()).toBe('u-1');
    expect(getUserSessionUnlockedAt()).toBeGreaterThan(0);
  });

  it('جلسة بلا هوية (null) صالحة لأي مستخدم — إقلاع بمستخدم واحد أو استرداد فتح', () => {
    markSessionUnlocked();
    expect(isUserSessionUnlocked(null)).toBe(true);
    expect(isUserSessionUnlocked('u-1')).toBe(true);
    expect(isUserSessionUnlocked('u-2')).toBe(true);
  });

  it('markSessionUnlocked(userId) يفتح جلسة المستخدم أيضاً (مسار الفتح الواحد)', () => {
    markSessionUnlocked('u-9');
    expect(isSessionUnlocked()).toBe(true);
    expect(isUserSessionUnlocked('u-9')).toBe(true);
    expect(isUserSessionUnlocked('u-1')).toBe(false);
  });
});

describe('تصفير الجلسة — الحالات الأربع الإلزامية', () => {
  it('clearUserSession يُصفّر جلسة المستخدم والجلسة العامة معاً', () => {
    markUserSessionUnlocked('u-1');
    clearUserSession();
    expect(isUserSessionUnlocked('u-1')).toBe(false);
    expect(isSessionUnlocked()).toBe(false);
    expect(getSessionUserId()).toBeNull();
  });

  it('markSessionLocked وحده لا يمسّ نسبة الجلسة (التصفير قرار صريح)', () => {
    markUserSessionUnlocked('u-1');
    markSessionLocked();
    expect(isUserSessionUnlocked('u-1')).toBe(true);
  });

  it('بعد التصفير يمكن إثبات جلسة مستخدم آخر بلا أثر للسابق', () => {
    markUserSessionUnlocked('u-1');
    clearUserSession();
    markUserSessionUnlocked('u-2');
    expect(isUserSessionUnlocked('u-1')).toBe(false);
    expect(isUserSessionUnlocked('u-2')).toBe(true);
  });
});

describe('ربط البوابة: التصفير موجود فعلاً في كل مسار', () => {
  const gate = readSource('src/components/LockGate.tsx');

  it('البوابة تقرأ جلسة المستخدم لتقرر إعادة القفل عند تبديل المساحة', () => {
    expect(gate).toContain('isUserSessionUnlocked');
    expect(gate).toContain('SPACE_LOCK');
  });

  it('التصفير عند الخروج للخلفية وقفل الخمول وتبديل المستخدم وتعطيل القفل', () => {
    const calls = gate.split('clearUserSession()').length - 1;
    // خمسة مواضع صريحة على الأقل: خلفية/خمول/مستخدم/بوابة/تبديل مساحة
    expect(calls).toBeGreaterThanOrEqual(5);
    expect(gate).toContain('if (state !== \'active\') clearUserSession();');
    expect(gate).toContain('activeUserIdRef.current = userId;');
  });

  it('الفتح يُسجَّل بهوية المستخدم النشِط لا مجرد علم عام', () => {
    expect(gate).toContain('markUserSessionUnlocked(activeUserIdRef.current)');
  });

  it('الجلسة لا تُحفظ على القرص: لا AsyncStorage في lock-guard لهذه الحالة', () => {
    const guard = readSource('src/lib/lock-guard.ts');
    expect(guard).toContain('let userSession');
    // المفتاح الوحيد في الملف يخصّ «الفتح المستمر» ولا يخصّ جلسة المستخدم
    expect(guard).not.toContain('mahfazati.user.session');
  });
});
