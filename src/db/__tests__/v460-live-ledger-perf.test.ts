// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import type { DB, Tx } from '../../lib/types';
import { deriveSpaceKeys } from '../sqlite-crypto';
import { createFakeSqlite } from './fake-sqlite';
import {
  __resetLiveLedgerForTests,
  __setLiveLedgerHandleForTests,
  commitLiveLedger,
  migrateLiveLedger,
  readLiveLedger,
} from '../live-ledger';

const SPACE = 'p-perf';
const NOW = 1_780_000_000_000;
const resolveKeys = async (spaceId: string) =>
  deriveSpaceKeys(spaceId, '1'.repeat(64), '2'.repeat(64));
const clock = (): number => NOW;

function perfSource(count: number): DB {
  const accounts = [
    { id: 'acc-syp', name: 'SYP', kind: 'cash' as const, currency: 'SYP' as const, opening: 10_000_000 },
    { id: 'acc-usd', name: 'USD', kind: 'cash' as const, currency: 'USD' as const, opening: 1_000 },
    { id: 'acc-eur', name: 'EUR', kind: 'bank' as const, currency: 'EUR' as const, opening: 1_000 },
    { id: 'acc-try', name: 'TRY', kind: 'wallet' as const, currency: 'TRY' as const, opening: 1_000 },
    { id: 'acc-cny', name: 'CNY', kind: 'cash' as const, currency: 'CNY' as const, opening: 0 },
  ];
  const categories = [
    { id: 'cat-food', name: 'طعام', kind: 'expense' as const, color: '#F97316', emoji: '🍽️' },
    { id: 'cat-salary', name: 'راتب', kind: 'income' as const, color: '#16A34A', emoji: '💼' },
  ];
  const base = Date.UTC(2016, 0, 1, 9, 0, 0);
  const txs: Tx[] = [];
  for (let index = 0; index < count; index += 1) {
    // 10 سنوات: حركة كل ~3 ساعات لتفريق التواريخ
    const date = new Date(base + Math.floor((index / count) * 10 * 365 * 24 * 3600 * 1000)).toISOString();
    if (index % 17 === 0) {
      txs.push({
        id: `tx-${index}`,
        kind: 'transfer',
        amount: 100 + (index % 50),
        currency: 'SYP',
        accountId: 'acc-syp',
        toAccountId: 'acc-usd',
        toAmount: 10 + (index % 5),
        date,
        note: index % 3 === 0 ? 'تحويل ادخار' : undefined,
      });
      continue;
    }
    const account = accounts[index % accounts.length];
    const currency = account.currency;
    const income = index % 7 === 0;
    txs.push({
      id: `tx-${index}`,
      kind: income ? 'income' : 'expense',
      amount: 50 + (index % 990),
      currency,
      accountId: account.id,
      categoryId: income ? 'cat-salary' : 'cat-food',
      date,
      note: index % 11 === 0 ? 'ملاحظة عربية للبحث' : undefined,
      ...(index % 23 === 0
        ? {
            splits: [
              { id: `sp-${index}-a`, categoryId: 'cat-food', amount: 20 },
              { id: `sp-${index}-b`, categoryId: 'cat-food', amount: 30 },
            ],
          }
        : {}),
    });
  }
  return {
    version: 2,
    accounts,
    categories,
    txs,
    debts: [],
    goals: [],
    budgets: [],
    recurring: [],
    rateHistory: [],
    settings: {
      theme: 'dark',
      baseCurrency: 'SYP',
      preferredMarket: 'parallel',
      rates: {
        SYP: {
          parallel: { buy: 1, sell: 1, manual: true },
          official: { buy: 1, sell: 1, manual: true },
        },
      },
    },
  };
}

function p95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(0.95 * sorted.length) - 1];
}

describe('v4.6.0 / M3 — row-level ledger performance', () => {
  jest.setTimeout(120_000);

  it('commits one movement in constant row work and keeps in-process p95 far under 500ms at 2,000 rows', async () => {
    const fake = createFakeSqlite();
    __resetLiveLedgerForTests();
    __setLiveLedgerHandleForTests(fake);
    const source = perfSource(2_000);
    const migrated = await migrateLiveLedger({
      spaceId: SPACE,
      source,
      resolveKeys,
      now: clock,
      batchSize: 500,
      writeEmergencyBackup: async () => 'perf-backup',
    });
    expect(migrated.ok).toBe(true);
    expect(migrated.verify?.ok).toBe(true);
    expect(migrated.batches).toBe(4);

    let db = (await readLiveLedger(SPACE, { resolveKeys, now: clock }))!;
    expect(db.txs).toHaveLength(2_000);

    const samples: number[] = [];
    const writeDeltas: number[] = [];
    for (let round = 0; round < 30; round += 1) {
      const tx: Tx = {
        id: `perf-new-${round}`,
        kind: 'expense',
        amount: 100 + round,
        currency: 'SYP',
        accountId: 'acc-syp',
        categoryId: 'cat-food',
        date: new Date(Date.UTC(2026, 2, 1, 10, round)).toISOString(),
        note: 'حفظ صفّي',
        ...(round % 3 === 0
          ? {
              splits: [
                { id: `perf-sp-${round}-a`, categoryId: 'cat-food', amount: 50 },
                { id: `perf-sp-${round}-b`, categoryId: 'cat-food', amount: 50 + round },
              ],
            }
          : {}),
      };
      const before = fake.stats.writes;
      const started = performance.now();
      const next: DB = { ...db, txs: [tx, ...db.txs] };
      await commitLiveLedger(SPACE, next, { resolveKeys, now: clock });
      samples.push(performance.now() - started);
      writeDeltas.push(fake.stats.writes - before);
      db = next;
    }

    // العمل الصفّي لا ينمو مع الدفتر: صف واحد + تقسيماته + تحديث المراجعة فقط
    expect(Math.max(...writeDeltas)).toBeLessThanOrEqual(8);
    // والزمن في بيئة الاختبار (بلا جهاز) يبقى دون هدف §1 بفارق واضح
    expect(p95(samples)).toBeLessThan(500);
    if (process.env.LIVE_LEDGER_PERF_REPORT === '1') {
      console.log(
        `[M3 row-level] rows=2000 commits=30 p50=${[...samples].sort((a, b) => a - b)[14].toFixed(1)}ms ` +
          `p95=${p95(samples).toFixed(1)}ms maxWrites=${Math.max(...writeDeltas)}`
      );
    }

    const loaded = await readLiveLedger(SPACE, { resolveKeys, now: clock });
    expect(loaded!.txs).toHaveLength(2_030);
    expect(loaded!.txs[0].id).toBe('perf-new-29');
    expect(fake.count('transactions')).toBe(2_030);
    expect(fake.count('transaction_splits')).toBeGreaterThan(0);
    __setLiveLedgerHandleForTests(null);
  });

  it('splits a large migration into 500-row batches independent of the row-count boundaries', async () => {
    const fake = createFakeSqlite();
    __resetLiveLedgerForTests();
    __setLiveLedgerHandleForTests(fake);
    const source = perfSource(1_001);
    const report = await migrateLiveLedger({
      spaceId: SPACE,
      source,
      resolveKeys,
      now: clock,
      batchSize: 500,
      writeEmergencyBackup: async () => 'perf-backup',
    });
    expect(report.ok).toBe(true);
    expect(report.batches).toBe(3); // 500 + 500 + 1
    expect(report.verify?.ok).toBe(true);
    expect(fake.count('transactions')).toBe(1_001);
    __setLiveLedgerHandleForTests(null);
  });
});
