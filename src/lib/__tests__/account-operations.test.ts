import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset } from '../../__mocks__/async-storage';
import {
  AUDIT_STORAGE_KEY,
  MAX_AUDIT_ENTRIES,
  __resetAuditForTests,
  appendAudit,
  archiveAccount,
  listAudit,
  mergeAccounts,
  unarchiveAccount,
  type MergeAudit,
} from '../account-operations';
import { encryptText, isEncryptedPayload } from '../crypt';
import { accountBalance } from '../selectors';
import { defaultDB, MAX_AMOUNT_MINOR, parseImportedDB } from '../storage';
import type { Account, DB, Tx } from '../types';

/**
 * اختبارات عمليات الحسابات — تعمل في Node بلا أي وحدة أصلية:
 * التخزين والقيود مستبدلة عبر jest.config (moduleNameMapper).
 */

const SRC = 'acc-old';
const DST = 'acc-main';
const THIRD = 'acc-third';
const NOW = new Date('2026-12-08T04:00:00.000Z');

beforeEach(() => {
  __reset();
  __resetAuditForTests();
});

function snapshot(db: DB): string {
  return JSON.stringify(db);
}

function accountsFixture(): Account[] {
  return [
    { id: SRC, name: 'قديم', kind: 'cash', currency: 'SYP', opening: 1_000_000 },
    { id: DST, name: 'رئيسي', kind: 'bank', currency: 'SYP', opening: 250_000 },
    { id: THIRD, name: 'ثالث', kind: 'wallet', currency: 'SYP', opening: 0 },
    { id: 'acc-usd', name: 'دولار', kind: 'cash', currency: 'USD', opening: 0 },
  ];
}

function txsFixture(): Tx[] {
  return [
    { id: 't-expense', kind: 'expense', amount: 50_000, currency: 'SYP', accountId: SRC, date: '2026-11-01' },
    { id: 't-income', kind: 'income', amount: 200_000, currency: 'SYP', accountId: SRC, date: '2026-11-02' },
    // تحويل صادر من المصدر إلى حساب ثالث: ينتقل طرفه الأول فقط
    {
      id: 't-out',
      kind: 'transfer',
      amount: 100_000,
      currency: 'SYP',
      accountId: SRC,
      toAccountId: THIRD,
      toAmount: 100_000,
      date: '2026-11-03',
    },
    // تحويل وارد إلى المصدر من حساب ثالث: ينتقل طرفه الثاني فقط
    {
      id: 't-in',
      kind: 'transfer',
      amount: 75_000,
      currency: 'SYP',
      accountId: THIRD,
      toAccountId: SRC,
      toAmount: 75_000,
      date: '2026-11-04',
    },
    // تحويل بين المصدر والهدف: يصير داخلياً (صافٍ صفر) — يبقى السجل ولا يُحذف
    {
      id: 't-internal-even',
      kind: 'transfer',
      amount: 30_000,
      currency: 'SYP',
      accountId: SRC,
      toAccountId: DST,
      toAmount: 30_000,
      date: '2026-11-05',
    },
    // تحويل مع فرق (عمولة): صافيه −10,000 على الحساب المدموج
    {
      id: 't-internal-fee',
      kind: 'transfer',
      amount: 12_000,
      currency: 'SYP',
      accountId: DST,
      toAccountId: SRC,
      toAmount: 2_000,
      date: '2026-11-06',
    },
    { id: 't-other', kind: 'expense', amount: 5_000, currency: 'SYP', accountId: THIRD, date: '2026-11-07' },
  ];
}

function dbFixture(accounts = accountsFixture(), txs = txsFixture()): DB {
  const db = defaultDB();
  db.accounts = accounts;
  db.txs = txs;
  return db;
}

describe('mergeAccounts — نقل الحركات بلا فقدان', () => {
  it('ينقل كل حركة تمسّ المصدر (المرسل والمستقبل) ويحفظ عدد الحركات', () => {
    const db = dbFixture();
    const result = mergeAccounts(db, SRC, DST, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // ست حركات تمسّ المصدر، والسابعة لا علاقة لها به
    expect(result.movedTxs).toBe(6);
    expect(result.db.txs).toHaveLength(db.txs.length);
    expect(result.db.txs.map((tx) => tx.id).sort()).toEqual(db.txs.map((tx) => tx.id).sort());

    // لا حركة تشير إلى المصدر بعد الدمج — لا في الطرف الأول ولا الثاني
    expect(result.db.txs.some((tx) => tx.accountId === SRC)).toBe(false);
    expect(result.db.txs.some((tx) => tx.toAccountId === SRC)).toBe(false);

    const byId = new Map(result.db.txs.map((tx) => [tx.id, tx]));
    expect(byId.get('t-expense')).toMatchObject({ accountId: DST });
    expect(byId.get('t-income')).toMatchObject({ accountId: DST });
    // الصادر إلى حساب ثالث: الطرف الأول فقط يُعاد توجيهه
    expect(byId.get('t-out')).toMatchObject({ accountId: DST, toAccountId: THIRD });
    // الوارد من حساب ثالث: الطرف الثاني فقط يُعاد توجيهه
    expect(byId.get('t-in')).toMatchObject({ accountId: THIRD, toAccountId: DST });
    // الحركة التي لا تمسّ المصدر تبقى كما هي بلا نسخ
    expect(byId.get('t-other')).toBe(db.txs[6]);
  });

  it('حركة قديمة تالفة تحمل طرفاً ثانياً شاذاً: تُنقل بلا أي إشارة إلى المصدر', () => {
    const db = dbFixture(
      [
        { id: SRC, name: 'قديم', kind: 'cash', currency: 'SYP', opening: 0 },
        { id: DST, name: 'رئيسي', kind: 'bank', currency: 'SYP', opening: 0 },
        { id: THIRD, name: 'ثالث', kind: 'wallet', currency: 'SYP', opening: 0 },
      ],
      [
        // بيانات قديمة: مصروف يحمل toAccountId شاذاً (منظّف التخزين يتجاهله لاحقاً)
        {
          id: 't-stray',
          kind: 'expense',
          amount: 1_000,
          currency: 'SYP',
          accountId: THIRD,
          toAccountId: SRC,
          date: '2026-11-08',
        },
      ]
    );
    const result = mergeAccounts(db, SRC, DST, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.movedTxs).toBe(1);
    expect(result.db.txs).toHaveLength(1);
    expect(result.db.txs[0]).toMatchObject({ accountId: THIRD, toAccountId: DST });
    expect(result.db.txs.some((tx) => tx.toAccountId === SRC)).toBe(false);
  });

  it('لا يترك أي تحويل ذاتي غير صالح (منظّف التخزين يُسقطه عند التحميل)', () => {
    const db = dbFixture();
    const result = mergeAccounts(db, SRC, DST, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    for (const tx of result.db.txs) {
      if (tx.kind !== 'transfer') continue;
      expect(tx.toAccountId).toBeTruthy();
      expect(tx.toAccountId).not.toBe(tx.accountId);
    }

    // التحويلان الداخليان بقيا سجلين، بصافي أثر كل منهما على الحساب المدموج
    const byId = new Map(result.db.txs.map((tx) => [tx.id, tx]));
    expect(byId.get('t-internal-even')).toMatchObject({ kind: 'expense', amount: 0, accountId: DST });
    expect(byId.get('t-internal-fee')).toMatchObject({ kind: 'expense', amount: 10_000, accountId: DST });
    expect(byId.get('t-internal-fee')?.toAccountId).toBeUndefined();
  });

  it('رصيد الحساب الهدف بعد الدمج يساوي مجموع رصيدي المصدر والهدف قبله', () => {
    const db = dbFixture();
    const expected = accountBalance(db, SRC) + accountBalance(db, DST);
    const result = mergeAccounts(db, SRC, DST, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(accountBalance(result.db, DST)).toBe(expected);
    // والحساب المصدر سقط من القائمة
    expect(result.db.accounts.some((account) => account.id === SRC)).toBe(false);
    expect(result.db.accounts).toHaveLength(3);
  });

  it('النتيجة تنجو من منظّف التخزين: لا حركة تُسقط عند التحميل التالي', () => {
    const db = dbFixture();
    const result = mergeAccounts(db, SRC, DST, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // نفس مسار الإقلاع: JSON ثم sanitize (يرفض التحويل الذاتي والمبالغ غير الصالحة)
    const reloaded = parseImportedDB(snapshot(result.db));
    expect(reloaded.txs.map((tx) => tx.id).sort()).toEqual(
      result.db.txs.map((tx) => tx.id).sort()
    );
    expect(reloaded.accounts.map((account) => account.id).sort()).toEqual(
      result.db.accounts.map((account) => account.id).sort()
    );
    expect(accountBalance(reloaded, DST)).toBe(accountBalance(result.db, DST));
  });

  it('يرجع كائناً جديداً: المدخل لا يُعدَّل إطلاقاً', () => {
    const db = dbFixture();
    const before = snapshot(db);
    const result = mergeAccounts(db, SRC, DST, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.db).not.toBe(db);
    expect(result.db.accounts).not.toBe(db.accounts);
    expect(result.db.txs).not.toBe(db.txs);
    expect(snapshot(db)).toBe(before);
  });
});

describe('mergeAccounts — دمج الرصيد الافتتاحي بـ BigInt', () => {
  it('يجمع قيمتين كبيرتين قرب السقف بدقة تامة', () => {
    const db = dbFixture(
      [
        { id: SRC, name: 'قديم', kind: 'cash', currency: 'SYP', opening: 999_999_999_999_998 },
        { id: DST, name: 'رئيسي', kind: 'bank', currency: 'SYP', opening: 1 },
      ],
      []
    );
    const result = mergeAccounts(db, SRC, DST, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.db.accounts.find((account) => account.id === DST)?.opening).toBe(
      999_999_999_999_999
    );
    expect(Number.isSafeInteger(result.db.accounts[0].opening)).toBe(true);
  });

  it('حسابان على السقف: الناتج يُقيَّد بـ MAX_AMOUNT_MINOR بدل تجاوزه', () => {
    const db = dbFixture(
      [
        { id: SRC, name: 'قديم', kind: 'cash', currency: 'SYP', opening: MAX_AMOUNT_MINOR },
        { id: DST, name: 'رئيسي', kind: 'bank', currency: 'SYP', opening: MAX_AMOUNT_MINOR },
      ],
      []
    );
    const result = mergeAccounts(db, SRC, DST, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const opening = result.db.accounts.find((account) => account.id === DST)?.opening;
    expect(opening).toBe(MAX_AMOUNT_MINOR);
    expect(Number.isFinite(opening)).toBe(true);
    expect(Number.isSafeInteger(opening)).toBe(true);
  });

  it('لا ينتج NaN ولا كسوراً من قيم غريبة', () => {
    const db = dbFixture(
      [
        { id: SRC, name: 'قديم', kind: 'cash', currency: 'SYP', opening: 10.7 },
        { id: DST, name: 'رئيسي', kind: 'bank', currency: 'SYP', opening: 0.2 },
      ],
      []
    );
    const result = mergeAccounts(db, SRC, DST, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.db.accounts[0].opening).toBe(10);
  });
});

describe('mergeAccounts — الرفض بسبب صريح', () => {
  it('نفس الحساب مرتين → same-account', () => {
    const db = dbFixture();
    const before = snapshot(db);
    const result = mergeAccounts(db, SRC, SRC, NOW);
    expect(result).toEqual({ ok: false, reason: 'same-account' });
    expect(snapshot(db)).toBe(before);
  });

  it('حساب مفقود (المصدر أو الهدف) → missing-account', () => {
    const db = dbFixture();
    const before = snapshot(db);
    expect(mergeAccounts(db, 'ghost', DST, NOW)).toEqual({ ok: false, reason: 'missing-account' });
    expect(mergeAccounts(db, SRC, 'ghost', NOW)).toEqual({
      ok: false,
      reason: 'missing-account',
    });
    expect(snapshot(db)).toBe(before);
  });

  it('عملتان مختلفتان → currency-mismatch', () => {
    const db = dbFixture();
    const before = snapshot(db);
    const result = mergeAccounts(db, SRC, 'acc-usd', NOW);
    expect(result).toEqual({ ok: false, reason: 'currency-mismatch' });
    expect(snapshot(db)).toBe(before);
  });
});

describe('archiveAccount / unarchiveAccount', () => {
  it('يؤرشف ويسترجع بلا حذف الحركات وبلا تعديل المدخل', () => {
    const db = dbFixture();
    const before = snapshot(db);
    const archived = archiveAccount(db, SRC);
    expect(archived.accounts.find((account) => account.id === SRC)?.archived).toBe(true);
    expect(archived.txs).toBe(db.txs);
    expect(snapshot(db)).toBe(before);

    const restored = unarchiveAccount(archived, SRC);
    expect(restored.accounts.find((account) => account.id === SRC)?.archived).toBe(false);
    expect(archived.accounts.find((account) => account.id === SRC)?.archived).toBe(true);
  });

  it('معرّف غير موجود لا يغيّر شيئاً', () => {
    const db = dbFixture();
    expect(JSON.parse(snapshot(archiveAccount(db, 'ghost')))).toEqual(JSON.parse(snapshot(db)));
  });
});

describe('appendAudit / listAudit — سجل مشفّر', () => {
  const first: MergeAudit = {
    at: '2026-12-08T04:00:00.000Z',
    sourceId: SRC,
    sourceName: 'قديم',
    targetId: DST,
    targetName: 'رئيسي',
    movedTxs: 6,
    sourceCurrency: 'SYP',
  };
  const second: MergeAudit = { ...first, at: '2026-12-09T04:00:00.000Z', movedTxs: 2 };

  it('يحفظ السجل على القرص مشفّراً فقط (لا نص صريح)', async () => {
    await appendAudit(first);
    await appendAudit(second);

    const raw = await AsyncStorage.getItem(AUDIT_STORAGE_KEY);
    expect(raw).toBeTruthy();
    expect(isEncryptedPayload(raw as string)).toBe(true);
    // الأسماء والتواريخ لا تظهر بأي شكل في المخزون
    expect(raw).not.toContain('قديم');
    expect(raw).not.toContain('رئيسي');
    expect(raw).not.toContain('2026-12-08');
    expect(raw).not.toContain('sourceId');
  });

  it('يعيد السجل بنفس الترتيب وبكل الحقول (الأقدم أولاً)', async () => {
    await appendAudit(first);
    await appendAudit(second);
    const list = await listAudit();
    expect(list).toHaveLength(2);
    expect(list[0]).toEqual(first);
    expect(list[1]).toEqual(second);
  });

  it('سجل فارغ في البداية', async () => {
    expect(await listAudit()).toEqual([]);
  });

  it('يقيّد السجل على MAX_AUDIT_ENTRIES مدخلاً (الأحدث يبقى)', async () => {
    // نزرع سجلاً ممتلئاً بكتابة مشفرة واحدة (بدل ٢٠٠ كتابة بطيئة)، ثم نضيف مدخلاً
    const seeded = Array.from({ length: MAX_AUDIT_ENTRIES }, (_, index) => ({
      ...first,
      movedTxs: index,
    }));
    await AsyncStorage.setItem(AUDIT_STORAGE_KEY, await encryptText(JSON.stringify(seeded)));

    await appendAudit({ ...first, movedTxs: 999 });
    const list = await listAudit();
    expect(list).toHaveLength(MAX_AUDIT_ENTRIES);
    // الأحدث بقي، وأقدم مدخل سقط
    expect(list[list.length - 1].movedTxs).toBe(999);
    expect(list[0].movedTxs).toBe(1);
  });

  it('حمولة تالفة أو حمولة غير مشفرة → سجل فارغ بلا رمي', async () => {
    await AsyncStorage.setItem(AUDIT_STORAGE_KEY, 'mahfazati.enc.v2:00ff:1234:abcd');
    expect(await listAudit()).toEqual([]);

    await AsyncStorage.setItem(AUDIT_STORAGE_KEY, 'not-json-at-all');
    expect(await listAudit()).toEqual([]);

    // نص صريح سليم الشكل: لا نثق به أبداً — السجل المشفّر هو الوحيد المقبول
    await AsyncStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify([first]));
    expect(await listAudit()).toEqual([]);

    // JSON مشفّر لكنه ليس مصفوفة، أو مصفوفة بمدخلات سيئة الشكل
    await AsyncStorage.setItem(AUDIT_STORAGE_KEY, await encryptText('{"oops":true}'));
    expect(await listAudit()).toEqual([]);
    await AsyncStorage.setItem(
      AUDIT_STORAGE_KEY,
      await encryptText(JSON.stringify([{ at: 'x' }, null, 42, first]))
    );
    expect(await listAudit()).toEqual([first]);
  });

  it('العبث بالمحتوى المشفّر يُكتشف عبر HMAC → سجل فارغ', async () => {
    await appendAudit(first);
    const raw = (await AsyncStorage.getItem(AUDIT_STORAGE_KEY)) as string;
    const parts = raw.split(':');
    const last = parts[3].slice(-1);
    parts[3] = parts[3].slice(0, -1) + (last === '0' ? '1' : '0');
    await AsyncStorage.setItem(AUDIT_STORAGE_KEY, parts.join(':'));
    expect(await listAudit()).toEqual([]);
  });

  it('appendAudit لا يرمي أبداً حتى لو فشلت الكتابة', async () => {
    const spy = jest
      .spyOn(AsyncStorage, 'setItem')
      .mockRejectedValueOnce(new Error('disk full'));
    await expect(appendAudit(first)).resolves.toBeUndefined();
    spy.mockRestore();
    expect(await listAudit()).toEqual([]);
  });

  it('دمجان سريعان متتاليان لا يمحو أحدهما الآخر', async () => {
    await Promise.all([appendAudit(first), appendAudit(second)]);
    const list = await listAudit();
    expect(list).toHaveLength(2);
    expect(list.map((entry) => entry.at)).toEqual([first.at, second.at]);
  });
});

describe('الدمج + سجل التدقيق معاً', () => {
  it('نتيجة الدمج تحمل مدخلاً جاهزاً للسجل، ويُحفظ ويُقرأ كما هو', async () => {
    const db = dbFixture();
    const result = mergeAccounts(db, SRC, DST, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.audit).toMatchObject({
      at: NOW.toISOString(),
      sourceId: SRC,
      sourceName: 'قديم',
      targetId: DST,
      targetName: 'رئيسي',
      movedTxs: result.movedTxs,
      sourceCurrency: 'SYP',
    });

    await appendAudit(result.audit);
    expect(await listAudit()).toEqual([result.audit]);
  });
});
