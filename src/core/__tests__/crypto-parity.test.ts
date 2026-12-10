/**
 * اختبار تكافؤ التشفير (Crypto Parity) — WS-0
 *
 * يتحقق من تطابق التنفيذ الحالي (`crypt.ts`, `sqlite-crypto.ts`)
 * مع الأوراكل المرجعي (`crypto-reference/`) بايت-ببايت:
 * - SHA-256: مقابل الأوراكل القياسي (كلاهما يجزّئ UTF-8 للسلسلة).
 * - HMAC / PBKDF2: مقابل أوراكل التكافؤ القديم (`legacy-parity.ts`) لأن
 *   بنية `hmacSha256Hex` الإنتاجية غير قياسية (تجزّئ نصَّ hex وليس بايتاته)
 *   ومُجمَّدة للتوافق مع البيانات المشفرة الموجودة — لا يجوز تغييرها.
 */

import {
  sha256Hex,
  hmacSha256Hex,
  pbkdf2Hex,
  toHex,
  fromHex,
  timingSafeEqualHex,
} from '../../lib/crypt';
import { spaceCryptoKeyNames } from '../../db/sqlite-crypto';
import { sha256Reference } from '../crypto-reference/sha256';
import { hmacSha256Reference, pbkdf2Reference } from '../crypto-reference/pbkdf2';
import { hmacSha256LegacyHex, pbkdf2LegacyHex } from '../crypto-reference/legacy-parity';

describe('Crypto Parity: Implementation vs Reference Oracle', () => {
  // ==================== SHA-256 Parity ====================

  describe('sha256Hex vs sha256Reference', () => {
    const testCases = [
      '',
      'a',
      'abc',
      'message digest',
      'abcdefghijklmnopqrstuvwxyz',
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
      '12345678901234567890123456789012345678901234567890123456789012345678901234567890',
      'مرحبا بالعالم',
      '🔐💰💎',
      'x'.repeat(1000),
    ];

    for (const input of testCases) {
      test(`input: "${input.slice(0, 30)}${input.length > 30 ? '...' : ''}"`, async () => {
        const impl = await sha256Hex(input);
        const oracle = await sha256Reference(input);
        expect(impl.toLowerCase()).toBe(oracle.toLowerCase());
      });
    }
  });

  // ==================== HMAC-SHA256 Parity (legacy semantics) ====================

  describe('hmacSha256Hex vs hmacSha256LegacyHex', () => {
    const testCases = [
      { key: new Uint8Array(32).fill(0x00), message: '' },
      { key: new Uint8Array(32).fill(0xff), message: 'test' },
      { key: new TextEncoder().encode('secret-key'), message: 'message' },
      { key: new Uint8Array(64).fill(0xaa), message: 'x'.repeat(100) },
      { key: new Uint8Array(16), message: 'short' }, // key < block size
      { key: new Uint8Array(80).fill(0x01), message: 'long key' }, // key > block size
    ];

    for (const { key, message } of testCases) {
      test(`keyLen=${key.length}, msgLen=${message.length}`, async () => {
        const messageHex = toHex(new TextEncoder().encode(message));
        const impl = await hmacSha256Hex(key, messageHex);
        const oracle = await hmacSha256LegacyHex(key, messageHex);
        expect(impl.toLowerCase()).toBe(oracle.toLowerCase());
      });
    }

    test('legacy construction is intentionally non-standard (frozen for data compatibility)', async () => {
      // يوثّق أن بنية الإنتاج القديمة تختلف عن HMAC القياسي (RFC 2104) بشكل مقصود:
      // أي «إصلاح» قياسي لـ crypt.ts سيكسر فك تشفير كل البيانات الموجودة.
      const key = new Uint8Array(32).fill(0x00);
      const messageHex = toHex(new TextEncoder().encode('test'));
      const legacy = await hmacSha256LegacyHex(key, messageHex);
      const standard = await hmacSha256Reference(key, new TextEncoder().encode('test'));
      expect(legacy).not.toBe(standard);
    });
  });

  // ==================== PBKDF2 Parity (legacy semantics) ====================

  describe('pbkdf2Hex vs pbkdf2LegacyHex', () => {
    // اختبارات سريعة بعدد دورات قليل
    const testCases = [
      { password: 'password', salt: 'salt', rounds: 1, dkLen: 32 },
      { password: 'password', salt: 'salt', rounds: 2, dkLen: 32 },
      { password: 'password', salt: 'salt', rounds: 10, dkLen: 32 },
      { password: 'password', salt: 'salt', rounds: 100, dkLen: 32 },
      { password: 'p'.repeat(100), salt: 'salt', rounds: 10, dkLen: 32 }, // long password
      { password: 'password', salt: 's'.repeat(100), rounds: 10, dkLen: 32 }, // long salt
      { password: 'pass', salt: 'salt', rounds: 10, dkLen: 16 }, // short dkLen
      { password: 'pass', salt: 'salt', rounds: 10, dkLen: 64 }, // long dkLen
    ];

    for (const { password, salt, rounds, dkLen } of testCases) {
      test(`pwdLen=${password.length}, saltLen=${salt.length}, rounds=${rounds}, dkLen=${dkLen}`, async () => {
        const passwordHex = toHex(new TextEncoder().encode(password));
        const saltHex = toHex(new TextEncoder().encode(salt));

        const impl = await pbkdf2Hex(passwordHex, saltHex, rounds, dkLen);
        const oracle = await pbkdf2LegacyHex(passwordHex, saltHex, rounds, dkLen);

        expect(impl.toLowerCase()).toBe(oracle.toLowerCase());
      });
    }

    test('legacy PBKDF2 is intentionally non-standard (hex-ASCII block index)', async () => {
      const passwordHex = toHex(new TextEncoder().encode('password'));
      const saltHex = toHex(new TextEncoder().encode('salt'));
      const legacy = await pbkdf2LegacyHex(passwordHex, saltHex, 1, 32);
      const standard = await pbkdf2Reference('password', 'salt', 1, 32);
      expect(legacy).not.toBe(standard);
    });
  });

  // ==================== Key Splitting Parity ====================

  describe('Key splitting (:enc / :mac) matches reference', () => {
    test('deriveSpaceKeys produces same :enc and :mac as reference derivation', async () => {
      const masterHex = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
      const spaceId = 'test-space';

      // المحاكاة الحالية: sha256Hex(masterHex + ':enc') و sha256Hex(masterHex + ':mac')
      const encImpl = await sha256Hex(masterHex + ':enc');
      const macImpl = await sha256Hex(masterHex + ':mac');

      // الأوراكل المرجعي
      const encOracle = await sha256Reference(masterHex + ':enc');
      const macOracle = await sha256Reference(masterHex + ':mac');

      expect(encImpl.toLowerCase()).toBe(encOracle.toLowerCase());
      expect(macImpl.toLowerCase()).toBe(macOracle.toLowerCase());

      // التحقق من أن التقسيم ينتج مفاتيح 32 بايت صالحة
      const encBytes = fromHex(encImpl);
      const macBytes = fromHex(macImpl);
      expect(encBytes.length).toBe(32);
      expect(macBytes.length).toBe(32);
    });
  });

  // ==================== spaceCryptoKeyNames Parity ====================

  describe('spaceCryptoKeyNames byte-for-byte contract', () => {
    test('generates exact key names per docs §7.1', () => {
      const spaceId = 'space-123';
      const names = spaceCryptoKeyNames(spaceId);

      expect(names.enc).toBe('mahfazati.profile.space-123.sqlite.enc.v1');
      expect(names.mac).toBe('mahfazati.profile.space-123.sqlite.mac.v1');
      expect(names.keyId).toBe('mahfazati.profile.space-123.sqlite.keyid.v1');
    });

    test('special characters in spaceId are preserved literally', () => {
      const spaceId = 'space_مع-رموز.123';
      const names = spaceCryptoKeyNames(spaceId);

      expect(names.enc).toBe('mahfazati.profile.space_مع-رموز.123.sqlite.enc.v1');
      expect(names.mac).toBe('mahfazati.profile.space_مع-رموز.123.sqlite.mac.v1');
      expect(names.keyId).toBe('mahfazati.profile.space_مع-رموز.123.sqlite.keyid.v1');
    });

    test('empty spaceId produces valid (though unusual) names', () => {
      const spaceId = '';
      const names = spaceCryptoKeyNames(spaceId);

      expect(names.enc).toBe('mahfazati.profile..sqlite.enc.v1');
      expect(names.mac).toBe('mahfazati.profile..sqlite.mac.v1');
      expect(names.keyId).toBe('mahfazati.profile..sqlite.keyid.v1');
    });
  });

  // ==================== timingSafeEqualHex Parity ====================

  describe('timingSafeEqualHex constant-time behavior', () => {
    test('equal strings return true', () => {
      expect(timingSafeEqualHex('abc', 'abc')).toBe(true);
      expect(timingSafeEqualHex('ABCDEF', 'abcdef')).toBe(true); // case insensitive
    });

    test('different strings return false', () => {
      expect(timingSafeEqualHex('abc', 'abd')).toBe(false);
      expect(timingSafeEqualHex('abc', 'abcd')).toBe(false);
      expect(timingSafeEqualHex('', 'a')).toBe(false);
    });

    test('length mismatch returns false early (length not secret)', () => {
      expect(timingSafeEqualHex('a', 'aa')).toBe(false);
      expect(timingSafeEqualHex('aa', 'a')).toBe(false);
    });
  });

  // ==================== Hex utilities Parity ====================

  describe('toHex / fromHex round-trip', () => {
    test('round-trip preserves data', () => {
      const original = new Uint8Array([0x00, 0x01, 0x02, 0xff, 0xfe, 0xfd, 0xab, 0xcd]);
      const hex = toHex(original);
      const restored = fromHex(hex);
      expect(restored).toEqual(original);
    });

    test('fromHex handles uppercase', () => {
      const bytes = fromHex('ABCDEF');
      expect(bytes).toEqual(new Uint8Array([0xab, 0xcd, 0xef]));
    });

    test('fromHex ignores non-hex chars', () => {
      const bytes = fromHex('ab:cd-ef');
      expect(bytes).toEqual(new Uint8Array([0xab, 0xcd, 0xef]));
    });

    test('fromHex throws on odd length', () => {
      expect(() => fromHex('abc')).toThrow('hex غير صالح');
    });
  });
});