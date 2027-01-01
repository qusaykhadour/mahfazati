// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { currencyExposure, fxSensitivity } from '../exposure';
import { summarizeWealth, totalWealth } from '../selectors';
import { defaultDB } from '../storage';

const currencies = ['SYP', 'USD', 'EUR'] as const;

function ledger(openings: number[]) {
  const db = defaultDB();
  // At 100 SYP per unit, a cent and a pound have the same weight.
  const quotes = { parallel: { buy: 100, sell: 101 }, official: { buy: 200, sell: 201 } };
  db.settings = { ...db.settings, balancePrimary: 'SYP', balanceSecondary: 'USD',
    preferredMarket: 'parallel', rates: { USD: quotes, EUR: quotes } };
  db.accounts = currencies.map((currency, i) => ({
    id: currency, name: currency, kind: 'cash', currency, opening: openings[i],
  }));
  db.txs = [];
  return db;
}

describe('audit 3B: currency distribution', () => {
  it.each([
    { balances: [1, 1, 1], expected: [34, 33, 33] },
    { balances: [1, 2, 4], expected: [14, 29, 57] },
    { balances: [1, 1, 6], expected: [13, 12, 75] },
    { balances: [4, 1, 1], expected: [67, 17, 16] },
    { balances: [-100, 50, 50], expected: [50, 25, 25] },
    { balances: [80, -20, 0], expected: [80, 20, 0] },
    { balances: [-5, -3, -2], expected: [50, 30, 20] },
  ])('allocates 100% by magnitude for $balances, independent of account order', ({ balances, expected }) => {
    const db = ledger(balances);
    for (const accounts of [db.accounts, [...db.accounts].reverse()]) {
      const { rows } = summarizeWealth({ ...db, accounts });
      const byCode = new Map(rows.map(row => [row.code, row.sharePct]));
      expect(currencies.map(code => byCode.get(code))).toEqual(expected);
      expect(rows.reduce((sum, row) => sum + (row.sharePct ?? 0), 0)).toBe(100);
    }
  });

  it.each([[-100, 50, 50], [-100, -50, -50], [100, -50, 50]])(
    'keeps signed money and sensitivity separate from weights (%i, %i, %i)', (syp, usd, eur) => {
      const db = ledger([syp, usd, eur]);
      const before = db.accounts.map(account => ({ ...account }));
      const net = syp + usd + eur;
      const exposure = currencyExposure(db);
      const wealth = summarizeWealth(db);
      expect(db.accounts).toEqual(before);
      expect(wealth).toMatchObject({ primaryMinor: net, secondaryMinor: net });
      expect(totalWealth(db)).toEqual({ syp: net, usd: net });
      expect(exposure.totalSypMinor).toBe(net);
      expect(fxSensitivity(db, 'USD')).toEqual({ up: usd / 10, down: -usd / 10 });
      for (const { currency, opening } of before) {
        expect(wealth.rows.find(row => row.code === currency)).toMatchObject({ nativeMinor: opening, sypMinor: opening });
        expect(exposure.rows.find(row => row.currency === currency)).toMatchObject({
          balanceMinor: opening, share: Math.abs(opening) / 200,
        });
      }
    },
  );

  it('nets accounts within a currency before taking its magnitude and keeps unrounded shares', () => {
    const db = ledger([1, -4, 1]);
    db.accounts.push({ ...db.accounts[1], id: 'second', opening: 3 });
    expect(currencyExposure(db).rows.find(row => row.currency === 'USD')).toMatchObject({ balanceMinor: -1, share: 1 / 3 });
    expect(summarizeWealth(db).rows.map(row => row.sharePct)).toEqual([34, 33, 33]);
  });

  it('does not allocate points to an empty or all-zero portfolio', () => {
    const db = ledger([0, 0, 0]);
    db.settings.rates = {};
    expect(summarizeWealth(db).rows.map(row => row.sharePct)).toEqual([null, null, null]);
    expect(currencyExposure(db).rows.map(row => row.share)).toEqual([0, 0, 0]);
    db.accounts = [];
    expect(summarizeWealth(db).rows).toEqual([]);
    expect(currencyExposure(db)).toEqual({ rows: [], totalSypMinor: 0 });
  });

  it.each(['official', 'parallel'] as const)('never borrows a missing %s quote or prices it at zero', market => {
    const db = ledger([100, -100, 100]);
    db.settings.preferredMarket = market;
    db.settings.rates.EUR = { ...db.settings.rates.EUR!, [market]: { buy: 0, sell: 0 } };
    const summary = summarizeWealth(db);
    expect(summary).toMatchObject({ isPartialTotal: true, missingCurrencies: ['EUR'], primaryMinor: market === 'official' ? -100 : 0 });
    expect(summary.rows.find(row => row.code === 'EUR')).toMatchObject({ nativeMinor: 100, sypMinor: null, sharePct: null });
    const exposure = currencyExposure(db);
    expect(exposure.totalSypMinor).toBeNull();
    expect(exposure.rows.every(row => row.share === null)).toBe(true);
    expect(summary.rows.find(row => row.code === 'USD')?.sharePct).toBe(market === 'official' ? 67 : 50);
    expect(summary.rows.find(row => row.code === 'SYP')?.sharePct).toBe(market === 'official' ? 33 : 50);
  });
});
