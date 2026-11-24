import * as Crypto from 'expo-crypto';
import { createHash, createHmac } from 'node:crypto';

/** مطابق لسلوك expo-crypto الحقيقي: digestStringAsync تجزّئ النص كـ UTF-8 */
export async function digestStringAsync(
  _algorithm: Crypto.CryptoDigestAlgorithm,
  data: string
): Promise<string> {
  return createHash('sha256').update(data, 'utf8').digest('hex');
}

export const CryptoDigestAlgorithm = { SHA256: 'SHA-256' } as const;

export function getRandomValues(array: Uint8Array): Uint8Array {
  const buf = createHmac('sha256', 'mock').update(String(Math.random())).digest();
  array.set(buf.subarray(0, array.length));
  return array;
}

export async function getRandomBytesAsync(length: number): Promise<Uint8Array> {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}
