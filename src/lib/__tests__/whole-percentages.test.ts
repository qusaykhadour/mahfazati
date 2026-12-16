import { wholePercentages } from '../whole-percentages';

describe('report legend', () => {
  it('distributes ties in source order without changing inputs', () => {
    const values = Object.freeze([1, 1, 1]);
    expect(wholePercentages(values)).toEqual([34, 33, 33]);
    expect(wholePercentages([9, 0, 0])).toEqual([100, 0, 0]);
  });
  it('keeps seven categories plus Other at 100%', () => {
    for (let i = 1; i < 100; i++) {
      const result = wholePercentages([i, 333, 576, 123, 123, 111, 1, 556]);
      expect(result).toHaveLength(8);
      expect(result.reduce((sum, value) => sum + value, 0)).toBe(100);
      expect(result.every(Number.isInteger)).toBe(true);
    }
  });
  it('shows no allocation without positive amounts', () => {
    expect(wholePercentages([])).toEqual([]);
    expect(wholePercentages([0, NaN, -3])).toEqual([0, 0, 0]);
  });
});
