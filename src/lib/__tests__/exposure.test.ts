import { __reset } from '../../__mocks__/async-storage';
import { currencyExposure, fxSensitivity } from '../exposure';
import { defaultDB } from '../storage';

beforeEach(() => __reset());

describe('currencyExposure', () => {
  it('computes shares that sum to 1 across currencies', () => {
    const db = defaultDB();
    db.settings.rates.USD = {
      parallel: { buy: 15000, sell: 15200, manual: true },
      official: { buy: 13000, sell: 13200, manual: true },
    };
    db.accounts = [
      { id: 'a1', name: 'نقد', kind: 'cash', currency: 'SYP', opening: 1000000 },
      { id: 'a2', name: 'دولار', kind: 'cash', currency: 'USD', opening: 100 * 100 }, // 100 دولار
    ];
    const { rows, totalSypMinor } = currencyExposure(db);
    const usdBuy = db.settings.rates.USD?.parallel.buy ?? 0;
    expect(totalSypMinor).toBe(1000000 + 100 * usdBuy);
    const sum = rows.reduce((s, r) => {
      if (r.share === null) throw new Error('Expected a priced share');
      return s + r.share;
    }, 0);
    expect(sum).toBeCloseTo(1);
  });

  it('ignores archived accounts', () => {
    const db = defaultDB();
    db.accounts = [
      { id: 'a1', name: 'نقد', kind: 'cash', currency: 'SYP', opening: 1000000 },
      { id: 'a2', name: 'قديم', kind: 'cash', currency: 'USD', opening: 999999, archived: true },
    ];
    const { rows } = currencyExposure(db);
    expect(rows.map((r) => r.currency)).toEqual(['SYP']);
    expect(rows[0].share).toBeCloseTo(1);
  });

  it('fxSensitivity is symmetric ±10%', () => {
    const db = defaultDB();
    db.settings.rates.USD = {
      parallel: { buy: 15000, sell: 15200, manual: true },
      official: { buy: 13000, sell: 13200, manual: true },
    };
    db.accounts = [{ id: 'a1', name: 'دولار', kind: 'cash', currency: 'USD', opening: 200 * 100 }];
    const base = currencyExposure(db).totalSypMinor;
    if (base === null) throw new Error('Expected a priced balance');
    const { up, down } = fxSensitivity(db, 'USD', 0.1);
    expect(up).toBe(Math.round(base * 0.1));
    expect(down).toBe(-Math.round(base * 0.1));
  });

  it('uses current balances including transfers instead of opening amounts', () => {
    const db = defaultDB();
    db.settings.rates.USD = {
      parallel: { buy: 15000, sell: 15200, manual: true },
      official: { buy: 13000, sell: 13200, manual: true },
    };
    db.accounts = [
      { id: 'source', name: 'مصدر', kind: 'cash', currency: 'USD', opening: 10000 },
      { id: 'target', name: 'وجهة', kind: 'cash', currency: 'USD', opening: 0 },
    ];
    db.txs = [
      { id: 'income', kind: 'income', amount: 5000, currency: 'USD', accountId: 'source', date: '2026-11-01' },
      {
        id: 'transfer',
        kind: 'transfer',
        amount: 2500,
        currency: 'USD',
        accountId: 'source',
        toAccountId: 'target',
        toAmount: 2400,
        date: '2026-11-02',
      },
    ];

    const { rows, totalSypMinor } = currencyExposure(db);
    expect(rows[0].balanceMinor).toBe(14900);
    expect(totalSypMinor).toBe(149 * 15000);
    expect(fxSensitivity(db, 'USD').up).toBe(Math.round(149 * 15000 * 0.1));
  });
});
