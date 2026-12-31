/** Largest remainder, stable on ties. Input is the displayed set including Other. */
export function wholePercentages(amounts: readonly number[]): number[] {
  const values = amounts.map(value => Number.isFinite(value) && value > 0 ? value : 0);
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!total) return values;
  const exact = values.map(value => (value / total) * 100);
  const result = exact.map(Math.floor);
  const order = exact.map((value, i) => ({ i, remainder: value - result[i] }))
    .sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  const missing = 100 - result.reduce((sum, value) => sum + value, 0);
  for (const { i } of order.slice(0, missing)) result[i]++;
  return result;
}

/** Allocate after grouping, in the same deterministic order used to display the rows. */
export function withWholePercentages<T extends { total: number }>(rows: readonly T[]) {
  const percentages = wholePercentages(rows.map(row => row.total));
  return rows.map((row, index) => ({ ...row, percentage: percentages[index] }));
}
