// Copyright © 2026 Qusay Khadour. All Rights Reserved.

import { convertMinor } from '../money';
import {
  convertDirect,
  fetchRatesSafe,
  parseRatesFromHtml,
  rateFreshness,
  setRateFetchImpl,
  setRateHistorySpace,
  setRateHistoryStore,
} from '../rates';
import { __resetAutoRatesLockForTests, AUTO_RATES_TTL_MS, maybeAutoRefreshRates } from '../rates-auto';
import { sumAccountsIn, totalWealth, txCategoryShares, txSypMinor } from '../selectors';
import type { Currency, DB, RateQuote, Settings, Tx } from '../types';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
}));

const now = Date.parse('2026-12-31T12:00:00Z');
const hour = 3_600_000;
const stamp = (hoursAgo: number) => new Date(now - hoursAgo * hour).toISOString();
const quote = (buy: number, hoursAgo: number): RateQuote => ({ buy, sell: buy, updatedAt: stamp(hoursAgo) });
const manual = { buy: 0, sell: 0, manual: true };
const settingsWith = (rates: Settings['rates']): Settings => ({ preferredMarket: 'parallel', rates }) as Settings;
const row = (code: Currency, buy: number, sell = buy, updated_at?: string) => ({
  code,
  cities: { damascus: { buy, sell, updated_at } },
});
const html = (...rates: ReturnType<typeof row>[]) => JSON.stringify({ rates });

function serve(...rates: ReturnType<typeof row>[]) {
  setRateFetchImpl(async (url) => ({
    url,
    ok: true,
    headers: { get: (name: string) => name === 'content-type' ? 'text/html' : null },
    text: async () => html(...rates),
  }) as Response);
}

afterEach(() => {
  setRateFetchImpl(null);
  setRateHistoryStore(null);
  setRateHistorySpace(null);
  __resetAutoRatesLockForTests();
});

describe('H7: automatic quotes are stored in new SYP', () => {
  it('normalizes legacy provider pairs before they leave the parser', () => {
    expect(parseRatesFromHtml(html(row('USD', 15900, 15950), row('EUR', 17000, 17100), row('TRY', 340)))).toMatchObject({
      USD: { buy: 159, sell: 159.5 }, EUR: { buy: 170, sell: 171 }, TRY: { buy: 3.4, sell: 3.4 },
    });
  });

  it('accepts direct values in a mixed feed and bounds both sides of each quote', () => {
    const parsed = parseRatesFromHtml(html(
      row('USD', 159, 159.5), row('EUR', 17000, 17100), row('TRY', 99, 100), row('CNY', 99.99),
    ));
    expect(parsed.USD).toMatchObject({ buy: 159, sell: 159.5 });
    expect(parsed.CNY?.buy).toBe(99.99);
    expect(parsed.EUR).toMatchObject({ buy: 170, sell: 171 });
    expect(parsed.TRY).toBeUndefined();
    expect(parseRatesFromHtml(html(row('USD', 999.99), row('EUR', 999.99, 1000))).USD?.buy).toBe(999.99);
    expect(parseRatesFromHtml(html(row('EUR', 1000))).EUR).toBeUndefined();
    expect(parseRatesFromHtml(html(row('EUR', 999.99, 1000))).EUR).toBeUndefined();
  });

  it('guards and persists only normalized new SYP, without changing the previous quotes', async () => {
    const previous = Object.freeze({ USD: Object.freeze(quote(159, 25)), EUR: Object.freeze(quote(170, 2)) });
    const upsertDaily = jest.fn(async () => undefined);
    setRateHistorySpace('audit-part2');
    setRateHistoryStore({ upsertDaily, append: jest.fn(), list: jest.fn() });
    serve(row('USD', 15900, 15950), row('EUR', 27500, 27600));
    const result = await fetchRatesSafe(previous);
    expect(result).toMatchObject({ found: ['USD'], rejected: ['EUR'], quotes: { USD: { buy: 159, sell: 159.5 } } });
    expect(upsertDaily).toHaveBeenCalledTimes(1);
    expect(upsertDaily).toHaveBeenCalledWith('audit-part2', expect.objectContaining({ currency: 'USD', buy: 159, sell: 159.5, source: 'sp-today.com' }));
    expect(previous).toEqual({ USD: quote(159, 25), EUR: quote(170, 2) });
  });
});

describe('M10: quote freshness and automatic refresh', () => {
  it('preserves each source timestamp without inventing a missing timestamp', () => {
    const parsed = parseRatesFromHtml(html(row('USD', 159, 159.5, stamp(31)), row('EUR', 170, 171, stamp(2)), row('TRY', 3)));
    expect(parsed.USD?.updatedAt).toBe(stamp(31));
    expect(parsed.EUR?.updatedAt).toBe(stamp(2));
    expect(parsed.TRY?.updatedAt).toBeUndefined();
  });

  it('uses the oldest timestamp only among quotes used in a calculation', () => {
    const usd = quote(159, 31);
    const eur = quote(170, 2);
    expect(rateFreshness([usd], new Date(now))).toEqual({ ageHours: 31, stale: true });
    expect(rateFreshness([eur], new Date(now))).toEqual({ ageHours: 2, stale: false });
    expect(rateFreshness([eur, usd], new Date(now))).toEqual({ ageHours: 31, stale: true });
    expect(rateFreshness([eur, { buy: 3, sell: 3 }], new Date(now))).toEqual({ ageHours: null, stale: true });
    expect(rateFreshness([quote(3, -1)], new Date(now))).toEqual({ ageHours: 0, stale: false });
  });

  it('retries a stale or missing parallel quote after a partial success and the shared cooldown', async () => {
    const rates = settingsWith({ USD: { parallel: quote(159, 25), official: { ...quote(158, 1), manual: true } } });
    let clock = now;
    let lastAttempt: string | null = null;
    const storage = {
      getItem: jest.fn(async () => lastAttempt),
      setItem: jest.fn(async (_key: string, value: string) => { lastAttempt = value; }),
    };
    serve(row('USD', 1000, 1000), row('EUR', 170, 171, stamp(0)));
    const options = { now: () => clock, storage };
    const partial = await maybeAutoRefreshRates(rates, options);
    expect(partial?.found).toEqual(['EUR']);
    const partialSettings = settingsWith({ ...rates.rates, EUR: { parallel: partial!.quotes.EUR!, official: manual } });
    __resetAutoRatesLockForTests();
    clock += AUTO_RATES_TTL_MS - 1;
    expect(await maybeAutoRefreshRates(partialSettings, options)).toBeNull();
    __resetAutoRatesLockForTests();
    clock += 1;
    serve(row('USD', 159, 159.5, stamp(0)));
    expect((await maybeAutoRefreshRates(partialSettings, options))?.found).toEqual(['USD']);
    expect(storage.setItem).toHaveBeenCalledTimes(2);
  });

  it('does not retry for manual-only CNY when all supported parallel quotes are fresh', async () => {
    const settings = settingsWith({
      USD: { parallel: quote(159, 1), official: manual },
      EUR: { parallel: quote(170, 2), official: manual },
      TRY: { parallel: quote(3, 3), official: manual },
    });
    const fetchSafe = jest.fn();
    expect(await maybeAutoRefreshRates(settings, { now: () => now, fetchSafe })).toBeNull();
    expect(fetchSafe).not.toHaveBeenCalled();
  });
});

describe('M6: minor-unit conversion parity', () => {
  const settings = settingsWith({
    USD: { parallel: quote(150, 1), official: manual },
    EUR: { parallel: quote(200, 1), official: manual },
    TRY: { parallel: quote(3.125, 1), official: manual },
    CNY: { parallel: quote(20, 1), official: manual },
  });

  it.each([[41, 62], [-1, -2]])('rounds %i USD cents to %i SYP without floating point', (amount, expected) => {
    expect(convertMinor(amount, 'USD', 'SYP', settings)).toBe(expected);
    expect(convertDirect(amount, 'USD', 'SYP', settings)).toBe(expected);
  });

  it('agrees in both directions for all supported currencies and preserves fractional-rate precision', () => {
    const codes = ['SYP', 'USD', 'EUR', 'TRY', 'CNY'] as const;
    for (const from of codes) for (const to of codes) for (const amount of [-41, -1, 0, 1, 41]) {
      expect(convertDirect(amount, from, to, settings)).toBe(convertMinor(amount, from, to, settings));
    }
    expect(convertMinor(24, 'TRY', 'USD', settings)).toBe(1);
    expect(convertDirect(0.5, 'USD', 'EUR', settings)).toBe(0);
    expect(() => convertMinor(Number.MAX_SAFE_INTEGER, 'SYP', 'TRY', settings)).toThrow(RangeError);
  });

  it('converts account balances directly to the requested currency without an intermediate SYP rounding', () => {
    const db = { settings, txs: [], accounts: [{ id: 'a', currency: 'TRY', opening: 24 }] } as unknown as DB;
    expect(sumAccountsIn(db, 'USD')).toBe(1);
    const eurDb: DB = { ...db, accounts: [{ ...db.accounts[0], currency: 'EUR', opening: 1 }] };
    expect(sumAccountsIn(eurDb, 'EUR')).toBe(1);
    expect(totalWealth(db)).toEqual({ syp: 1, usd: 1 });
    const tinyDb: DB = { ...db, accounts: [{ ...db.accounts[0], opening: 23 }] };
    expect(totalWealth(tinyDb)).toEqual({ syp: 1, usd: 0 });
  });

  it('honors frozen rates and allocates the rounded transaction only once', () => {
    const tx = {
      currency: 'USD', amount: 41, splits: [{ categoryId: 'a', amount: 20 }, { categoryId: 'b', amount: 21 }],
      appliedRate: { buy: 125, sell: 125, market: 'parallel', at: stamp(24) },
    } as Tx;
    expect(txSypMinor(tx, settings)).toBe(51);
    expect(txCategoryShares(tx, settings)).toEqual([{ categoryId: 'a', sypMinor: 25 }, { categoryId: 'b', sypMinor: 26 }]);
    expect(txSypMinor({ ...tx, appliedRate: undefined }, settings)).toBe(62);
  });
});
