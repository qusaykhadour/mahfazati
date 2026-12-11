/**
 * Randomness source for the recovery key — WS-G (v3.9.0)
 *
 * One indirection point so tests can inject a deterministic stream while the
 * production path uses the same trusted device source as v3.8.0
 * (`expo-crypto` / `getRandomBytesAsync`, i.e. the platform CSPRNG).
 * Never a time-based or device-derived generator (docs/09 §3.1.1).
 */

import * as Crypto from 'expo-crypto';

export type RandomBytesFn = (length: number) => Promise<Uint8Array>;

const platformRandom: RandomBytesFn = async (length: number) => {
  if (!Number.isInteger(length) || length <= 0) {
    throw new RangeError('recovery-random: length must be a positive integer');
  }
  const bytes = await Crypto.getRandomBytesAsync(length);
  if (!(bytes instanceof Uint8Array) || bytes.length !== length) {
    throw new Error('recovery-random: the platform returned an unexpected buffer');
  }
  return bytes;
};

let source: RandomBytesFn = platformRandom;

/** Draw `length` random bytes from the active source. */
export function randomBytes(length: number): Promise<Uint8Array> {
  return source(length);
}

/** Tests only: replace the randomness source. */
export function __setRandomBytesForTests(fn: RandomBytesFn | null): void {
  source = fn ?? platformRandom;
}

/** Tests only: restore the platform source. */
export function __resetRandomBytesForTests(): void {
  source = platformRandom;
}
