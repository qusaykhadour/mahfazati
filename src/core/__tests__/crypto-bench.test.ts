/**
 * قياس أداء التشفير (Crypto Benchmark) — WS-0
 *
 * يعمل فقط عند تعيين متغير البيئة BENCH=1
 * يقيس زمن `pbkdf2Hex` لـ 10,000 و 100,000 تكرار
 */

import { pbkdf2Hex, toHex, utf8ToBytes } from '../../lib/crypt';

const RUN_BENCH = process.env.BENCH === '1';

(RUN_BENCH ? describe : describe.skip)('Crypto Benchmark (BENCH=1)', () => {
  const password = 'test-password-123';
  const salt = 'test-salt-456';
  const passwordHex = toHex(utf8ToBytes(password));
  const saltHex = toHex(utf8ToBytes(salt));

  function benchmark(name: string, fn: () => Promise<unknown>, iterations: number): Promise<number> {
    return new Promise((resolve) => {
      const start = performance.now();
      let completed = 0;

      function runNext() {
        if (completed >= iterations) {
          const elapsed = performance.now() - start;
          console.log(`[bench] ${name}: ${elapsed.toFixed(2)}ms total, ${(elapsed / iterations).toFixed(2)}ms/op`);
          resolve(elapsed);
          return;
        }
        fn().then(() => {
          completed++;
          runNext();
        });
      }

      runNext();
    });
  }

  test('pbkdf2Hex 10,000 iterations', async () => {
    await benchmark('pbkdf2Hex(10k)', () => pbkdf2Hex(passwordHex, saltHex, 10_000, 32), 5);
  });

  test('pbkdf2Hex 100,000 iterations', async () => {
    await benchmark('pbkdf2Hex(100k)', () => pbkdf2Hex(passwordHex, saltHex, 100_000, 32), 3);
  });

  test('sha256Hex baseline', async () => {
    const { sha256Hex } = await import('../../lib/crypt');
    await benchmark('sha256Hex', () => sha256Hex('test data for hashing'), 100);
  });

  test('hmacSha256Hex baseline', async () => {
    const { hmacSha256Hex } = await import('../../lib/crypt');
    const key = new Uint8Array(32).fill(0x42);
    await benchmark('hmacSha256Hex', () => hmacSha256Hex(key, 'deadbeef'), 100);
  });
});