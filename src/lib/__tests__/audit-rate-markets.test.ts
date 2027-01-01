// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { convertBigMinor, convertMinor, fromSypMinor, rateQuote, snapshotRate, toSypMinor, tryConvertMinor } from '../money';
import { convertDirect, directRate } from '../rates';
import { periodTotals, summarizeWealth, totalWealth, txSypMinor } from '../selectors';
import { defaultDB } from '../storage';
import { referenceRate } from '../transfer-fx';
import { currencyExposure, fxSensitivity } from '../exposure';
import { nettingPairs, netWithPerson } from '../netting';
import { summarizeUserWealth } from '../user-wealth';
import type { RateMarket, Tx } from '../types';

const parallel = { buy: 157, sell: 159, source: 'parallel-feed' };
const official = { buy: 121, sell: 123, source: 'bank' };
const missing = { buy: 0, sell: 0 };
const now = new Date('2026-12-01T00:00:00Z');
const expense: Tx = { id: 'expense', accountId: 'cash', currency: 'USD', kind: 'expense', amount: 200, date: '2026-12-01' };

function ledger(preferredMarket: RateMarket) {
  const db = defaultDB();
  db.settings = { ...db.settings, preferredMarket, rates: { USD: { parallel, official } } };
  db.accounts = [{ id: 'cash', name: 'Cash', currency: 'USD', kind: 'cash', opening: 200 }];
  return db;
}

describe.each(['official', 'parallel'] as const)('audit 2B: %s', market => {
  const other = market === 'official' ? 'parallel' : 'official';
  const selected = market === 'official' ? official : parallel;
  const expected = selected.buy * 2;

  it('shares one exact quote between explicit conversion, display and new snapshots', () => {
    const { settings } = ledger(other);
    expect(rateQuote(settings, 'USD', market)).toEqual(selected);
    expect(directRate('USD', 'SYP', settings, market)).toBe(selected.buy);
    expect(convertDirect(200, 'USD', 'SYP', settings, market)).toBe(expected);
    expect(fromSypMinor(expected, 'USD', settings, market)).toBe(200);
    expect(snapshotRate(settings, 'USD', market, now)).toEqual({
      buy: selected.buy, sell: selected.sell, market, at: now.toISOString(),
    });
  });

  it('never fills the preferred or explicitly requested price with the other market', () => {
    const db = ledger(market);
    const { settings } = db;
    settings.rates.USD = { parallel, official, [market]: missing };
    expect(rateQuote(settings, 'USD', market)).toMatchObject({ buy: 0, sell: 0 });
    expect(rateQuote(settings, 'USD').source).not.toBe(settings.rates.USD[other].source);
    expect(snapshotRate(settings, 'USD')).toBeUndefined();
    expect(snapshotRate({ ...settings, preferredMarket: other }, 'USD', market)).toBeUndefined();
    expect(directRate('USD', 'SYP', settings)).toBeNull();
    expect(convertDirect(200, 'USD', 'SYP', settings, market)).toBeNull();
    expect(convertMinor(200, 'USD', 'SYP', settings)).toBeNull();
    expect(tryConvertMinor(200, 'SYP', 'USD', settings)).toBeNull();
    expect(convertBigMinor(200n, 'USD', 'SYP', settings)).toBeNull();
    expect(toSypMinor(200, 'USD', settings, other)).toBe(settings.rates.USD[other].buy * 2);
    expect(referenceRate(settings, 'USD', 'SYP')).toBe(0); // Existing manual-entry sentinel.
    expect(summarizeWealth(db)).toMatchObject({ primaryMinor: null, missingCurrencies: ['USD'] });
    expect(totalWealth(db).syp).toBeNull();
    expect(periodTotals([expense], settings)).toMatchObject({ expense: null, net: null, missingCurrencies: ['USD'] });
    expect(periodTotals([expense, { ...expense, currency: 'SYP', amount: 17 }], settings))
      .toMatchObject({ expense: 17, net: -17, isPartialTotal: true });
  });

  it('requires both legs in the same market, even with a valid price for each currency', () => {
    const { settings } = ledger(market);
    settings.rates.USD = { parallel, official, [other]: missing };
    settings.rates.EUR = { parallel, official, [market]: { buy: 140, sell: 0 } };
    for (const side of [market, other] as const) {
      expect(directRate('USD', 'EUR', settings, side)).toBeNull();
      expect(convertMinor(200, 'EUR', 'USD', settings, side)).toBeNull();
    }
  });

  it('does not turn a missing preferred price into zero in balance and debt consumers', () => {
    const db = ledger(market);
    db.settings.rates.USD = { parallel, official, [market]: missing };
    db.debts = [{ id: 'd', person: 'Test', direction: 'owed', amount: 200, paid: 0, currency: 'USD', date: expense.date }];
    expect(netWithPerson(db, 'Test')).toBeNull();
    expect(nettingPairs(db)).toEqual([{ person: 'Test', netSypMinor: null }]);
    expect(summarizeUserWealth([{ id: 's', name: 'Test', db }])).toMatchObject({
      spacesTotalSyp: null, debtsNetSyp: null, totalSyp: null, openDebts: 1,
    });
    expect(currencyExposure(db).totalSypMinor).toBeNull();
    expect(fxSensitivity(db, 'USD')).toEqual({ up: null, down: null });
  });

  it('retains a frozen price through a preference change and removal of both live prices', () => {
    const { settings } = ledger(market);
    const frozen = { ...expense, appliedRate: snapshotRate(settings, 'USD', undefined, now) };
    settings.preferredMarket = other;
    expect(txSypMinor(frozen, settings)).toBe(expected);
    settings.rates = {};
    expect(txSypMinor(frozen, settings)).toBe(expected);
    expect(txSypMinor(expense, settings)).toBeNull();
    expect(convertMinor(200, 'USD', 'SYP', settings, market)).toBeNull();
    expect(convertMinor(0, 'USD', 'SYP', settings, market)).toBe(0);
    expect(convertDirect(200, 'USD', 'USD', settings, market)).toBe(200);
    expect(directRate('SYP', 'SYP', settings, market)).toBe(1);
  });
});
