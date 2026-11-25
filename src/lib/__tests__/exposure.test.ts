import { __reset } from '../../__mocks__/async-storage';
import { currencyExposure, fxSensitivity } from '../exposure';
import { defaultDB } from '../storage';

beforeEach(() => __reset());

describe('currencyExposure', () => {
  it('computes shares that sum to 1 across currencies', () => {
    const db = defaultDB();
    db.accounts = [
      { id: 'a1', name: 'نقد', kind: 'cash', currency: 'SYP', opening: 1000000 },
      { id: 'a2', name: 'دولار', kind: 'cash', currency: 'USD', opening: 100 * 100 }, // 100 دولار
    ];
    const { rows, totalSypMinor } = currencyExposure(db);
    const usdBuy = db.settings.rates.USD?.parallel.buy ?? 0;
    expect(totalSypMinor).toBe(1000000 + 100 * 100 * usdBuy);
    const sum = rows.reduce((s, r) => s + r.share, 0);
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
    db.accounts = [{ id: 'a1', name: 'دولار', kind: 'cash', currency: 'USD', opening: 200 * 100 }];
    const base = currencyExposure(db).totalSypMinor;
    const { up, down } = fxSensitivity(db, 'USD', 0.1);
    expect(up).toBe(Math.round(base * 0.1));
    expect(down).toBe(-Math.round(base * 0.1));
  });
});
