import { minorFactor, normalizeDigits, rateQuote } from './money';
import type { Currency, Settings, Tx } from './types';

const scale = 100_000_000n;
const rounded = (n: bigint, d: bigint) => (n + d / 2n) / d;
function fixed(value: string) {
  const clean = normalizeDigits(value.replace(/[٫,]/, '.'));
  if (!/^\d{1,12}(?:\.\d{0,8})?$/.test(clean)) return 0n;
  const [whole, fraction=''] = clean.split('.');
  return BigInt(whole + fraction.padEnd(8,'0'));
}

export function referenceRate(settings: Settings, from: Currency, to: Currency) {
  const a = rateQuote(settings, from).buy, b = rateQuote(settings, to).buy;
  return a > 0 && b > 0 ? Number((a / b).toFixed(8)) : 0;
}

export function receivedAtRate(amount: number, from: Currency, to: Currency, input: string) {
  if (!Number.isSafeInteger(amount) || amount <= 0) return 0;
  const n = BigInt(amount) * fixed(input) * BigInt(minorFactor(to));
  const result = Number(rounded(n, scale * BigInt(minorFactor(from))));
  return Number.isSafeInteger(result) && result <= 1e15 ? result : 0;
}

export function transferFx(amount: number, net: number, from: Currency, to: Currency,
  reference: number, input?: string): Tx['transferFx'] {
  if (from === to || !Number.isSafeInteger(amount) || !Number.isSafeInteger(net) || amount <= 0 || net <= 0 || !Number.isFinite(reference) || reference < 0) return undefined;
  const rate = input ? Number(fixed(input)) / Number(scale) :
    Number(rounded(BigInt(net) * scale * BigInt(minorFactor(from)), BigInt(amount) * BigInt(minorFactor(to)))) / Number(scale);
  const referenceMinor = receivedAtRate(amount, from, to, reference.toFixed(8));
  // The target credit is already net. This is a breakdown, never a second debit.
  return {currency:to, rate, referenceRate:reference, referenceMinor,
    differenceMinor:referenceMinor > 0 ? referenceMinor - net : 0};
}
