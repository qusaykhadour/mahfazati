import { __reset } from '../../__mocks__/async-storage';
import { txsToCsv, monthlyReport, monthlyReportHtml, accountStatementHtml } from '../export';
import { defaultDB } from '../storage';
import type { Tx } from '../types';

function tx(partial: Partial<Tx>): Tx {
  return {
    id: 't1', kind: 'expense', amount: 250000, currency: 'SYP',
    accountId: 'acc-cash', date: '2026-11-08', note: 'قهوة', ...partial,
  } as Tx;
}

beforeEach(() => __reset());

describe('export', () => {
  it('CSV: header + one row per tx, quoted notes with commas survive', () => {
    const db = defaultDB();
    db.txs = [tx({}), tx({ id: 't2', note: 'سوق, خضرة' })];
    const csv = txsToCsv(db, db.txs);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.replace(/^\uFEFF/, '').split('\r\n');
    expect(lines[0]).toBe('date,kind,amount,currency,account,category,note');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toMatch(/2,?500|250,000/); // بالعملة الأصلية (SYP بلا كسور: 250,000)
    expect(lines[2]).toContain('"سوق, خضرة"');
  });

  it('monthlyReport sums income, expense and net for the month only', () => {
    const db = defaultDB();
    db.txs = [
      tx({ kind: 'income', amount: 400000 }),
      tx({ kind: 'expense', amount: 250000 }),
      tx({ kind: 'expense', amount: 100000, date: '2026-10-02' }),
    ];
    const r = monthlyReport(db, '2026-11');
    expect(r.incomeSypMinor).toBe(400000);
    expect(r.expenseSypMinor).toBe(250000);
    expect(r.netSypMinor).toBe(150000);
    expect(r.txCount).toBe(2);
  });

  it('report HTML is RTL and contains the money figures', () => {
    const db = defaultDB();
    db.txs = [tx({})];
    const html = monthlyReportHtml(db, '2026-11');
    expect(html).toContain('dir="rtl"');
    expect(html).toMatch(/250,000/);
  });

  it('statement HTML shows balance including opening', () => {
    const db = defaultDB();
    db.txs = [tx({ kind: 'income', amount: 50000 })];
    const html = accountStatementHtml(db, 'acc-cash');
    expect(html).toContain('كشف حساب');
    expect(html).toContain('50,000'); // opening 0 + 50000 فلس
  });
});
