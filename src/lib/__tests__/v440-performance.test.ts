// Copyright © 2026 Qusay Khadour. All Rights Reserved.

import { performance } from 'node:perf_hooks';
import { defaultDB, setProfileScope } from '../storage';
import { paginateTxs } from '../analytics';
import { budgetRows, monthTotals, sumAccountsIn } from '../selectors';
import { filterTxs } from '../tx-filter';
import { groupTxsByDay, txRenderBlocks, INITIAL_TX_BLOCKS, TX_BLOCK_ROWS } from '../tx-groups';
import { bindWallet, searchIndex } from '../wallet-runtime';
import { switchActiveSpace, __resetSessionRecordCachesForTests } from '../../cache/sessionRecordCache';

test('100k ledger: balances, monthly budgets, session search and bounded pages', () => {
  const ms: Record<string, number> = {};
  const heapMiB: Record<string, number> = {};
  let peakRSS = 0;
  function sample(name: string) {
    const { heapUsed, rss } = process.memoryUsage();
    heapMiB[name] = +(heapUsed / 1048576).toFixed(2);
    peakRSS = Math.max(peakRSS, rss);
  }
  function measure<T>(name: string, operation: () => T): T {
    const start = performance.now();
    const result = operation();
    ms[name] = +(performance.now() - start).toFixed(2);
    sample(name);
    return result;
  }
  const db = defaultDB();
  const month = '2026-03';
  const space = 'test-perf';
  global.gc?.();
  sample('start');
  db.accounts = Array.from({length: 100}, (_, i) => ({
    id: 'a' + i, currency: 'SYP', name: 'Wallet ' + i, kind: 'cash', opening: 100000,
  }));
  db.categories = Array.from({length: 32}, (_, i) => ({
    ...db.categories[0], id: 'c' + i, name: 'تصنيف ' + i, kind: 'expense',
  }));
  db.budgets = db.categories.map(({id}) => ({ id, categoryId: id, month, capMinor: 500000 }));
  db.txs = Array.from({ length: 100000 }, (_, i) => ({
    id: 't' + i, kind: 'expense', amount: 25, currency: 'SYP',
    accountId: 'a' + i % 100, categoryId: 'c' + i % 32,
    date: month + '-' + String(1 + i % 28).padStart(2, '0') + 'T12:00:00Z',
    note: i % 10 === 0 ? 'مُشتريات' : 'daily',
  }));
  setProfileScope(space);
  const release = bindWallet(db, space, 'test');
  const cache = switchActiveSpace(space);
  try {
    global.gc?.();
    sample('fixture');
    expect(measure('wealth', () => sumAccountsIn(db, 'SYP'))).toBe(7500000);
    expect(measure('month', () => monthTotals(db, month))).toEqual({ income: 0, expense: 2500000 });
    const rows = measure('budgets', () => budgetRows(db, month));
    expect(rows).toHaveLength(32);
    expect(rows.every(row => row.spentMinor === 78125)).toBe(true);
    const ctx = { accounts: db.accounts, categories: db.categories, searchText: searchIndex(db) };
    const search = () => filterTxs(db.txs, { text: 'مشتريات wallet' }, ctx);
    expect(measure('search', search)).toHaveLength(10000);
    expect(measure('repeat', search)).toHaveLength(10000);
    expect(measure('filter', () => filterTxs(db.txs, {accountId: 'a0', categoryId: 'c0'}, ctx))).toHaveLength(125);
    const all = measure('sort', () => filterTxs(db.txs, {}, ctx));
    expect(all).toHaveLength(100000);
    const pages = measure('pages', () => [0, 50000, 99950].map(offset => {
      const page = paginateTxs(all, offset, 50);
      const groups = groupTxsByDay(page.items, 'ar');
      return { rows: groups.flatMap(group => group.txs), more: page.hasMore };
    }));
    expect(pages.map(page => page.more)).toEqual([true, true, false]);
    for (const [i, offset] of [0, 50000, 99950].entries()) {
      expect(pages[i].rows).toEqual(all.slice(offset, offset + 50));
    }
    const blocks = measure('oneDayBlocks', () => txRenderBlocks([{ day: month + '-01', label: '', txs: all }]));
    expect(blocks.every(block => block.txs.length <= TX_BLOCK_ROWS)).toBe(true);
    expect(blocks.slice(0, INITIAL_TX_BLOCKS).flatMap(block => block.txs)).toHaveLength(50);
    expect(blocks.reduce((sum, block) => sum + block.txs.length, 0)).toBe(all.length);
    expect(blocks[blocks.length - 1].txs.at(-1)).toBe(all[all.length - 1]);
    const cached = cache.size();
    expect(cached).toBe(0);
    global.gc?.();
    sample('end');
    console.log(JSON.stringify({ ms, heapMiB, sampledPeakRssMiB: +(peakRSS/1048576).toFixed(2),
      cached, gc: !!global.gc }));
  } finally {
    release();
    setProfileScope(null);
    __resetSessionRecordCachesForTests();
  }
  expect(cache.size()).toBe(0);
}, 120000);
