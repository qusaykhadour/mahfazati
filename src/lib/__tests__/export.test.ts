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
    expect(lines[1]).toContain('"250000"'); // الليرة السورية بلا كسور
    expect(lines[2]).toContain('"سوق, خضرة"');
  });

  it('CSV escapes formula-leading text values', () => {
    const db = defaultDB();
    const csv = txsToCsv(db, [tx({ note: '=1+1' })]);
    expect(csv).toContain(`"'=1+1"`);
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

  it('monthlyReport converts every currency to SYP using the configured rate', () => {
    const db = defaultDB();
    db.settings.rates.USD = {
      parallel: { buy: 15000, sell: 15200, manual: true },
      official: { buy: 13000, sell: 13200, manual: true },
    };
    db.txs = [
      tx({ kind: 'income', amount: 200, currency: 'USD' }),
      tx({ kind: 'expense', amount: 100, currency: 'USD' }),
    ];
    const report = monthlyReport(db, '2026-11');
    expect(report.incomeSypMinor).toBe(30000);
    expect(report.expenseSypMinor).toBe(15000);
    expect(report.netSypMinor).toBe(15000);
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

  it('statement includes incoming transfers, current balance, and escaped user text', () => {
    const db = defaultDB();
    db.accounts.push({
      id: 'usd-account',
      name: '<img src=x onerror=alert(1)>',
      kind: 'bank',
      currency: 'USD',
      opening: 2000,
    });
    db.txs = [
      tx({
        kind: 'transfer',
        amount: 50000,
        currency: 'SYP',
        toAccountId: 'usd-account',
        toAmount: 300,
        note: '<script>alert(1)</script>',
      }),
    ];
    const html = accountStatementHtml(db, 'usd-account');
    expect(html).toContain('تحويل وارد');
    expect(html).toContain('$');
    expect(html).toContain('&lt;img');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('23.00');
  });
});
