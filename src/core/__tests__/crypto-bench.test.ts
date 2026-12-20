// Exercise all four workloads in CI. BENCH=1 enables repeated timing samples.
import { pbkdf2Hex, toHex, utf8ToBytes } from '../../lib/crypt';

const RUN_BENCH = process.env.BENCH === '1';

jest.setTimeout(120_000);
describe('Crypto Benchmark', () => {
  const password = 'test-password-123';
  const salt = 'test-salt-456';
  const passwordHex = toHex(utf8ToBytes(password));
  const saltHex = toHex(utf8ToBytes(salt));

  async function benchmark(name: string, fn: () => Promise<unknown>, iterations: number) {
    const start = performance.now();
    const samples = RUN_BENCH ? iterations : 1;
    for (let i = 0; i < samples; i++) {
      const digest = await fn();
      expect(digest).toMatch(/^[a-f0-9]{64}$/i);
    }
    if (RUN_BENCH) console.log(`[bench] ${name}: ${(performance.now() - start) / samples}ms/op`);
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