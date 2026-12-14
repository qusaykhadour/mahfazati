// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * v3.9.2 — عدّاد الحسابات الحقيقي في الشاشة الرئيسية.
 *
 * العطل: تثبيت جديد كان يعرض «٢ حساب» بلا أي حركة ولا رصيد، لأن `defaultDB()`
 * تزرع حسابين افتراضيين. `countActiveAccounts` لا يعدّ حساب بذرة **غير مستعمل**،
 * ويعرض `0` عند عدم وجود حسابات حقيقية.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SEED_ACCOUNT_IDS, countActiveAccounts, isRealAccount, isSeedAccountId } from '../account-count';
import { defaultDB } from '../storage';
import type { DB, Tx } from '../types';

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string => readFileSync(join(ROOT, relativePath), 'utf8');

/** حركة صغيرة على حساب معيّن */
function txOn(accountId: string, id = `tx-${accountId}`): Tx {
  return {
    id,
    kind: 'expense',
    amount: 1000,
    currency: 'SYP',
    accountId,
    note: 'test',
    date: '2026-12-14',
  };
}

describe('الحساب الفعلي مقابل حساب البذرة', () => {
  it('التثبيت الجديد: حسابا البذرة لا يُعدّان — النتيجة صفر', () => {
    const db = defaultDB();
    expect(db.accounts).toHaveLength(2);
    expect(countActiveAccounts(db)).toBe(0);
    for (const account of db.accounts) expect(isSeedAccountId(account.id)).toBe(true);
  });

  it('حساب بذرة برصيد افتتاحي أو حركة أو اسم معدَّل يُعدّ فعلياً', () => {
    const seeded: DB = defaultDB();
    expect(countActiveAccounts(seeded)).toBe(0);

    const withOpening = defaultDB();
    withOpening.accounts[0] = { ...withOpening.accounts[0], opening: 500_00 };
    expect(countActiveAccounts(withOpening)).toBe(1);

    const withTx = defaultDB();
    withTx.txs = [txOn('acc-cash-usd')];
    expect(countActiveAccounts(withTx)).toBe(1);

    const renamed = defaultDB();
    renamed.accounts[1] = { ...renamed.accounts[1], name: 'محفظتي الجيب' };
    expect(countActiveAccounts(renamed)).toBe(1);
  });

  it('حساب أنشأه المستخدم يُعدّ بلا شروط، والمؤرشف يُستبعد دائماً', () => {
    const db = defaultDB();
    db.accounts.push({ id: 'acc-user-1', name: 'بنك', kind: 'bank', currency: 'SYP', opening: 0 });
    expect(countActiveAccounts(db)).toBe(1);
    db.accounts[2] = { ...db.accounts[2], archived: true };
    expect(countActiveAccounts(db)).toBe(0);
    // تحويل يجعل الحساب مستعملاً كهدف
    db.txs = [
      {
        id: 'tx-transfer',
        kind: 'transfer',
        amount: 500,
        currency: 'SYP',
        accountId: 'acc-cash',
        toAccountId: 'acc-user-1',
        note: 'x',
        date: '2026-12-14',
      },
    ];
    expect(countActiveAccounts(db)).toBe(1);
  });

  it('قيم فاسدة أو قاعدة فارغة ⇒ صفر بلا رمي', () => {
    expect(countActiveAccounts(null)).toBe(0);
    expect(countActiveAccounts(undefined)).toBe(0);
    expect(countActiveAccounts({ accounts: [] } as unknown as DB)).toBe(0);
    expect(isRealAccount({ id: 'acc-cash' } as never, null)).toBe(false);
    expect(SEED_ACCOUNT_IDS).toEqual(['acc-cash', 'acc-cash-usd']);
  });

  it('بطاقة الرصيد تعرض العدد الحقيقي لا عدّاد الصفوف', () => {
    const card = readSource('src/components/RoyalBalanceCard.tsx');
    expect(card).toContain('countActiveAccounts(db)');
    expect(card).not.toContain('db.accounts.filter((account) => !account.archived).length');
  });

  it('الرئيسية تستعمل الأقسام القابلة للطيّ وتحفظ اختيار المستخدم', () => {
    const home = readSource('src/app/index.tsx');
    expect(home).toContain('CollapsibleSection');
    expect(home).toContain('homeSectionsCollapsed');
    expect(home).toContain("const detailsCollapsed = collapsedSections.details !== false");
    // أهداف اللمس 48dp في الترويسة والشارات
    expect(home).toContain('minHeight: 48');
    expect(home).toContain('width: 48');
  });
});
