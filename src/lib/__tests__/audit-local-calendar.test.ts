/** @jest-environment ./src/lib/__tests__/calendar-environment.cjs */
// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { yearSummaries } from '../analytics';
import { buildCandidates, guessColumnMap, parseCsv } from '../csv-import';
import { localDayKey, localMonthKey, toDateTimeISO } from '../date-time';
import {
  accountStatementHtml, monthlyReport, monthlyReportHtml, monthlyStatementHtml,
  multiTxHtml, singleTxHtml, txsToCsv,
} from '../export';
import { monthlyCompare } from '../monthly-compare';
import { planNotifications } from '../notifications';
import { recurringDue } from '../recurring';
import {
  dayKey, expensePieSlices, monthKey, monthlySeries, monthTotalsWithPricing, periodTotals,
} from '../selectors';
import { defaultDB } from '../storage';
import { filterTxs, matchesText } from '../tx-filter';
import { groupTxsByDay } from '../tx-groups';
import type { Tx } from '../types';

const instant = '2026-12-31T22:30:00.000Z';
declare function setDeviceTimeZone(zone: string): void;

const expense: Tx = Object.freeze({
  id: 'night', kind: 'expense', accountId: 'acc-cash', categoryId: 'cat-food',
  amount: 5000, currency: 'SYP', date: instant, note: 'midnight-coffee',
});

function ledger(tx = expense) {
  return { ...defaultDB(), txs: [tx] };
}

describe('Asia/Damascus · local New Year', () => {
  beforeEach(() => setDeviceTimeZone('Asia/Damascus'));

  it('keeps the stored instant and uses the local calendar for both keys', () => {
    expect(toDateTimeISO({ year: 2027, month: 1, day: 1, hour: 1, minute: 30 })).toBe(instant);
    expect(localDayKey(instant)).toBe('2027-01-01');
    expect(localMonthKey(new Date(instant))).toBe('2027-01');
    expect(localDayKey('2026-12-31T20:59:59.999Z')).toBe('2026-12-31');
    expect(localDayKey('2026-12-31T21:00:00.000Z')).toBe('2027-01-01');
    expect(localMonthKey('2027-01-01T01:30:00+03:00')).toBe('2027-01');
  });

  it('puts the expense in the local day group and January summary only', () => {
    const db = ledger();
    const now = new Date(instant);
    expect(dayKey(expense.date)).toBe('2027-01-01');
    expect(monthKey(now)).toBe('2027-01');
    expect(groupTxsByDay(db.txs, 'ar', now)).toEqual([
      { day: '2027-01-01', label: 'حركات اليوم', txs: [expense] },
    ]);
    expect(monthTotalsWithPricing(db, '2027-01').expense).toBe(5000);
    expect(monthTotalsWithPricing(db, '2026-12').expense).toBe(0);
    expect(yearSummaries(db)).toMatchObject([{ year: 2027, expenseSypMinor: 5000 }]);
  });

  it('filters and searches the displayed date, not the UTC prefix', () => {
    const db = ledger();
    const now = new Date(instant);
    const yesterday = { ...expense, id: 'prev', date: '2026-12-31T20:59:59.999Z' };
    for (const range of ['today', 'month'] as const) {
      const rows = filterTxs([yesterday, expense], { range }, db, now);
      expect(rows).toEqual([expense]);
      expect(periodTotals(rows, db.settings)?.expense).toBe(5000);
    }
    expect(filterTxs(db.txs, { from: '2027-01-01', to: '2027-01-01' }, db)).toEqual([expense]);
    expect(filterTxs(db.txs, { to: '2026-12-31' }, db)).toEqual([]);
    expect(matchesText(expense, '٢٠٢٧-٠١-٠١', db)).toBe(true);
    expect(matchesText(expense, '2026-12-31', db)).toBe(false);
  });

  it('compares January against December without shifting the transaction', () => {
    const comparison = monthlyCompare(ledger(), '2027-01');
    expect(comparison.current).toMatchObject({ month: '2027-01', expenseMinor: 5000, netMinor: -5000 });
    expect(comparison.previous).toMatchObject({ month: '2026-12', expenseMinor: 0 });
    expect(comparison.categories).toMatchObject([{ currentMinor: 5000, previousMinor: 0 }]);
  });

  it('agrees on the line and pie charts across the year boundary', () => {
    const db = ledger();
    expect(monthlySeries(db, 2, new Date(instant))).toEqual([
      { month: '2026-12', incomeMinor: 0, expenseMinor: 0 },
      { month: '2027-01', incomeMinor: 0, expenseMinor: 5000 },
    ]);
    expect(expensePieSlices(db, '2027-01')).toMatchObject([{ categoryId: 'cat-food', total: 5000 }]);
    expect(expensePieSlices(db, '2026-12')).toEqual([]);
  });

  it('does not treat a Damascus January execution as due twice because of its UTC prefix', () => {
    const db = ledger();
    db.recurring = [{
      id: 'rent', kind: 'expense', name: 'إيجار', amount: 5000, currency: 'SYP', accountId: 'acc-cash',
      dayOfMonth: 1, lastRun: instant,
    }];

    const now = new Date('2027-01-01T01:30:00+03:00');
    expect(recurringDue(db, now)).toEqual([]);
    expect(planNotifications(db, now)).toEqual([]);
    expect(recurringDue(db, new Date(2027, 1, 1))).toMatchObject([{ id: 'rent' }]);
  });

  it('includes both the amount and the row in January exports only', () => {
    const db = ledger();
    expect(monthlyReport(db, '2027-01')).toMatchObject({ expenseSypMinor: 5000, netSypMinor: -5000, txCount: 1 });
    expect(monthlyReport(db, '2026-12')).toMatchObject({ expenseSypMinor: 0, txCount: 0 });
    for (const render of [monthlyReportHtml, monthlyStatementHtml]) {
      const january = render(db, '2027-01');
      expect(january).toContain('<td>2027-01-01</td>');
      expect(january).toContain('midnight-coffee');
      expect(january).toContain('5,000');
      expect(render(db, '2026-12')).not.toContain('midnight-coffee');
    }
  });

  it('uses the same calendar for CSV, receipts and statement periods', () => {
    const db = ledger();
    expect(txsToCsv(db, db.txs)).toContain('"2027-01-01","expense","5000","SYP"');
    expect(singleTxHtml(db, expense.id)).toContain('<td class="v">2027-01-01</td>');
    expect(accountStatementHtml(db, expense.accountId)).toContain('<td>2027-01-01</td>');
    expect(multiTxHtml(db, db.txs).html).toContain('2027-01-01 → 2027-01-01');
    expect(expense.date).toBe(instant);
  });

  it('recognizes the local CSV row as the same expense on re-import', () => {
    const db = ledger();
    const parsed = parseCsv(txsToCsv(db, db.txs));
    expect(parsed.rows[0][0]).toBe('2027-01-01');
    const rows = buildCandidates(parsed, guessColumnMap(parsed.header)!, { ...db, locale: 'ar' });
    expect(rows).toMatchObject([{ ok: true, duplicate: true }]);
  });
});

describe('America/Los_Angeles · west of UTC', () => {
  beforeEach(() => setDeviceTimeZone('America/Los_Angeles'));

  it('still allows January after a December execution with a January UTC prefix', () => {
    const db = ledger();
    db.recurring = [{
      id: 'rent', kind: 'expense', name: 'Rent', amount: 5000, currency: 'SYP', accountId: 'acc-cash',
      dayOfMonth: 1, lastRun: '2027-01-01T01:30:00.000Z',
    }];
    expect(recurringDue(db, new Date(2027, 0, 1, 9))).toMatchObject([{ id: 'rent' }]);
  });

  it('can move an instant back a year without moving a date-only value', () => {
    const stamp = '2027-01-01T01:30:00.000Z';
    expect(localDayKey(stamp)).toBe('2026-12-31');
    expect(localMonthKey(stamp)).toBe('2026-12');
    expect(localDayKey('2027-01-01')).toBe('2027-01-01');
    expect(localMonthKey('2027-01-01')).toBe('2027-01');
    const db = ledger({ ...expense, date: '2027-01-01' });
    expect(monthTotalsWithPricing(db, '2027-01').expense).toBe(5000);
    expect(yearSummaries(db)[0].year).toBe(2027);
  });

  it('preserves the day of a CSV export when importing it into an empty ledger', () => {
    const db = ledger({ ...expense, date: '2027-01-01T01:30:00.000Z' });
    const parsed = parseCsv(txsToCsv(db, db.txs));
    expect(parsed.rows[0][0]).toBe('2026-12-31');
    const map = guessColumnMap(parsed.header)!;
    const [row] = buildCandidates(parsed, map, { ...db, txs: [], locale: 'en' });
    expect(localDayKey(row.date!)).toBe('2026-12-31');
    const imported = { ...expense, date: row.date! };
    expect(buildCandidates(parsed, map, { ...db, txs: [imported], locale: 'en' })[0].duplicate).toBe(true);
  });
});

it('does not assign invalid dates to a real day or month', () => {
  for (const value of ['', 'not-a-date', '2027-02-29', new Date(NaN)]) {
    expect(localDayKey(value)).toBe('');
    expect(localMonthKey(value)).toBe('');
  }
});
