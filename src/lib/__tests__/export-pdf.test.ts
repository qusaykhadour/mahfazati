import { __reset } from '../../__mocks__/async-storage';
import {
  MAX_MULTI_TX,
  debtPersonHtml,
  monthlyStatementHtml,
  multiTxHtml,
  singleTxHtml,
} from '../export';
import { defaultDB } from '../storage';
import type { DB, Debt, Tx } from '../types';

/** حركة افتراضية — تُبنى منها اختبارات السندات */
function tx(partial: Partial<Tx>): Tx {
  return {
    id: 't1',
    kind: 'expense',
    amount: 250000,
    currency: 'SYP',
    accountId: 'acc-cash',
    date: '2026-11-08',
    note: 'قهوة',
    ...partial,
  } as Tx;
}

/** دين افتراضي لهذا الاسم */
function debt(partial: Partial<Debt>): Debt {
  return {
    id: 'd1',
    direction: 'owed',
    person: 'أبو أحمد',
    amount: 10000,
    paid: 0,
    currency: 'USD',
    date: '2026-10-01',
    ...partial,
  } as Debt;
}

/** أسعار سوقين لعملة الدولار — أساس كل حسابات التحويل في هذه الاختبارات */
function withUsdRates(db: DB): DB {
  db.settings.rates.USD = {
    parallel: { buy: 15000, sell: 15200, source: 'مصرف سوريا', manual: true },
    official: { buy: 13000, sell: 13200, source: 'المصرف المركزي', manual: true },
  };
  return db;
}

/** عدد صفوف الجدول الموسومة */
function dataRowCount(html: string): number {
  return (html.match(/<tr class="row">/g) ?? []).length;
}

beforeEach(() => __reset());

describe('singleTxHtml — سند حركة واحدة', () => {
  it('expense renders a payment voucher with account, amount and RTL', () => {
    const db = defaultDB();
    db.txs = [tx({})];
    const html = singleTxHtml(db, 't1');

    expect(html).not.toBeNull();
    expect(html).toContain('سند دفع');
    expect(html).toContain('نقداً');
    expect(html).toContain('250,000');
    expect(html).toContain('<html dir="rtl" lang="ar">');
    expect(html).toContain('data-doc="voucher"');
    expect(html).toContain('التوقيع');
    expect(html).toContain('الختم');
  });

  it('income renders a receipt voucher', () => {
    const db = defaultDB();
    db.txs = [tx({ kind: 'income', amount: 400000 })];
    const html = singleTxHtml(db, 't1');

    expect(html).toContain('سند قبض');
    expect(html).toContain('400,000');
    expect(html).not.toContain('سند دفع');
  });

  it('transfer renders a transfer advice with both accounts and the received amount', () => {
    const db = defaultDB();
    db.txs = [
      tx({
        kind: 'transfer',
        amount: 50000,
        currency: 'SYP',
        accountId: 'acc-cash',
        toAccountId: 'acc-cash-usd',
        toAmount: 300,
        note: 'سحب',
      }),
    ];
    const html = singleTxHtml(db, 't1');

    expect(html).toContain('إشعار تحويل');
    expect(html).toContain('نقداً');
    expect(html).toContain('نقداً دولار');
    expect(html).toContain('من حساب');
    expect(html).toContain('إلى حساب');
    expect(html).toContain('المبلغ الواصل');
    expect(html).toContain('3.00'); // 300 أصغر وحدة دولار = 3.00
  });

  it('shows the frozen applied rate with its market and capture date', () => {
    const db = defaultDB();
    db.txs = [
      tx({
        id: 't4',
        currency: 'USD',
        accountId: 'acc-cash-usd',
        amount: 1000,
        appliedRate: { buy: 15000, sell: 15200, market: 'parallel', at: '2026-11-08T10:00:00.000Z' },
      }),
    ];
    const html = singleTxHtml(db, 't4');

    expect(html).toContain('سعر الصرف المطبَّق');
    expect(html).toContain('السوق الموازي');
    expect(html).toContain('15,000');
    expect(html).toContain('15,200');
    expect(html).toContain('2026-11-08');
  });

  it('returns null for a missing transaction id', () => {
    const db = defaultDB();
    expect(singleTxHtml(db, 'nope')).toBeNull();
    expect(singleTxHtml(db, '')).toBeNull();
  });

  it('switches to English LTR labels when locale is en', () => {
    const db = defaultDB();
    db.txs = [tx({})];
    const html = singleTxHtml(db, 't1', { locale: 'en', profileName: 'Qusay' });

    expect(html).toContain('<html dir="ltr" lang="en">');
    expect(html).toContain('Payment Voucher');
    expect(html).toContain('Signature');
    expect(html).toContain('Qusay');
    expect(html).not.toContain('سند دفع');
  });
});

describe('monthlyStatementHtml — كشف شهري', () => {
  it('Arabic: RTL, summary cards and the month transactions', () => {
    const db = defaultDB();
    db.txs = [
      tx({ id: 't1', kind: 'income', amount: 400000 }),
      tx({ id: 't2', kind: 'expense', amount: 250000 }),
      tx({ id: 't3', kind: 'expense', amount: 90000, date: '2026-10-02' }),
    ];
    const html = monthlyStatementHtml(db, '2026-11');

    expect(html).toContain('<html dir="rtl" lang="ar">');
    expect(html).toContain('كشف حساب شهري');
    expect(html).toContain('دخل');
    expect(html).toContain('مصروف');
    expect(html).toContain('الصافي');
    expect(html).toContain('400,000');
    expect(html).toContain('250,000');
    expect(html).toContain('150,000'); // الصافي
    expect(dataRowCount(html)).toBe(2); // حركة تشرين خارج الشهر
    expect(html).not.toContain('2026-10-02');
  });

  it('English: LTR and English labels', () => {
    const db = defaultDB();
    db.txs = [tx({})];
    const html = monthlyStatementHtml(db, '2026-11', { locale: 'en' });

    expect(html).toContain('<html dir="ltr" lang="en">');
    expect(html).toContain('Monthly Statement');
    expect(html).toContain('Income');
    expect(html).toContain('Expense');
    expect(html).toContain('Net');
    expect(html).not.toContain('كشف حساب شهري');
    expect(html).not.toContain('<html dir="rtl"');
  });

  it('renders a clear no-rows row for an empty month', () => {
    const db = defaultDB();
    const html = monthlyStatementHtml(db, '2026-05');
    expect(html).toContain('لا حركات مسجّلة');
    expect(dataRowCount(html)).toBe(0);
  });

  it('caps the table at 200 rows and warns about the rest', () => {
    const db = defaultDB();
    db.txs = Array.from({ length: 205 }, (_, i) =>
      tx({ id: `bulk-${i}`, amount: 1000, date: '2026-11-05' }),
    );
    const html = monthlyStatementHtml(db, '2026-11');

    expect(dataRowCount(html)).toBe(200);
    expect(html).toContain('200');
    expect(html).toContain('205');
  });
});

describe('debtPersonHtml — كشف ديون شخص', () => {
  it('lists both directions, paid, remaining and a rate audit footer', () => {
    const db = withUsdRates(defaultDB());
    db.debts = [
      debt({ id: 'd1', direction: 'owed', amount: 10000, paid: 4000, dueDate: '2026-12-20', note: 'سلفة' }),
      debt({
        id: 'd2',
        direction: 'owing',
        amount: 250000,
        paid: 50000,
        currency: 'SYP',
        date: '2026-09-15',
      }),
    ];
    const html = debtPersonHtml(db, 'أبو أحمد');

    expect(html).toContain('لي عند الناس');
    expect(html).toContain('عليّ للناس');
    expect(html).toContain('60.00'); // 100 − 40 دولار
    expect(html).toContain('200,000'); // 250,000 − 50,000 ليرة
    expect(html).toContain('40.00'); // المسدَّد بالدولار
    expect(html).toContain('2026-12-20');
    expect(html).toContain('سلفة');
    // 60 دولار × 15,000 + 200,000 = 1,100,000
    expect(html).toContain('1,100,000');
    expect(html).toContain('إجمالي المتبقي');
    expect(html).toContain('سعر التحويل بتاريخ');
    expect(html).toContain('المصدر');
    expect(html).toContain('مصرف سوريا');
  });

  it('renders a no-debts row for an unknown person', () => {
    const db = defaultDB();
    db.debts = [debt({})];
    const html = debtPersonHtml(db, 'شخص آخر');
    expect(html).toContain('لا ديون مسجّلة لهذا الاسم');
  });

  it('English labels and LTR direction', () => {
    const db = withUsdRates(defaultDB());
    db.debts = [debt({})];
    const html = debtPersonHtml(db, 'أبو أحمد', { locale: 'en' });
    expect(html).toContain('<html dir="ltr" lang="en">');
    expect(html).toContain('Owed to me');
    expect(html).toContain('Total remaining');
    expect(html).toContain('Conversion rate as of');
  });
});

describe('multiTxHtml — كشف حركات مجمّع', () => {
  it('caps at MAX_MULTI_TX rows and flags truncation', () => {
    const db = defaultDB();
    const txs: Tx[] = [
      tx({
        id: 'usd-1',
        currency: 'USD',
        accountId: 'acc-cash-usd',
        amount: 200,
        appliedRate: { buy: 10000, sell: 10200, market: 'parallel', at: '2026-11-01T09:00:00.000Z' },
      }),
    ];
    for (let i = 0; i < 300; i += 1) {
      txs.push(tx({ id: `syp-${i}`, amount: 1000, date: '2026-11-12' }));
    }

    const result = multiTxHtml(db, txs);

    expect(MAX_MULTI_TX).toBe(300);
    expect(result.count).toBe(300);
    expect(result.truncated).toBe(true);
    expect(dataRowCount(result.html)).toBe(300);
    // 2.00 دولار × 10,000 = 20,000 + 300 × 1,000 = 300,000
    expect(result.totalSypMinor).toBe(320000);
    expect(result.html).toContain('320,000');
    expect(result.html).toContain('301');
    expect(result.html).toContain('كشف حركات');
  });

  it('does not flag truncation at or below the cap and keeps a custom title', () => {
    const db = defaultDB();
    db.txs = [tx({ id: 'a' }), tx({ id: 'b', amount: 1000, date: '2026-11-09' })];
    const result = multiTxHtml(db, db.txs, { title: 'كشف خاص' });

    expect(result.truncated).toBe(false);
    expect(result.count).toBe(2);
    expect(result.totalSypMinor).toBe(251000);
    expect(result.html).toContain('كشف خاص');
    expect(result.html).not.toContain('ضيّق الفترة');
  });

  it('renders a no-rows row for an empty selection', () => {
    const db = defaultDB();
    const result = multiTxHtml(db, []);
    expect(result.count).toBe(0);
    expect(result.truncated).toBe(false);
    expect(result.totalSypMinor).toBe(0);
    expect(result.html).toContain('لا حركات مسجّلة');
  });
});

describe('إخفاء المبالغ — masking', () => {
  it('masks every generator when hideAmounts is on', () => {
    const db = withUsdRates(defaultDB());
    db.settings.hideAmounts = true;
    db.txs = [tx({})];
    db.debts = [debt({})];

    const voucher = singleTxHtml(db, 't1') ?? '';
    expect(voucher).toContain('••••');
    expect(voucher).not.toContain('250,000');

    const monthly = monthlyStatementHtml(db, '2026-11');
    expect(monthly).toContain('••••');

    const multi = multiTxHtml(db, db.txs);
    expect(multi.html).toContain('••••');

    const debts = debtPersonHtml(db, 'أبو أحمد');
    expect(debts).toContain('••••');
    expect(debts).not.toContain('100.00');
  });

  it('reveal:true bypasses the mask without touching settings', () => {
    const db = withUsdRates(defaultDB());
    db.settings.hideAmounts = true;
    db.txs = [tx({})];

    const html = singleTxHtml(db, 't1', { reveal: true }) ?? '';
    expect(html).not.toContain('••••');
    expect(html).toContain('250,000');

    const monthly = monthlyStatementHtml(db, '2026-11', { reveal: true });
    expect(monthly).not.toContain('••••');
    expect(monthly).toContain('250,000');
  });

  it('does not mask when hideAmounts is off even without reveal', () => {
    const db = defaultDB();
    db.txs = [tx({})];
    const html = singleTxHtml(db, 't1') ?? '';
    expect(html).not.toContain('••••');
    expect(html).toContain('250,000');
  });
});

describe('سلامة الناتج — escaping and no NaN/undefined', () => {
  it('escapes user text everywhere and never emits executable markup', () => {
    const db = withUsdRates(defaultDB());
    db.accounts[0] = { ...db.accounts[0], name: '<img src=x onerror=alert(1)>' };
    db.txs = [tx({ note: '<script>alert(1)</script>' })];
    db.debts = [debt({ person: '<script>alert(9)</script>', note: '<b>x</b>' })];

    const voucher = singleTxHtml(db, 't1') ?? '';
    const multi = multiTxHtml(db, db.txs).html;
    const monthly = monthlyStatementHtml(db, '2026-11');
    const debts = debtPersonHtml(db, '<script>alert(9)</script>');

    for (const html of [voucher, multi, monthly, debts]) {
      expect(html).not.toContain('<script');
      expect(html).not.toContain('<img');
      expect(html).not.toContain('undefined');
      expect(html).not.toContain('NaN');
    }
    expect(voucher).toContain('&lt;script&gt;');
    expect(voucher).toContain('&lt;img');
    expect(monthly).toContain('&lt;script&gt;');
    expect(debts).toContain('&lt;script&gt;');
  });
});
