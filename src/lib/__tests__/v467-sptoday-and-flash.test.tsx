// Copyright © 2026 Qusay Khadour. All Rights Reserved.

import config from '../../../app.json';
import { themeOf } from '../theme';
import { fetchRatesSafe, parseRatesFromHtml, setRateFetchImpl } from '../rates';
import { __resetAutoRatesLockForTests, AUTO_RATES_TTL_MS, maybeAutoRefreshRates } from '../rates-auto';
import type { Settings } from '../types';

jest.mock('@react-native-async-storage/async-storage', () => ({}));

const at = '2026-12-31T08:00:00.000Z';
function row(code: string, buy: number | string, sell: number | string = buy) {
  return { code, cities: { damascus: { buy, sell, updated_at: at } } };
}

function liveRow(code: string, buy: number | string, sell: number | string, updatedAt = at) {
  return { code, cities: { damascus: { buy, sell } }, updated_at: updatedAt };
}

type ProviderRow = ReturnType<typeof row> | ReturnType<typeof liveRow>;

function page(...rates: ProviderRow[]) {
  return `<script>self.__next_f.push([1,${JSON.stringify(JSON.stringify({ rates }))}])</script>`;
}

function serve(...rates: ProviderRow[]) {
  const fetchMock = jest.fn(async (url: string) => ({
    url,
    ok: true,
    headers: { get: (name: string) => name === 'content-type' ? 'text/html' : null },
    text: async () => page(...rates),
  }) as Response);
  setRateFetchImpl(fetchMock);
  return fetchMock;
}

afterEach(() => {
  setRateFetchImpl(null);
  __resetAutoRatesLockForTests();
});

it('takes current SYP quotes as supplied and records the actual source', async () => {
  const fetchMock = serve(row('USD', 142, 142.75), row('EUR', 150.9, 152.9), row('TRY', 2.73, 2.77));
  await expect(fetchRatesSafe()).resolves.toMatchObject({
    source: expect.stringContaining('sp-today.com'),
    quotes: {
      USD: { buy: 142, sell: 142.75, updatedAt: at, source: 'sp-today.com' },
      EUR: { buy: 150.9, sell: 152.9 },
      TRY: { buy: 2.73, sell: 2.77 },
    },
  });
  expect(fetchMock.mock.calls[0][0]).toBe('https://sp-today.com/');
});

it('normalizes the old Damascus feed before the durable automatic refresh and jump guard', async () => {
  const fetchMock = serve(row('USD', '14,200', '14,275'), row('EUR', 15090, 15290), row('TRY', 273, 277));
  const settings = { rates: { USD: { parallel: { buy: 140, sell: 142, updatedAt: at } } } } as Settings;
  const storage = { getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined) };
  const options = { now: () => Date.parse(at), storage };
  await expect(maybeAutoRefreshRates(settings, options)).resolves.toMatchObject({
    found: expect.arrayContaining(['USD', 'EUR', 'TRY']),
    rejected: [],
    quotes: {
      USD: { buy: 142, sell: 142.75, updatedAt: at, source: 'sp-today.com' },
      EUR: { buy: 150.9, sell: 152.9 },
      TRY: { buy: 2.73, sell: 2.77 },
    },
  });
  expect(settings.rates.USD?.parallel.buy).toBe(140);
  expect(storage.setItem.mock.invocationCallOrder[0]).toBeLessThan(fetchMock.mock.invocationCallOrder[0]);
  await expect(maybeAutoRefreshRates(settings, options)).resolves.toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('keeps the live row timestamps and does not retry fresh normalized rates after cooldown', async () => {
  const eurAt = '2026-12-31T10:30:00+03:00';
  const now = Date.parse(at);
  const fetchMock = serve(liveRow('USD', 14200, 14275), liveRow('EUR', 15090, 15290, eurAt), liveRow('TRY', 273, 277));
  const storage = { getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined) };
  const result = await maybeAutoRefreshRates({ rates: {} } as Settings, { now: () => now, storage });

  expect(result).toMatchObject({
    source: 'sp-today.com',
    quotes: {
      USD: { buy: 142, sell: 142.75, updatedAt: at, source: 'sp-today.com' },
      EUR: { buy: 150.9, sell: 152.9, updatedAt: eurAt, source: 'sp-today.com' },
      TRY: { buy: 2.73, sell: 2.77, updatedAt: at, source: 'sp-today.com' },
    },
  });

  const official = { buy: 0, sell: 0, manual: true };
  const rates = {
    USD: { parallel: result!.quotes.USD!, official },
    EUR: { parallel: result!.quotes.EUR!, official },
    TRY: { parallel: result!.quotes.TRY!, official },
  };
  await expect(maybeAutoRefreshRates({ rates } as Settings, { now: () => now + AUTO_RATES_TTL_MS, storage })).resolves.toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('does not borrow a timestamp from another city or an adjacent record', () => {
  const rates = [
    { code: 'USD', cities: { damascus: { buy: 142, sell: 143 }, aleppo: { buy: 145, sell: 146, updated_at: at } } },
    { updated_at: at },
    liveRow('EUR', 150.9, 152.9),
  ];
  const quotes = parseRatesFromHtml(JSON.stringify({ rates }));
  expect(quotes.USD).toMatchObject({ buy: 142, sell: 143, source: 'sp-today.com' });
  expect(quotes.USD?.updatedAt).toBeUndefined();
  expect(quotes.EUR?.updatedAt).toBe(at);
});

it('ignores values outside either denomination, mixed sides, and uncorroborated old TRY', () => {
  expect(parseRatesFromHtml(page(row('USD', 142, 14275), row('EUR', 4999), row('TRY', 273)))).toEqual({});
  expect(parseRatesFromHtml(page(row('USD', 49.99), row('EUR', 100000)))).toEqual({});
  expect(parseRatesFromHtml(page(row('USD', 5000), row('EUR', 99999)))).toMatchObject({
    USD: { buy: 50, sell: 50 }, EUR: { buy: 999.99, sell: 999.99 },
  });
});

it('does not mistake timestamp-only freshness for a usable previously saved provider quote', async () => {
  serve(row('USD', 142), row('EUR', 153), row('TRY', 2.75));
  const saved = (buy: number) => ({ buy, sell: buy, source: 'س بي توداي · السوق الموازي', updatedAt: at });
  const settings = { rates: {
    USD: { parallel: saved(14200) }, EUR: { parallel: saved(153) }, TRY: { parallel: saved(2.75) },
  } } as Settings;
  await expect(maybeAutoRefreshRates(settings, { now: () => Date.parse(at), storage: {
    getItem: async () => null,
    setItem: async () => undefined,
  } })).resolves.toMatchObject({ quotes: { USD: { buy: 142, source: 'sp-today.com' } } });
});

it('retains anomaly protection after normalizing the live quote', async () => {
  serve(row('USD', 25900, 26000));
  await expect(fetchRatesSafe({ USD: { buy: 142, sell: 143, manual: true } })).resolves.toMatchObject({
    found: [], rejected: ['USD'], quotes: {},
  });
});

it('matches the Android launch palette to the actual application backgrounds', () => {
  const splash = config.expo.plugins.find(plugin => Array.isArray(plugin) && plugin[0] === 'expo-splash-screen');
  expect(themeOf('dark').bg).toBe('#0D1715');
  expect(themeOf('light').bg).toBe('#F4F7F5');
  expect(config.expo.android).toMatchObject({ backgroundColor: themeOf('light').bg });
  expect(splash?.[1]).toMatchObject({
    backgroundColor: themeOf('light').bg,
    dark: { backgroundColor: themeOf('dark').bg },
  });
  expect(config.expo.plugins).toContainEqual(['./plugins/withNightWindowBackground', { backgroundColor: themeOf('dark').bg }]);
});
