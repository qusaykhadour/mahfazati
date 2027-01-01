// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { yearSummaries } from '../analytics';
import { debtPersonHtml, monthlyReport, monthlyReportHtml, monthlyStatementHtml, multiTxHtml } from '../export';
import { convertBigMinor } from '../money';
import { budgetRows, categorySpendInMonth, monthTotals, monthlySeries, periodTotals, summarizeWealth, txSypMinor } from '../selectors';
import { defaultDB } from '../storage';
import type { Tx } from '../types';

const month = '2027-01';
const usd: Tx = {
  id: 'usd', kind: 'expense', currency: 'USD', amount: 1000, accountId: 'cash',
  categoryId: 'food', date: `${month}-12`,
};
const local: Tx = { ...usd, id: 'local', currency: 'SYP', amount: 2500 };
const unavailable = 'غير متوفر — ينقصه سعر الصرف';
const partial = 'إجمالي جزئي — ينقصه سعر الصرف';

function ledger(...txs: Tx[]) {
  const db = defaultDB();
  db.settings = { ...db.settings, rates: {}, hideAmounts: false };
  db.accounts = [{ id: 'cash', name: 'Cash', currency: 'USD', opening: 0, kind: 'cash' }];
  db.budgets = [{ id: 'food', categoryId: 'food', capMinor: 5000, month }];
  db.txs = txs;
  return db;
}

describe('audit 2A: missing rates are not zero', () => {
  it('keeps an unpriced 10 USD expense out of numeric expense and net totals', () => {
    const db = ledger(usd);
    expect(periodTotals(db.txs, db.settings)).toMatchObject({ income: 0, expense: null, net: null, missingCurrencies: ['USD'] });
    expect(monthTotals(db, month)).toMatchObject({ income: 0, expense: null });
    expect(txSypMinor(usd, db.settings)).toBeNull();
  });

  it('carries missing-rate state through the monthly line and annual report', () => {
    const db = ledger(usd);
    const series = monthlySeries(db, 1, new Date(2027, 0, 15, 12));
    expect(series[0]).toMatchObject({
      incomeMinor: 0,
      expenseMinor: null,
      expenseStatus: 'unavailable',
      missingCurrencies: ['USD'],
    });

    expect(yearSummaries(db)[0]).toMatchObject({
      year: 2027,
      incomeSypMinor: 0,
      expenseSypMinor: null,
      netSypMinor: null,
      expenseStatus: 'unavailable',
      netStatus: 'unavailable',
      missingCurrencies: ['USD'],
    });
  });

  it('keeps priced subtotals and missing currencies scoped to the right month and year', () => {
    const db = ledger(usd, local, { ...local, id: 'income', kind: 'income' },
      { ...usd, id: 'other', currency: 'EUR' }, { ...usd, id: 'duplicate' },
      { ...usd, id: 'transfer', kind: 'transfer', currency: 'TRY' },
      { ...usd, id: 'prior', date: '2026-12-05', appliedRate: { buy: 250, sell: 255, market: 'parallel', at: usd.date } });
    const [prior, current] = monthlySeries(db, 2, new Date(2027, 0, 15, 12));
    expect(prior).toEqual({ month: '2026-12', incomeMinor: 0, expenseMinor: 2500 });
    expect(current).toMatchObject({ incomeMinor: 2500, expenseMinor: 2500, incomeStatus: 'complete', expenseStatus: 'partial' });
    const [year, previous] = yearSummaries(db);
    expect(year).toMatchObject({ year: 2027, txCount: 6, incomeSypMinor: 2500, expenseSypMinor: 2500,
      netSypMinor: 0, incomeStatus: 'complete', expenseStatus: 'partial', netStatus: 'partial' });
    expect(year.missingCurrencies?.slice().sort()).toEqual(['EUR', 'USD']);
    expect(current.missingCurrencies).toEqual(year.missingCurrencies);
    expect(previous).toMatchObject({ year: 2026, expenseSypMinor: 2500, netSypMinor: -2500, txCount: 1 });
  });

  it('does not report a safe budget, zero usage or the full cap remaining', () => {
    const db = ledger(usd);
    expect(budgetRows(db, month)[0]).toMatchObject({
      spentMinor: null, remainingMinor: null, ratio: null, overMinor: null, level: 'unavailable', missingCurrencies: ['USD'],
    });
    expect(categorySpendInMonth(db, 'food', month)).toBeNull();
  });

  it('marks only the actual split categories, not the parent or a different month', () => {
    const db = ledger({ ...usd, categoryId: 'other', splits: [
      { id: '1', categoryId: 'food', amount: 400 }, { id: '2', categoryId: 'travel', amount: 600 },
    ] }, { ...usd, id: 'older', categoryId: 'other', date: '2026-12-30' });
    for (const id of ['travel', 'other']) db.budgets.push({ ...db.budgets[0], id, categoryId: id });
    expect(budgetRows(db, month).map(row => row.spentMinor)).toEqual([null, null, 0]);
  });

  it('keeps the original amount and marks both the row equivalent and selected total unavailable', () => {
    const db = ledger(usd);
    const selection = multiTxHtml(db, db.txs, { locale: 'en' });
    expect(selection.totalSypMinor).toBeNull();
    expect(selection.html).toContain('10.00 $');
    expect(selection.html.match(/Unavailable — missing exchange rate/g)).toHaveLength(2);
  });

  it('marks expense and net unavailable in both monthly statements, without hiding the original', () => {
    const db = ledger(usd);
    expect(monthlyReport(db, month)).toMatchObject({ incomeSypMinor: 0, expenseSypMinor: null, netSypMinor: null, txCount: 1 });
    for (const html of [monthlyStatementHtml(db, month), monthlyReportHtml(db, month)]) {
      expect(html.split(unavailable)).toHaveLength(3);
      expect(html).toContain('10.00 $');
    }
  });

  it('labels the known subtotal, without inventing a remaining budget', () => {
    const db = ledger(usd, local);
    expect(periodTotals(db.txs, db.settings)).toMatchObject({ expense: 2500, net: -2500, isPartialTotal: true });
    expect(budgetRows(db, month)[0]).toMatchObject({ spentMinor: 2500, isPartialTotal: true, remainingMinor: null });
    expect(categorySpendInMonth(db, 'food', month)).toBeNull();
    expect(monthlyReport(db, month)).toMatchObject({ expenseSypMinor: 2500, netSypMinor: -2500, isPartialTotal: true });
    const result = multiTxHtml(db, db.txs);
    expect(result).toMatchObject({ totalSypMinor: 2500, isPartialTotal: true });
    for (const html of [result.html, monthlyReportHtml(db, month), monthlyStatementHtml(db, month)]) {
      expect(html).toContain(partial);
      expect(html).toContain('2,500');
    }
  });

  it('keeps real zeros, empty totals and a paid-off foreign balance numeric', () => {
    const db = ledger({ ...usd, amount: 0 });
    expect(convertBigMinor(0n, 'USD', 'SYP', db.settings)).toBe(0n);
    expect(summarizeWealth(db)).toMatchObject({ primaryMinor: 0, missingCurrencies: [] });
    expect(periodTotals(db.txs, db.settings)).toMatchObject({ income: 0, expense: 0, net: 0 });
    expect(budgetRows(db, month)[0]).toMatchObject({ spentMinor: 0, remainingMinor: 5000, ratio: 0, level: 'safe' });
    expect(monthlyReport(db, month).expenseSypMinor).toBe(0);
    expect(multiTxHtml(db, db.txs).totalSypMinor).toBe(0);
    expect(monthlyStatementHtml(db, month)).not.toContain(unavailable);
    expect(periodTotals([], db.settings)).toEqual({ income: 0, expense: 0, net: 0 });
  });

  it('respects frozen prices, including real net zero, and excludes internal transfers', () => {
    const db = ledger({ ...usd, appliedRate: { buy: 250, sell: 255, market: 'parallel', at: usd.date } },
      { ...local, kind: 'income' }, { ...usd, id: 'transfer', kind: 'transfer' });
    expect(periodTotals(db.txs, db.settings)).toEqual({ income: 2500, expense: 2500, net: 0 });
    expect(budgetRows(db, month)[0].spentMinor).toBe(2500);
    expect(monthlyReport(db, month)).toMatchObject({ netSypMinor: 0, txCount: 3 });
    expect(monthlyStatementHtml(db, month)).not.toContain(unavailable);
  });

  it('distinguishes unpriced debt from a fully paid balance in the exported statement', () => {
    const db = ledger();
    db.debts = [{ id: 'd', direction: 'owed', person: 'Test', amount: 1000, paid: 0, currency: 'USD', date: usd.date }];
    expect(debtPersonHtml(db, 'Test')).toContain(`<b>${unavailable}</b>`);
    db.debts[0].paid = 1000;
    expect(debtPersonHtml(db, 'Test')).toContain('<b>0 ل.س</b>');
  });

  it('masks originals, partial subtotals and missing-rate hints when hidden', () => {
    const db = ledger(usd, local);
    db.settings.hideAmounts = true;
    for (const html of [multiTxHtml(db, db.txs).html, monthlyStatementHtml(db, month), monthlyReportHtml(db, month)]) {
      expect(html).toContain('••••');
      expect(html).not.toMatch(/10\.00 \$|2,500|ينقصه سعر الصرف/);
    }
  });
});
