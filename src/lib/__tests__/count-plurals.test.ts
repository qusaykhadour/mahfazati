import { countLabel, countTextParts } from '../money';

describe('localized count nouns', () => {
  test.each([
    [0, 'account', 'accounts'],
    [1, 'account', 'account'],
    [2, 'account', 'accounts'],
    [0, 'person', 'people'],
    [1, 'person', 'person'],
    [2, 'person', 'people'],
    [1, 'transactions', 'transaction'],
    [2, 'transactions', 'transactions'],
  ])('formats %i %s as %s in English', (count, input, expected) => {
    expect(countLabel(count, input, 'en')).toBe(`${count} ${expected}`);
    expect(countTextParts(count, input, 'en')).toEqual({ number: String(count), unit: expected });
  });

  it('preserves Arabic nouns and isolated string output', () => {
    expect(countLabel(2, 'حساب', 'ar')).toBe('\u20662 حساب\u2069');
    expect(countTextParts(2, 'شخص', 'ar')).toEqual({ number: '2', unit: 'شخص' });
  });
});
