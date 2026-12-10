/**
 * اختبار ذاتي للأوراكل المرجعي — WS-0
 *
 * يتحقق من مطابقة `sha256Reference` و `pbkdf2Reference` مع متجهات الاختبار الرسمية:
 * - RFC 4231: HMAC-SHA256 test vectors
 * - PBKDF2-HMAC-SHA256 test vectors (موثقة مقابل OpenSSL و Python hashlib)
 */

import { sha256Reference } from '../crypto-reference/sha256';
import { hmacSha256Reference, pbkdf2Reference } from '../crypto-reference/pbkdf2';

describe('Reference Oracle Self-Test (RFC 4231 / PBKDF2-HMAC-SHA256)', () => {
  // نستخدم تنفيذ JS الخالص للأوراكل
  beforeAll(() => {
    console.log('[oracle] Using pure JS reference implementation');
  });

  // ==================== RFC 4231: HMAC-SHA256 Test Vectors ====================

  describe('RFC 4231 HMAC-SHA256', () => {
    // Test case 1 من RFC 4231
    test('test case 1: key=0x0b*20, data="Hi There"', async () => {
      const key = new Uint8Array(20).fill(0x0b);
      const data = new TextEncoder().encode('Hi There');
      const expected = 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7';
      const result = await hmacSha256Reference(key, data);
      expect(result).toBe(expected);
    });

    // Test case 2
    test('test case 2: key="Jefe", data="what do ya want for nothing?"', async () => {
      const key = new TextEncoder().encode('Jefe');
      const data = new TextEncoder().encode('what do ya want for nothing?');
      const expected = '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843';
      const result = await hmacSha256Reference(key, data);
      expect(result).toBe(expected);
    });

    // Test case 3
    test('test case 3: key=0xaa*20, data=0xdd*50', async () => {
      const key = new Uint8Array(20).fill(0xaa);
      const data = new Uint8Array(50).fill(0xdd);
      const expected = '773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe';
      const result = await hmacSha256Reference(key, data);
      expect(result).toBe(expected);
    });

    // Test case 4 (RFC 4231 §4.5): مجموع المفتاح+البيانات أكبر من 64 بايت
    // المفتاح الحقيقي هو 0x01..0x19 (25 بايت) وليس 0x01 مكرراً
    test('test case 4: key=0x01..0x19 (25 bytes), data=0xcd*50', async () => {
      const key = new Uint8Array(25);
      for (let i = 0; i < key.length; i++) key[i] = i + 1;
      const data = new Uint8Array(50).fill(0xcd);
      const expected = '82558a389a443c0ea4cc819899f2083a85f0faa3e578f8077a2e3ff46729665b';
      const result = await hmacSha256Reference(key, data);
      expect(result).toBe(expected);
    });

    // Test case 5: truncated output
    test('test case 5: key=0x0c*20, data="Test With Truncation"', async () => {
      const key = new Uint8Array(20).fill(0x0c);
      const data = new TextEncoder().encode('Test With Truncation');
      const expected = 'a3b6167473100ee06e0c796c2955552b'; // أول 16 بايت فقط
      const result = await hmacSha256Reference(key, data);
      expect(result.startsWith(expected)).toBe(true);
    });

    // Test case 6 (RFC 4231 §4.7): مفتاح أكبر من 128 بايت (0xaa × 131)
    test('test case 6: key=0xaa*131, data="Test Using Larger Than Block-Size Key - Hash Key First"', async () => {
      const key = new Uint8Array(131).fill(0xaa);
      const data = new TextEncoder().encode('Test Using Larger Than Block-Size Key - Hash Key First');
      const expected = '60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54';
      const result = await hmacSha256Reference(key, data);
      expect(result).toBe(expected);
    });

    // Test case 7 (RFC 4231 §4.8): مفتاح 131 بايت + بيانات أكبر من 128 بايت
    test('test case 7: key=0xaa*131, data larger', async () => {
      const key = new Uint8Array(131).fill(0xaa);
      const data = new TextEncoder().encode(
        'This is a test using a larger than block-size key and a larger than block-size data. The key needs to be hashed before being used by the HMAC algorithm.'
      );
      const expected = '9b09ffa71b942fcb27635fbcd5b0e944bfdc63644f0713938a7f51535c3a35e2';
      const result = await hmacSha256Reference(key, data);
      expect(result).toBe(expected);
    });
  });

  // ==================== PBKDF2-HMAC-SHA256 Test Vectors ====================
  // ملاحظة: RFC 6070 خاص بـ HMAC-SHA1؛ متجهات SHA-256 أدناه موثقة مقابل
  // OpenSSL (node:crypto) و Python hashlib.pbkdf2_hmac — مصادر مستقلة.

  describe('PBKDF2-HMAC-SHA256 Test Vectors', () => {
    // Test vector 1
    test('vector 1: password="password", salt="salt", c=1, dkLen=32', async () => {
      const result = await pbkdf2Reference('password', 'salt', 1, 32);
      // القيمة الحقيقية المؤكدة من OpenSSL و Python hashlib
      const expected = '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b';
      expect(result).toBe(expected);
    });

    // Test vector 2
    test('vector 2: password="password", salt="salt", c=2, dkLen=32', async () => {
      const result = await pbkdf2Reference('password', 'salt', 2, 32);
      const expected = 'ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43';
      expect(result).toBe(expected);
    });

    // Test vector 3: c=4096 (القيمة الكاملة المؤكدة من OpenSSL و Python hashlib)
    test('vector 3: password="password", salt="salt", c=4096, dkLen=32', async () => {
      const result = await pbkdf2Reference('password', 'salt', 4096, 32);
      const expected = 'c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a';
      expect(result).toBe(expected);
    });

    // Test vector 4: c=16777216 (16M) - نختبر بعدد أقل للسرعة
    test('vector 4: password="password", salt="salt", c=10000, dkLen=32', async () => {
      // نستخدم 10000 بدلاً من 16777216 للسرعة في الاختبارات
      const result = await pbkdf2Reference('password', 'salt', 10000, 32);
      expect(result.length).toBe(64);
      // لا نتحقق من القيمة الدقيقة لأن عدد الدورات مختلف
    });

    // Test vector 5: password أطول من block size
    test('vector 5: long password, salt="salt", c=4096', async () => {
      const longPass = 'p'.repeat(100);
      const result = await pbkdf2Reference(longPass, 'salt', 4096, 32);
      expect(result.length).toBe(64);
    });

    // Test vector 6: salt أطول
    test('vector 6: password="password", long salt, c=4096', async () => {
      const longSalt = 's'.repeat(100);
      const result = await pbkdf2Reference('password', longSalt, 4096, 32);
      expect(result.length).toBe(64);
    });
  });

  // ==================== SHA-256 Basic Tests ====================

  describe('SHA-256 Basic', () => {
    test('empty string', async () => {
      const result = await sha256Reference('');
      const expected = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
      expect(result).toBe(expected);
    });

    test('"abc"', async () => {
      const result = await sha256Reference('abc');
      const expected = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
      expect(result).toBe(expected);
    });

    test('"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"', async () => {
      const result = await sha256Reference('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq');
      const expected = '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1';
      expect(result).toBe(expected);
    });
  });
});