/** Largest remainder, stable on ties. Input is the displayed set including Other. */
export function wholePercentages(amounts: readonly number[]): number[] {
  const values = amounts.map(value => Number.isFinite(value) && value > 0 ? value : 0);
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!total) return values;
  const exact = values.map(value => (value / total) * 100);
  const result = exact.map(Math.floor);
  return distributeRemainders(result, exact.map((value, i) => value - result[i]));
}

function distributeRemainders(result: number[], remainders: (number | bigint)[]): number[] {
  const order = remainders.map((remainder, i) => ({ i, remainder }))
    .sort((a, b) => a.remainder === b.remainder ? a.i - b.i : a.remainder > b.remainder ? -1 : 1);
  const missing = 100 - result.reduce((sum, value) => sum + value, 0);
  for (const { i } of order.slice(0, missing)) result[i]++;
  return result;
}

/** Only priced currency buckets participate. Integer remainders keep ties exact even for 4:1:1. */
export function currencyPercentages(amounts: readonly (number | null)[]) {
  const weights = amounts.flatMap((amount, index) =>
    amount === null ? [] : [{ index, weight: BigInt(Math.abs(amount)) }]);
  const totalWeight = weights.reduce((sum, row) => sum + row.weight, 0n);
  const percentages = amounts.map<number | null>(() => null);
  if (totalWeight > 0n) {
    const scaled = weights.map(row => row.weight * 100n);
    const allocated = distributeRemainders(
      scaled.map(value => Number(value / totalWeight)),
      scaled.map(value => value % totalWeight),
    );
    weights.forEach(({ index }, i) => { percentages[index] = allocated[i]; });
  }
  return { totalWeight, percentages };
}

/** Allocate after grouping, in the same deterministic order used to display the rows. */
export function withWholePercentages<T extends { total: number }>(rows: readonly T[]) {
  const percentages = wholePercentages(rows.map(row => row.total));
  return rows.map((row, index) => ({ ...row, percentage: percentages[index] }));
}
