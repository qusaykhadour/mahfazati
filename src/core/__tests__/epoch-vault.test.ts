/**
 * اختبار Epoc ومخزن الجلسة — WS-0
 *
 * يتحقق من:
 * - إبطال `sessionKeyVault` عند تغير `UnlockEpoch`
 * - حارس `staleGuard` يرمي عند تغير الإيبوك
 * - مسح المخزن عند القفل/الخلفية
 */

import { current, bump, subscribe, staleGuard, __resetForTests } from '../epoch';
import { sessionKeyVault, __resetVaultForTests } from '../seams/sessionKeyVault';
import { KeyMaterial, SessionKeyPurpose } from '../contracts';

describe('UnlockEpoch & SessionKeyVault', () => {
  beforeEach(() => {
    __resetForTests();
    __resetVaultForTests();
  });

  // ==================== UnlockEpoch ====================

  describe('UnlockEpoch', () => {
    test('starts at 0', () => {
      expect(current()).toBe(0);
    });

    test('bump increments epoch', () => {
      expect(bump('test')).toBe(1);
      expect(current()).toBe(1);
      expect(bump('test2')).toBe(2);
      expect(current()).toBe(2);
    });

    test('subscribe notifies on bump', () => {
      const notifications: number[] = [];
      const unsubscribe = subscribe((epoch) => notifications.push(epoch));

      bump('reason1');
      bump('reason2');

      // الإشعارات ترسل عبر queueMicrotask
      return new Promise<void>((resolve) => {
        queueMicrotask(() => {
          expect(notifications).toEqual([1, 2]);
          unsubscribe();
          resolve();
        });
      });
    });

    test('unsubscribe works', () => {
      const notifications: number[] = [];
      const unsubscribe = subscribe((epoch) => notifications.push(epoch));

      bump('test');
      unsubscribe();
      bump('test2');

      return new Promise<void>((resolve) => {
        queueMicrotask(() => {
          expect(notifications).toEqual([1]);
          resolve();
        });
      });
    });

    test('__resetForTests resets epoch', () => {
      bump('test');
      expect(current()).toBe(1);
      __resetForTests();
      expect(current()).toBe(0);
    });
  });

  // ==================== staleGuard ====================

  describe('staleGuard', () => {
    test('allows execution when epoch unchanged', () => {
      const epoch = current();
      const guard = staleGuard(epoch);
      expect(() => guard()).not.toThrow();
    });

    test('throws when epoch changed', () => {
      const epoch = current();
      const guard = staleGuard(epoch);
      bump('test');
      expect(() => guard()).toThrow(/epoch-stale/);
    });

    test('error message contains expected and actual epoch', () => {
      const epoch = current();
      const guard = staleGuard(epoch);
      bump('test');
      try {
        guard();
        fail('should have thrown');
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        expect(msg).toContain(`expected-${epoch}`);
        expect(msg).toContain(`got-${current()}`);
      }
    });
  });

  // ==================== SessionKeyVault ====================

  describe('SessionKeyVault', () => {
    const makeMaterial = (epoch: number): KeyMaterial => ({
      keyId: 'test-key',
      enc: new Uint8Array(32).fill(1),
      mac: new Uint8Array(32).fill(2),
      epoch,
    });

    test('set and get returns material', () => {
      const material = makeMaterial(current());
      sessionKeyVault.set('space1', 'encrypt', material);
      const retrieved = sessionKeyVault.get('space1', 'encrypt');
      expect(retrieved).toEqual(material);
    });

    test('get returns null for missing key', () => {
      const retrieved = sessionKeyVault.get('nonexistent', 'encrypt');
      expect(retrieved).toBeNull();
    });

    test('clear removes specific purpose', () => {
      const material = makeMaterial(current());
      sessionKeyVault.set('space1', 'encrypt', material);
      sessionKeyVault.set('space1', 'decrypt', material);
      sessionKeyVault.clear('space1', 'encrypt');
      expect(sessionKeyVault.get('space1', 'encrypt')).toBeNull();
      expect(sessionKeyVault.get('space1', 'decrypt')).toEqual(material);
    });

    test('clear without purpose removes all for space', () => {
      const material = makeMaterial(current());
      sessionKeyVault.set('space1', 'encrypt', material);
      sessionKeyVault.set('space1', 'decrypt', material);
      sessionKeyVault.clear('space1');
      expect(sessionKeyVault.get('space1', 'encrypt')).toBeNull();
      expect(sessionKeyVault.get('space1', 'decrypt')).toBeNull();
    });

    test('clearAll removes everything', () => {
      const material = makeMaterial(current());
      sessionKeyVault.set('space1', 'encrypt', material);
      sessionKeyVault.set('space2', 'encrypt', material);
      sessionKeyVault.clearAll('lock');
      expect(sessionKeyVault.get('space1', 'encrypt')).toBeNull();
      expect(sessionKeyVault.get('space2', 'encrypt')).toBeNull();
    });

    test('vault entries invalidated when epoch changes', () => {
      const epoch = current();
      const material = makeMaterial(epoch);
      sessionKeyVault.set('space1', 'encrypt', material);

      // التحقق من أن المادة موجودة
      expect(sessionKeyVault.get('space1', 'encrypt')).toEqual(material);

      // رفع الإيبوك
      bump('background');

      // المادة يجب أن تكون قد أُبطلت
      expect(sessionKeyVault.get('space1', 'encrypt')).toBeNull();
    });

    test('material with future epoch not accessible (defense in depth)', () => {
      const futureEpoch = current() + 10;
      const material = makeMaterial(futureEpoch);
      sessionKeyVault.set('space1', 'encrypt', material);

      // لا يمكن الوصول لأن الإيبوك الحالي أقل
      expect(sessionKeyVault.get('space1', 'encrypt')).toBeNull();
    });

    test('different spaces isolated', () => {
      const material1 = makeMaterial(current());
      const material2 = makeMaterial(current());
      sessionKeyVault.set('space1', 'encrypt', material1);
      sessionKeyVault.set('space2', 'encrypt', material2);

      expect(sessionKeyVault.get('space1', 'encrypt')).toEqual(material1);
      expect(sessionKeyVault.get('space2', 'encrypt')).toEqual(material2);
    });

    test('different purposes isolated', () => {
      const encMaterial = makeMaterial(current());
      const decMaterial = makeMaterial(current());
      sessionKeyVault.set('space1', 'encrypt', encMaterial);
      sessionKeyVault.set('space1', 'decrypt', decMaterial);

      expect(sessionKeyVault.get('space1', 'encrypt')).toEqual(encMaterial);
      expect(sessionKeyVault.get('space1', 'decrypt')).toEqual(decMaterial);
    });
  });

  // ==================== Integration: Lifecycle ====================

  describe('Integration with Security Lifecycle', () => {
    test('background transition clears vault and bumps epoch', () => {
      // إعداد مادة تشفير
      const material = makeMaterial(current());
      sessionKeyVault.set('space1', 'encrypt', material);
      sessionKeyVault.set('space1', 'decrypt', material);
      const epochBefore = current();

      // محاكاة انتقال للخلفية (ما يفعله lifecycle.ts)
      sessionKeyVault.clearAll('background');
      bump('background');

      // التحقق
      expect(sessionKeyVault.get('space1', 'encrypt')).toBeNull();
      expect(sessionKeyVault.get('space1', 'decrypt')).toBeNull();
      expect(current()).toBe(epochBefore + 1);
    });

    test('lock transition clears vault and bumps epoch', () => {
      const material = makeMaterial(current());
      sessionKeyVault.set('space1', 'encrypt', material);
      const epochBefore = current();

      sessionKeyVault.clearAll('lock');
      bump('lock');

      expect(sessionKeyVault.get('space1', 'encrypt')).toBeNull();
      expect(current()).toBe(epochBefore + 1);
    });

    test('pin-change transition clears vault and bumps epoch', () => {
      const material = makeMaterial(current());
      sessionKeyVault.set('space1', 'encrypt', material);
      const epochBefore = current();

      sessionKeyVault.clearAll('pin-change');
      bump('pin-change');

      expect(sessionKeyVault.get('space1', 'encrypt')).toBeNull();
      expect(current()).toBe(epochBefore + 1);
    });
  });

  // Helper
  function makeMaterial(epoch: number): KeyMaterial {
    return {
      keyId: 'test-key',
      enc: new Uint8Array(32).fill(1),
      mac: new Uint8Array(32).fill(2),
      epoch,
    };
  }
});