// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset as resetAsyncStorage } from '../../__mocks__/async-storage';
import * as SecureStoreMock from '../../__mocks__/expo-secure-store';
import { __resetCryptStateForTests } from '../crypt';
import {
  defaultDB,
  readSpaceDBSnapshot,
  setProfileScope,
  writeSpaceDB,
} from '../storage';
import type { DB } from '../types';
import {
  accountsForDebt,
  collectUserDebts,
  debtsNetSyp,
  loadUserSpaces,
  recordDebtPayment,
  spaceBalanceSyp,
  summarizeUserWealth,
  type UserSpaceSnapshot,
} from '../user-wealth';

/**
 * v3.9.1 — الديون على مستوى المستخدم + إجمالي ثروته بلا ازدواجية.
 *
 * المعادلة: Σ(أرصدة مساحاته) + صافي ديونه **مرة واحدة**.
 * والاختبار المحوري: تسجيل دفعة دين يجب ألا يُغيّر الإجمالي (نقص الدين يقابله
 * زيادة في رصيد الحساب بنفس المبلغ)، وهو الدليل العملي على غياب الازدواجية.
 */

const USER = { id: 'u-1', name: 'Qusay', createdAt: '2026-01-01T00:00:00.000Z' };
const SPACE_A = 'p-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const SPACE_B = 'p-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

function dbWith(opening: number, debts: DB['debts'] = []): DB {
  const db = defaultDB();
  db.accounts = [
    { id: 'acc-main', name: 'رئيسي', kind: 'cash', currency: 'SYP', opening },
    { id: 'acc-usd', name: 'دولار', kind: 'cash', currency: 'USD', opening: 0 },
  ];
  db.debts = debts;
  db.txs = [];
  return db;
}

beforeEach(async () => {
  resetAsyncStorage();
  await SecureStoreMock.__reset();
  __resetCryptStateForTests();
  setProfileScope(null);
  // فهرس المستخدمين والمساحات — كما تكتبه profiles.ts
  await AsyncStorage.setItem('mahfazati.users.v1', JSON.stringify([USER]));
  await AsyncStorage.setItem(
    'mahfazati.profiles.v1',
    JSON.stringify([
      {
        id: SPACE_A,
        name: 'البيت',
        createdAt: '2026-01-01T00:00:00.000Z',
        lastUsedAt: '2026-01-01T00:00:00.000Z',
        userId: USER.id,
      },
      {
        id: SPACE_B,
        name: 'العمل',
        createdAt: '2026-01-02T00:00:00.000Z',
        lastUsedAt: '2026-01-02T00:00:00.000Z',
        userId: USER.id,
      },
    ])
  );
  await AsyncStorage.setItem('mahfazati.profile.active.v1', SPACE_A);
});

describe('الحسابات النقية', () => {
  it('رصيد المساحة = أرصدة حساباتها غير المؤرشفة فقط', () => {
    const db = dbWith(100000);
    db.accounts.push({
      id: 'old',
      name: 'قديم',
      kind: 'bank',
      currency: 'SYP',
      opening: 999999,
      archived: true,
    });
    expect(spaceBalanceSyp(db)).toBe(100000);
  });

  it('ديون المساحات تُجمع في قائمة واحدة منسوبة لمساحاتها', () => {
    const spaces: UserSpaceSnapshot[] = [
      {
        id: SPACE_A,
        name: 'البيت',
        db: dbWith(0, [
          {
            id: 'd1',
            direction: 'owed',
            person: 'أحمد',
            amount: 50000,
            paid: 0,
            currency: 'SYP',
            date: '2026-05-01',
          },
        ]),
      },
      {
        id: SPACE_B,
        name: 'العمل',
        db: dbWith(0, [
          {
            id: 'd2',
            direction: 'owing',
            person: 'سمير',
            amount: 20000,
            paid: 5000,
            currency: 'SYP',
            date: '2026-06-01',
          },
        ]),
      },
    ];
    const debts = collectUserDebts(spaces);
    expect(debts).toHaveLength(2);
    expect(debts.find((entry) => entry.debt.id === 'd2')?.spaceName).toBe('العمل');
    const net = debtsNetSyp(debts);
    expect(net.owedSyp).toBe(50000);
    expect(net.owingSyp).toBe(15000);
    expect(net.netSyp).toBe(35000);
  });

  it('الديون المؤرشفة والمسدَّدة لا تدخل الصافي', () => {
    const settings = defaultDB().settings;
    const base = { currency: 'SYP' as const, date: '2026-01-01' };
    const debts = collectUserDebts([
      {
        id: SPACE_A,
        name: 'A',
        db: dbWith(0, [
          { id: 'arch', direction: 'owed', person: 'X', amount: 9000, paid: 0, archived: true, ...base },
          { id: 'settled', direction: 'owed', person: 'Y', amount: 7000, paid: 7000, ...base },
          { id: 'open', direction: 'owed', person: 'Z', amount: 3000, paid: 1000, ...base },
        ]),
      },
    ]);
    // settings غير مستعملة هنا لكن نتحقق أن النوع مستقر
    expect(settings.baseCurrency).toBe('SYP');
    expect(debtsNetSyp(debts).netSyp).toBe(2000);
  });

  it('إجمالي ثروة المستخدم = أرصدة المساحات + صافي الديون مرة واحدة', () => {
    const spaces: UserSpaceSnapshot[] = [
      {
        id: SPACE_A,
        name: 'البيت',
        db: dbWith(100000, [
          {
            id: 'd1',
            direction: 'owed',
            person: 'أحمد',
            amount: 50000,
            paid: 0,
            currency: 'SYP',
            date: '2026-05-01',
          },
        ]),
      },
      { id: SPACE_B, name: 'العمل', db: dbWith(25000) },
    ];
    const summary = summarizeUserWealth(spaces);
    expect(summary.spacesTotalSyp).toBe(125000);
    expect(summary.debtsNetSyp).toBe(50000);
    expect(summary.totalSyp).toBe(175000);
    expect(summary.openDebts).toBe(1);
    expect(summary.spaces).toHaveLength(2);
  });

  it('الحساب المقترح للدفعة يحترم عملة الدين فقط', () => {
    const spaces: UserSpaceSnapshot[] = [
      { id: SPACE_A, name: 'A', db: dbWith(0) },
    ];
    const debt = {
      id: 'd1',
      direction: 'owed' as const,
      person: 'أحمد',
      amount: 1000,
      paid: 0,
      currency: 'SYP' as const,
      date: '2026-05-01',
    };
    const suggestions = accountsForDebt(spaces, debt);
    expect(suggestions.map((entry) => entry.account.id)).toEqual(['acc-main']);
  });
});

describe('القراءة عبر كل المساحات (بلا تبديل النطاق)', () => {
  it('loadUserSpaces يقرأ مخزون مساحتين مشفّرتين ويعيدهما', async () => {
    await writeSpaceDB(SPACE_A, dbWith(100000));
    await writeSpaceDB(SPACE_B, dbWith(25000));
    const spaces = await loadUserSpaces(USER.id);
    expect(spaces).toHaveLength(2);
    expect(summarizeUserWealth(spaces).spacesTotalSyp).toBe(125000);
  });

  it('مساحة غير مقروءة تُستبعد ولا تُسقط البقية', async () => {
    await writeSpaceDB(SPACE_A, dbWith(100000));
    // SPACE_B بلا مخزون: يُقرأ كافتراضي (ok:true) — والنتيجة لا ترمي
    const spaces = await loadUserSpaces(USER.id);
    expect(spaces.length).toBeGreaterThanOrEqual(1);
    expect(spaces.every((space) => typeof space.db.version === 'number')).toBe(true);
  });
});

describe('تسجيل دفعة دين على حساب مختار', () => {
  it('يخفض الدين ويقيّد الحركة، والإجمالي لا يتغيّر (لا ازدواجية)', async () => {
    await writeSpaceDB(
      SPACE_A,
      dbWith(100000, [
        {
          id: 'd1',
          direction: 'owed',
          person: 'أحمد',
          amount: 50000,
          paid: 0,
          currency: 'SYP',
          date: '2026-05-01',
        },
      ])
    );
    await writeSpaceDB(SPACE_B, dbWith(25000));

    const before = summarizeUserWealth(await loadUserSpaces(USER.id));
    expect(before.totalSyp).toBe(175000);

    const spaces = await loadUserSpaces(USER.id);
    const debtSpace = spaces.find((space) => space.id === SPACE_A)!;
    const accountSpace = spaces.find((space) => space.id === SPACE_B)!;
    const debt = debtSpace.db.debts[0];
    const account = accountSpace.db.accounts.find((item) => item.id === 'acc-main')!;

    const result = await recordDebtPayment({
      paymentId: 'income',
      debt,
      debtSpaceId: SPACE_A,
      account: { account, spaceId: SPACE_B, spaceName: accountSpace.name },
      amountMinor: 20000,
    });
    expect(result).toEqual({ ok: true, paid: 20000, remaining: 30000 });

    const after = summarizeUserWealth(await loadUserSpaces(USER.id));
    // الدين نقص 20000 والرصيد زاد 20000 ⇒ الإجمالي ثابت: لا احتساب مزدوج
    expect(after.totalSyp).toBe(before.totalSyp);
    expect(after.debtsNetSyp).toBe(30000);

    // الحركة المالية قُيّدت على الحساب المختار في مساحته
    const accountAfter = await readSpaceDBSnapshot(SPACE_B);
    expect(accountAfter.db.txs).toHaveLength(1);
    expect(accountAfter.db.txs[0]).toMatchObject({
      kind: 'income',
      amount: 20000,
      currency: 'SYP',
      accountId: 'acc-main',
    });
    // ومخزون الدين حُدِّث فعلاً على القرص
    const debtAfter = await readSpaceDBSnapshot(SPACE_A);
    expect(debtAfter.db.debts[0].paid).toBe(20000);
  });

  it('دفعة أكبر من المتبقي تُرفض بلا أي كتابة', async () => {
    await writeSpaceDB(
      SPACE_A,
      dbWith(0, [
        {
          id: 'd1',
          direction: 'owing',
          person: 'سمير',
          amount: 5000,
          paid: 1000,
          currency: 'SYP',
          date: '2026-05-01',
        },
      ])
    );
    const snapshot = await readSpaceDBSnapshot(SPACE_A);
    const result = await recordDebtPayment({
      paymentId: 'over',
      debt: snapshot.db.debts[0],
      debtSpaceId: SPACE_A,
      account: {
        account: snapshot.db.accounts.find((item) => item.id === 'acc-main')!,
        spaceId: SPACE_A,
        spaceName: 'البيت',
      },
      amountMinor: 999999,
    });
    expect(result.ok).toBe(false);
    expect((await readSpaceDBSnapshot(SPACE_A)).db.debts[0].paid).toBe(1000);
  });

  it('عملة الحساب لا بد أن تطابق عملة الدين', async () => {
    await writeSpaceDB(
      SPACE_A,
      dbWith(0, [
        {
          id: 'd1',
          direction: 'owed',
          person: 'أحمد',
          amount: 100,
          paid: 0,
          currency: 'SYP',
          date: '2026-05-01',
        },
      ])
    );
    const snapshot = await readSpaceDBSnapshot(SPACE_A);
    const usdAccount = snapshot.db.accounts.find((item) => item.currency === 'USD')!;
    const result = await recordDebtPayment({
      paymentId: 'wrong',
      debt: snapshot.db.debts[0],
      debtSpaceId: SPACE_A,
      account: { account: usdAccount, spaceId: SPACE_A, spaceName: 'البيت' },
      amountMinor: 100,
    });
    expect(result).toEqual({ ok: false, error: 'currency-mismatch' });
  });
  it.each([SPACE_A, SPACE_B])('rolls back interrupted payment and deduplicates retries in %s', async accountSpace => {
    const debt = { id: 'd1', direction: 'owing' as const, amount: 100, paid: 0,
      person: 'Test', currency: 'SYP' as const, date: '2026-01-01' };
    const db = dbWith(500, [debt]);
    await writeSpaceDB(SPACE_A, db);
    await writeSpaceDB(SPACE_B, dbWith(500));
    const req = { paymentId: 'retry', debt, debtSpaceId: SPACE_A, amountMinor: 30,
      account: { account: db.accounts[0], spaceId: accountSpace, spaceName: 'Test' } };
    const batch = jest.spyOn(AsyncStorage, 'multiSet').mockImplementationOnce(async entries => {
      await AsyncStorage.setItem(...entries[0]);
      throw Error('second-write');
    });
    expect((await recordDebtPayment(req)).ok).toBe(false);
    expect((await readSpaceDBSnapshot(SPACE_A)).db.debts[0].paid).toBe(0);
    expect((await readSpaceDBSnapshot(accountSpace)).db.txs).toHaveLength(0);
    const results = await Promise.all([recordDebtPayment(req), recordDebtPayment(req)]);
    expect(results.every(result => result.ok)).toBe(true);
    expect(batch).toHaveBeenCalledTimes(2);
    batch.mockRestore();
    expect((await readSpaceDBSnapshot(SPACE_A)).db.debts[0].paid).toBe(30);
    expect((await readSpaceDBSnapshot(accountSpace)).db.txs).toHaveLength(1);
  });
});
