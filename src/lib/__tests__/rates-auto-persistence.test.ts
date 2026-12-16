import { defaultDB } from '../storage';
import * as ratesAuto from '../rates-auto';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const KEY = 'mahfazati.rates.auto.last-attempt.v1';
const TTL = 30 * 60 * 1000;
const fetched = {
  quotes: { USD: { buy: 15000, sell: 15100 } },
  found: ['USD'] as never[],
  source: 'test',
  rejected: [],
};

interface AttemptStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  const events: string[] = [];
  const storage: AttemptStorage = {
    async getItem(key) {
      events.push('get');
      return values.get(key) ?? null;
    },
    async setItem(key, value) {
      events.push('set');
      values.set(key, value);
    },
  };
  return { storage, values, events };
}

const runWithStorage = (
  settings: ReturnType<typeof defaultDB>['settings'],
  options: { now: () => number; storage: AttemptStorage; fetchSafe: () => Promise<typeof fetched> }
) => ratesAuto.maybeAutoRefreshRates(settings, options as never);

beforeEach(() => {
  ratesAuto.__resetAutoRatesLockForTests();
});

describe('rates-auto persistent attempt reservation', () => {
  it('persists the attempt timestamp before calling the network', async () => {
    const now = 2_000_000;
    const { storage, events, values } = memoryStorage();
    const fetchSafe = jest.fn(async () => {
      events.push('fetch');
      return fetched;
    });

    await runWithStorage(defaultDB().settings, { now: () => now, storage, fetchSafe });

    expect(values.get(KEY)).toBe(String(now));
    expect(events.indexOf('set')).toBeLessThan(events.indexOf('fetch'));
    expect(fetchSafe).toHaveBeenCalledTimes(1);
  });

  it('prevents another attempt after the module is reinitialized', async () => {
    const now = 3_000_000;
    const { storage, values } = memoryStorage();
    const firstFetch = jest.fn(async () => fetched);
    await runWithStorage(defaultDB().settings, { now: () => now, storage, fetchSafe: firstFetch });
    expect(values.get(KEY)).toBe(String(now));

    jest.resetModules();
    const reloaded = await import('../rates-auto');
    const secondFetch = jest.fn(async () => fetched);
    await reloaded.maybeAutoRefreshRates(defaultDB().settings, {
      now: () => now + 1_000,
      storage,
      fetchSafe: secondFetch,
    } as never);

    expect(firstFetch).toHaveBeenCalledTimes(1);
    expect(secondFetch).not.toHaveBeenCalled();
  });

  it('allows a new attempt exactly at the 30-minute boundary', async () => {
    const now = 4_000_000;
    const { storage } = memoryStorage({ [KEY]: String(now) });
    const fetchSafe = jest.fn(async () => fetched);

    await runWithStorage(defaultDB().settings, { now: () => now + TTL - 1, storage, fetchSafe });
    expect(fetchSafe).not.toHaveBeenCalled();
    ratesAuto.__resetAutoRatesLockForTests();
    await runWithStorage(defaultDB().settings, { now: () => now + TTL, storage, fetchSafe });
    expect(fetchSafe).toHaveBeenCalledTimes(1);
  });

  it('fails closed when reading the persisted timestamp fails', async () => {
    const storage: AttemptStorage = {
      getItem: jest.fn(async () => {
        throw new Error('storage unavailable');
      }),
      setItem: jest.fn(async () => undefined),
    };
    const fetchSafe = jest.fn(async () => fetched);

    await runWithStorage(defaultDB().settings, { now: () => 5_000_000, storage, fetchSafe });

    expect(fetchSafe).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('fails closed when persisting the timestamp fails', async () => {
    const storage: AttemptStorage = {
      getItem: jest.fn(async () => null),
      setItem: jest.fn(async () => {
        throw new Error('storage unavailable');
      }),
    };
    const fetchSafe = jest.fn(async () => fetched);

    await runWithStorage(defaultDB().settings, { now: () => 6_000_000, storage, fetchSafe });

    expect(fetchSafe).not.toHaveBeenCalled();
    expect(storage.setItem).toHaveBeenCalledWith(KEY, '6000000');
  });

  it('keeps the persisted attempt after a network failure', async () => {
    const now = 7_000_000;
    const { storage, values } = memoryStorage();
    const fetchSafe = jest.fn(async () => {
      throw new Error('cors');
    });

    await expect(runWithStorage(defaultDB().settings, { now: () => now, storage, fetchSafe })).resolves.toBeNull();
    expect(values.get(KEY)).toBe(String(now));
    ratesAuto.__resetAutoRatesLockForTests();
    await runWithStorage(defaultDB().settings, { now: () => now + 1_000, storage, fetchSafe });
    expect(fetchSafe).toHaveBeenCalledTimes(1);
  });

  it('routes RateCard automatic refresh through the coordinator and retains manual refresh', () => {
    const rateCard = fs.readFileSync(path.join(ROOT, 'src/components/RateCard.tsx'), 'utf8');
    expect(rateCard).toContain('maybeAutoRefreshRates(db.settings)');
    expect(rateCard).not.toContain('AUTOFETCH_KEY');
    expect(rateCard).not.toContain('AsyncStorage.getItem');
    expect(rateCard).toContain('const refreshNow = async ()');
    expect(rateCard).toContain('onPress={() => void refreshNow()}');
  });
});
