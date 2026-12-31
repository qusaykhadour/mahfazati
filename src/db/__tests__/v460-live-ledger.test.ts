// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import type { Account, Budget, Category, DB, Debt, Goal, RatePoint, RecurringRule, Settings, Tx } from '../../lib/types';
import { transferRows } from '../../lib/transfer-group';
import { restoreRows } from '../../lib/wallet-changes';
import { deriveSpaceKeys, type SpaceCryptoKeys } from '../sqlite-crypto';
import { createFakeSqlite, type FakeSqlite } from './fake-sqlite';
import {
  LIVE_LEDGER_BATCH_SIZE,
  LiveLedgerConflictError,
  __resetLiveLedgerForTests,
  __setLiveLedgerHandleForTests,
  activateLiveLedger,
  buildLiveMeta,
  commitLiveLedger,
  compareLedgers,
  migrateLiveLedger,
  purgeLiveLedgerSpace,
  readLiveLedger,
  readLiveLedgerSnapshot,
  rollbackLiveLedger,
  validateMigrationSource,
  verifyLiveLedger,
  type LiveMigrationOptions,
  type LiveMigrationReport,
} from '../live-ledger';

const SPACE = 'p-live';
const OTHER_SPACE = 'p-other';
const NOW = 1_780_000_000_000;
const DAY = '2026-03-01';

const resolveKeys = async (spaceId: string): Promise<SpaceCryptoKeys> =>
  deriveSpaceKeys(spaceId, 'a'.repeat(64), 'b'.repeat(64));
const clock = (): number => NOW;

const SETTINGS: Settings = {
  theme: 'dark',
  baseCurrency: 'SYP',
  preferredMarket: 'parallel',
  rates: {
    SYP: {
      parallel: { buy: 1, sell: 1, source: 'أصل', manual: true },
      official: { buy: 1, sell: 1, source: 'أصل', manual: true },
    },
    USD: {
      parallel: { buy: 14000, sell: 14200, source: 'السوق', manual: true },
      official: { buy: 13500, sell: 13700, source: 'المصرف', manual: true },
    },
  },
  hideAmounts: false,
  hasChosenLanguage: true,
  welcomed: true,
  userName: 'قُصي',
  lockEnabled: false,
};

const ACCOUNTS: Account[] = [
  { id: 'acc-cash', name: 'نقداً', kind: 'cash', currency: 'SYP', opening: 100_000 },
  { id: 'acc-bank', name: 'مصرف', kind: 'bank', currency: 'SYP', opening: 50_000, archived: true },
  { id: 'acc-usd', name: 'دولار', kind: 'cash', currency: 'USD', opening: 1_000 },
  { id: 'acc-try', name: 'تركي', kind: 'wallet', currency: 'TRY', opening: 200 },
];

const CATEGORIES: Category[] = [
  { id: 'cat-food', name: 'طعام', kind: 'expense', color: '#F97316', emoji: '🍽️' },
  { id: 'cat-transport', name: 'مواصلات', kind: 'expense', color: '#0EA5E9', emoji: '🚕' },
  { id: 'cat-salary', name: 'راتب', kind: 'income', color: '#16A34A', emoji: '💼' },
  { id: 'cat-other', name: 'أخرى', kind: 'expense', color: '#64748B', emoji: '📦' },
  { id: 'cat-other-in', name: 'أخرى', kind: 'income', color: '#0D9488', emoji: '➕' },
];

const DEBTS: Debt[] = [
  {
    id: 'debt-1',
    direction: 'owed',
    person: 'أبو أحمد',
    amount: 5_000,
    paid: 300,
    currency: 'SYP',
    date: '2026-02-01',
    dueDate: '2026-04-01',
    note: 'دين قديم',
    hasLinkedPayments: true,
  },
  {
    id: 'debt-2',
    direction: 'owing',
    person: 'سمير',
    amount: 2_000,
    paid: 0,
    currency: 'USD',
    date: '2026-02-10T10:00:00.000Z',
    archived: true,
  },
];

const GOALS: Goal[] = [
  { id: 'goal-1', name: 'لابتوب', target: 5_000_000, saved: 750_000, currency: 'SYP', note: 'هدف السنة' },
  { id: 'goal-2', name: 'سفر', target: 2_000_000, saved: 100_000, currency: 'SYP' },
];

const BUDGETS: Budget[] = [
  { id: 'budget-1', categoryId: 'cat-food', capMinor: 1_000_000, month: '2026-03' },
  { id: 'budget-2', categoryId: 'cat-transport', capMinor: 500_000, month: '2026-03' },
];

const RECURRING: RecurringRule[] = [
  { id: 'rec-1', kind: 'expense', name: 'إيجار', amount: 500_000, currency: 'SYP', accountId: 'acc-cash', categoryId: 'cat-other', dayOfMonth: 1, lastRun: null },
  { id: 'rec-2', kind: 'income', name: 'راتب', amount: 900_000, currency: 'SYP', accountId: 'acc-bank', categoryId: 'cat-salary', lastRun: '2026-02-28' },
];

const RATES: RatePoint[] = [
  { day: '2026-03-01', currency: 'USD', market: 'parallel', buy: 14_000, sell: 14_200, source: 'س بي توداي', at: '2026-03-01T08:00:00.000Z' },
  { day: '2026-03-02', currency: 'USD', market: 'parallel', buy: 14_100, sell: 14_300, at: '2026-03-02T08:00:00.000Z' },
  { day: '2026-03-02', currency: 'USD', market: 'official', buy: 13_500, sell: 13_700, at: '2026-03-02T08:05:00.000Z' },
];

const transferParent: Tx = {
  id: 'tr-1',
  kind: 'transfer',
  currency: 'USD',
  accountId: 'acc-usd',
  amount: 1_000,
  toAccountId: 'acc-cash',
  toAmount: 14_000,
  date: '2026-03-04T10:00:00.000Z',
  note: 'تحويل مع عمولة',
  appliedRate: { buy: 14_000, sell: 14_200, market: 'parallel', at: '2026-03-04T09:00:00.000Z' },
  transferFx: {
    currency: 'SYP',
    referenceMinor: 14_200,
    referenceRate: 14_200,
    differenceMinor: 0,
    commissionMinor: 100,
    rate: 14_000,
  },
};

function makeSource(): DB {
  const txs: Tx[] = [
    {
      id: 'exp-1',
      kind: 'expense',
      amount: 12_000,
      currency: 'SYP',
      accountId: 'acc-cash',
      categoryId: 'cat-food',
      date: '2026-03-01T12:30:00.000Z',
      note: 'غداء عائلي',
      splits: [
        { id: 'sp-1', categoryId: 'cat-food', amount: 7_000, note: 'طعام' },
        { id: 'sp-2', categoryId: 'cat-transport', amount: 5_000 },
      ],
      appliedRate: { buy: 1, sell: 1, market: 'parallel', at: '2026-03-01T12:00:00.000Z' },
      receipt: { fileName: 'r-abc.bin', mime: 'image/jpeg', bytes: 12_345, addedAt: '2026-03-01T12:30:05.000Z' },
    },
    {
      id: 'inc-1',
      kind: 'income',
      amount: 500_000,
      currency: 'SYP',
      accountId: 'acc-bank',
      categoryId: 'cat-salary',
      date: '2026-02-28T08:00:00.000Z',
      note: 'راتب شهر',
    },
    {
      id: 'exp-usd',
      kind: 'expense',
      amount: 25,
      currency: 'USD',
      accountId: 'acc-usd',
      categoryId: 'cat-food',
      date: '2026-03-02T15:00:00.000Z',
      note: 'شراء بالدولار',
      appliedRate: { buy: 14_000, sell: 14_200, market: 'parallel', at: '2026-03-02T14:00:00.000Z' },
    },
    {
      id: 'payment-p1',
      kind: 'expense',
      amount: 300,
      currency: 'SYP',
      accountId: 'acc-cash',
      categoryId: 'cat-other',
      paymentDebtId: 'debt-1',
      paymentSpaceId: SPACE,
      date: '2026-03-05T10:00:00.000Z',
      note: 'سداد جزء من الدين',
    },
    ...transferRows(transferParent, SETTINGS),
  ];

  return {
    version: 2,
    ledgerSources: ['joined-space'],
    accounts: [...ACCOUNTS],
    txs,
    debts: [...DEBTS],
    goals: [...GOALS],
    categories: [...CATEGORIES],
    budgets: [...BUDGETS],
    recurring: [...RECURRING],
    rateHistory: [...RATES],
    settings: { ...SETTINGS, rates: { ...SETTINGS.rates } },
  };
}

interface Harness {
  fake: FakeSqlite;
  backups: string[];
  options: (overrides?: Partial<LiveMigrationOptions>) => LiveMigrationOptions;
}

function harness(): Harness {
  const fake = createFakeSqlite();
  __resetLiveLedgerForTests();
  __setLiveLedgerHandleForTests(fake);
  const backups: string[] = [];
  const options = (overrides: Partial<LiveMigrationOptions> = {}): LiveMigrationOptions => ({
    handle: fake,
    spaceId: SPACE,
    source: makeSource(),
    resolveKeys,
    now: clock,
    writeEmergencyBackup: async () => {
      backups.push('backup');
      return `backup-${backups.length}`;
    },
    ...overrides,
  });
  return { fake, backups, options };
}

function migrate(h: Harness, overrides: Partial<LiveMigrationOptions> = {}): Promise<LiveMigrationReport> {
  return migrateLiveLedger(h.options(overrides));
}

function expectEqualLedger(source: DB, target: DB): void {
  const report = compareLedgers(source, target);
  expect(report.differences).toEqual([]);
  expect(report.ok).toBe(true);
  expect(report.splits.source).toBe(report.splits.target);
  expect(report.links.source).toBe(report.links.target);
  for (const [id, pair] of Object.entries(report.balances)) {
    expect(pair.target).toBe(pair.source);
    expect(typeof id).toBe('string');
  }
}

describe('v4.6.0 / M3 — live ledger migration and reconciliation', () => {
  it('migrates the complete ledger, verifies every id/balance/split/link, and leaves the source untouched', async () => {
    const h = harness();
    const source = makeSource();
    const frozen = JSON.stringify(source);
    const report = await migrate(h, { source });
    expect(report.ok).toBe(true);
    expect(report.phase).toBe('verified');
    expect(report.backupKey).toBe('backup-1');
    expect(h.backups).toHaveLength(1);
    expect(report.verify?.ok).toBe(true);
    expect(report.batches).toBe(Math.ceil(source.txs.length / LIVE_LEDGER_BATCH_SIZE));
    expect(JSON.stringify(source)).toBe(frozen);

    const db = await readLiveLedger(SPACE, { handle: h.fake, resolveKeys });
    expect(db).not.toBeNull();
    expect(db!.txs).toHaveLength(source.txs.length);
    expect(db!.accounts.map((a) => a.id)).toEqual(ACCOUNTS.map((a) => a.id));
    expect(db!.categories.map((c) => c.id)).toEqual(CATEGORIES.map((c) => c.id));
    expect(db!.debts.map((d) => d.id)).toEqual(DEBTS.map((d) => d.id));
    expect(db!.goals.map((g) => g.id)).toEqual(GOALS.map((g) => g.id));
    expect(db!.budgets.map((b) => b.id)).toEqual(BUDGETS.map((b) => b.id));
    expect(db!.rateHistory.map((p) => `${p.day}|${p.currency}|${p.market}`)).toEqual(
      RATES.map((p) => `${p.day}|${p.currency}|${p.market}`)
    );
    expect(db!.ledgerSources).toEqual(['joined-space']);
    expect(db!.recurring).toEqual(source.recurring);
    expect(db!.settings).toEqual(source.settings);
    expect(db!.txs.find((tx) => tx.id === 'payment-p1')).toMatchObject({
      paymentDebtId: 'debt-1',
      paymentSpaceId: SPACE,
    });
    expect(db!.debts.find((d) => d.id === 'debt-1')?.hasLinkedPayments).toBe(true);
    const exp = db!.txs.find((tx) => tx.id === 'exp-1')!;
    expect(exp.splits).toEqual(source.txs.find((tx) => tx.id === 'exp-1')!.splits);
    expect(exp.receipt).toEqual(source.txs.find((tx) => tx.id === 'exp-1')!.receipt);
    const transfer = db!.txs.find((tx) => tx.id === 'tr-1')!;
    expect(transfer.transferGroupId).toBe('tr-1');
    const group = db!.txs.filter((tx) => tx.transferGroupId === 'tr-1');
    expect(group).toHaveLength(3);
    expect(group.filter((tx) => tx.affectsBalance === false)).toHaveLength(2);
    expect(group.some((tx) => tx.linkedTransferRole === 'commission')).toBe(true);
    expectEqualLedger(source, db!);

    const verify = await verifyLiveLedger(h.fake, SPACE, source, { resolveKeys });
    expect(verify.ok).toBe(true);
    expect(verify.differences).toEqual([]);
    expect(verify.sqliteBalances).toEqual(
      Object.fromEntries(Object.entries(verify.balances).map(([id, pair]) => [id, { source: pair.source, target: pair.source }]))
    );
  });

  it('is idempotent: a second migration re-verifies without duplicating a single row', async () => {
    const h = harness();
    const source = makeSource();
    expect((await migrate(h, { source })).ok).toBe(true);
    const countsBefore = {
      txs: h.fake.count('transactions'),
      splits: h.fake.count('transaction_splits'),
      accounts: h.fake.count('accounts'),
      rates: h.fake.count('rate_history'),
      settings: h.fake.count('app_settings'),
    };
    const second = await migrate(h, { source });
    expect(second.ok).toBe(true);
    expect(second.resumed).toBe(true);
    expect(h.fake.count('transactions')).toBe(countsBefore.txs);
    expect(h.fake.count('transaction_splits')).toBe(countsBefore.splits);
    expect(h.fake.count('accounts')).toBe(countsBefore.accounts);
    expect(h.fake.count('rate_history')).toBe(countsBefore.rates);
    expect(h.fake.count('app_settings')).toBe(countsBefore.settings);
    expect(h.backups).toHaveLength(1);
  });

  it('resumes from the 500-row checkpoint after a simulated kill, with no duplicates or partial rows', async () => {
    const source = makeSource();
    const extra: Tx[] = Array.from({ length: 7 }, (_, index) => ({
      id: `bulk-${index}`,
      kind: index % 2 === 0 ? 'expense' : 'income',
      amount: 100 + index,
      currency: 'SYP',
      accountId: index % 2 === 0 ? 'acc-cash' : 'acc-bank',
      categoryId: index % 2 === 0 ? 'cat-food' : 'cat-salary',
      date: `2026-01-${String(index + 1).padStart(2, '0')}T09:00:00.000Z`,
    }));
    source.txs = [...source.txs, ...extra];
    const h = harness();
    const batchSize = 3;
    let calls = 0;
    await expect(
      migrate(h, {
        source,
        batchSize,
        onBatch: async () => {
          calls += 1;
          if (calls === 2) throw Error('simulated-kill');
        },
      })
    ).rejects.toThrow('simulated-kill');
    expect(h.fake.count('transactions')).toBe(6);
    const mid = await readLiveLedgerSnapshot(OTHER_SPACE, { handle: h.fake, resolveKeys });
    expect(mid).toBeNull();

    // استئناف من نفس المصدر: يكمل من الدفعة الثالثة بلا تكرار
    const resumed = await migrate(h, { source, batchSize });
    expect(resumed.ok).toBe(true);
    expect(resumed.resumed).toBe(true);
    expect(resumed.verify?.ok).toBe(true);
    expect(h.fake.count('transactions')).toBe(source.txs.length);
    expect(h.fake.count('transaction_splits')).toBe(2);
    const db = await readLiveLedger(SPACE, { handle: h.fake, resolveKeys });
    expect(db!.txs.map((tx) => tx.id).sort()).toEqual(source.txs.map((tx) => tx.id).sort());
    expectEqualLedger(source, db!);
  });

  it('restarts from scratch when the source hash changed after an interrupted copy', async () => {
    const firstSource = makeSource();
    const h = harness();
    await expect(
      migrate(h, {
        source: firstSource,
        batchSize: 2,
        onBatch: () => {
          throw Error('kill');
        },
      })
    ).rejects.toThrow('kill');
    expect(h.fake.count('transactions')).toBe(2);

    const changed = makeSource();
    changed.txs = changed.txs.filter((tx) => tx.id !== 'inc-1');
    const second = await migrate(h, { source: changed, batchSize: 2 });
    expect({ ok: second.ok, reason: second.reason, phase: second.phase }).toEqual({ ok: true, reason: undefined, phase: 'verified' });
    expect(second.resumed).toBe(false);
    expect(second.backupKey).toBe('backup-2');
    expect(h.fake.count('transactions')).toBe(changed.txs.length);
    expectEqualLedger(changed, (await readLiveLedger(SPACE, { handle: h.fake, resolveKeys }))!);
  });

  it('refuses to copy a source with duplicate category names or dangling references, leaving target empty', async () => {
    const h = harness();
    const duplicate = makeSource();
    duplicate.categories = [...duplicate.categories, { id: 'cat-dup', name: 'طعام', kind: 'expense', color: '#000', emoji: '🍔' }];
    expect(validateMigrationSource(duplicate)).toMatch(/duplicate-category-name/);
    const failed = await migrate(h, { source: duplicate });
    expect(failed.ok).toBe(false);
    expect(failed.reason).toMatch(/duplicate-category-name/);
    expect(h.fake.count('transactions')).toBe(0);

    const dangling = makeSource();
    dangling.txs = [
      ...dangling.txs,
      { id: 'tx-bad', kind: 'expense', amount: 5, currency: 'SYP', accountId: 'missing-account', date: DAY },
    ];
    expect(validateMigrationSource(dangling)).toMatch(/dangling-account/);
    const failedRef = await migrate(h, { source: dangling });
    expect(failedRef.ok).toBe(false);
    expect(failedRef.reason).toMatch(/dangling-account/);
    expect(h.fake.count('transactions')).toBe(0);
  });

  it('aborts without touching the target when the emergency backup fails', async () => {
    const h = harness();
    const result = await migrate(h, {
      writeEmergencyBackup: async () => {
        throw Error('disk-full');
      },
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/^backup-failed/);
    expect(h.fake.count('transactions')).toBe(0);
    expect(h.fake.count('accounts')).toBe(0);
  });

  it('stops at verification and reports the exact difference when the target is tampered', async () => {
    const h = harness();
    const source = makeSource();
    expect((await migrate(h, { source })).ok).toBe(true);
    // عبث في عمود فرز المبلغ: بصمة الصف تسقط فيقرأ التحقق خطأً مغلقاً
    h.fake.patchRow('transactions', 'L:p-live:exp-1', { amount_sort_minor: 1 });
    const verify = await verifyLiveLedger(h.fake, SPACE, source, { resolveKeys });
    expect(verify.ok).toBe(false);
    expect(verify.reason).toMatch(/target-unreadable/);

    // نموذج معدَّل يدوياً: فرق الأرصدة/التقسيمات/الروابط يُكتشف بالتفصيل
    const target = await (async () => {
      const h2 = harness();
      await migrate(h2, { source });
      return (await readLiveLedger(SPACE, { handle: h2.fake, resolveKeys }))!;
    })();
    const changedBalance: DB = { ...target, txs: target.txs.map((tx) => (tx.id === 'exp-1' ? { ...tx, amount: 13_000 } : tx)) };
    const report = compareLedgers(source, changedBalance);
    expect(report.ok).toBe(false);
    expect(report.ids.transactions.changed).toContain('exp-1');
    expect(report.balances['acc-cash'].source).not.toBe(report.balances['acc-cash'].target);

    const brokenSplit: DB = {
      ...target,
      txs: target.txs.map((tx) =>
        tx.id === 'exp-1' ? { ...tx, splits: (tx.splits ?? []).slice(0, 1) } : tx
      ),
    };
    const splitReport = compareLedgers(source, brokenSplit);
    expect(splitReport.ok).toBe(false);
    expect(splitReport.splits.mismatched).toContain('exp-1');

    const brokenLink: DB = {
      ...target,
      txs: target.txs.map((tx) => (tx.id === 'payment-p1' ? { ...tx, paymentDebtId: undefined } : tx)),
    };
    const linkReport = compareLedgers(source, brokenLink);
    expect(linkReport.ok).toBe(false);
    expect(linkReport.links.mismatched.length).toBeGreaterThan(0);
  });
});

describe('v4.6.0 / M3 — row-level writes, atomicity, revisions and isolation', () => {
  async function ready(): Promise<{ h: Harness; source: DB }> {
    const h = harness();
    const source = makeSource();
    const report = await migrate(h, { source });
    expect(report.ok).toBe(true);
    const db = await readLiveLedger(SPACE, { handle: h.fake, resolveKeys });
    expect(db).not.toBeNull();
    return { h, source: db! };
  }

  it('adds one movement with its splits in a single commit, touching only the changed rows', async () => {
    const { h, source } = await ready();
    const before = await readLiveLedgerSnapshot(SPACE, { handle: h.fake, resolveKeys });
    const beforeRows = h.fake.count('transactions');
    const beforeWrites = h.fake.stats.writes;
    const newTx: Tx = {
      id: 'tx-new',
      kind: 'expense',
      amount: 4_500,
      currency: 'SYP',
      accountId: 'acc-cash',
      categoryId: 'cat-food',
      date: '2026-03-06T10:00:00.000Z',
      note: 'قهوة',
      splits: [
        { id: 'sp-new-1', categoryId: 'cat-food', amount: 3_000 },
        { id: 'sp-new-2', categoryId: 'cat-transport', amount: 1_500 },
      ],
    };
    const next: DB = { ...source, txs: [newTx, ...source.txs] };
    const result = await commitLiveLedger(SPACE, next, { handle: h.fake, resolveKeys });
    expect(result.revision).toBe((before?.revision ?? 0) + 1);
    expect(result.changed.txInserted).toBe(1);
    expect(result.changed.txUpdated).toBe(0);
    expect(result.changed.txDeleted).toBe(0);
    expect(h.fake.count('transactions')).toBe(beforeRows + 1);
    // الكتابة الصفّية: عدد الكتابات ثابت تقريباً (صف + تقسيماته + المراجعة)، لا يتناسب مع حجم الدفتر
    expect(h.fake.stats.writes - beforeWrites).toBeLessThanOrEqual(8);
    const after = await readLiveLedgerSnapshot(SPACE, { handle: h.fake, resolveKeys });
    expect(after!.revision).toBe(result.revision);
    const loaded = await readLiveLedger(SPACE, { handle: h.fake, resolveKeys });
    expect(loaded!.txs[0].id).toBe('tx-new');
    expect(loaded!.txs[0].splits).toEqual(newTx.splits);
    const report = compareLedgers(next, loaded!);
    expect(report.ok).toBe(true);
  });

  it('updates and deletes only the affected rows and keeps balances exact', async () => {
    const { h, source } = await ready();
    const edited: DB = {
      ...source,
      txs: source.txs.map((tx) =>
        tx.id === 'exp-1'
          ? {
              ...tx,
              amount: 15_000,
              note: 'غداء معدّل',
              splits: [
                { id: 'sp-1', categoryId: 'cat-food', amount: 10_000 },
                { id: 'sp-2', categoryId: 'cat-transport', amount: 5_000 },
              ],
            }
          : tx
      ),
    };
    const writesBefore = h.fake.stats.writes;
    const updated = await commitLiveLedger(SPACE, edited, { handle: h.fake, resolveKeys });
    expect(updated.changed.txUpdated).toBe(1);
    expect(h.fake.stats.writes - writesBefore).toBeLessThanOrEqual(10);
    expect((await readLiveLedger(SPACE, { handle: h.fake, resolveKeys }))!.txs.find((tx) => tx.id === 'exp-1')!.amount).toBe(15_000);

    const removed: DB = { ...edited, txs: edited.txs.filter((tx) => tx.id !== 'exp-1') };
    const deleted = await commitLiveLedger(SPACE, removed, { handle: h.fake, resolveKeys });
    expect(deleted.changed.txDeleted).toBe(1);
    const after = await readLiveLedger(SPACE, { handle: h.fake, resolveKeys });
    expect(after!.txs.some((tx) => tx.id === 'exp-1')).toBe(false);
    expect(h.fake.count('transaction_splits')).toBe(0);
    expectEqualLedger(removed, after!);
  });

  it('deletes and re-inserts a transfer group atomically as a single commit', async () => {
    const { h, source } = await ready();
    const group = source.txs.filter((tx) => tx.transferGroupId === 'tr-1');
    expect(group).toHaveLength(3);
    const withoutGroup: DB = { ...source, txs: source.txs.filter((tx) => tx.transferGroupId !== 'tr-1') };
    const result = await commitLiveLedger(SPACE, withoutGroup, { handle: h.fake, resolveKeys });
    expect(result.changed.txDeleted).toBe(3);
    expect(h.fake.count('transactions')).toBe(source.txs.length - 3);

    const withGroup: DB = { ...withoutGroup, txs: [...withoutGroup.txs, ...group] };
    const back = await commitLiveLedger(SPACE, withGroup, { handle: h.fake, resolveKeys });
    expect(back.changed.txInserted).toBe(3);
    const loaded = await readLiveLedger(SPACE, { handle: h.fake, resolveKeys });
    expectEqualLedger(source, loaded!);
  });

  it('undo restores a deleted transfer group exactly (rows, splits, links) with no duplication', async () => {
    const { h, source } = await ready();
    const groupKeyOf = (tx: Tx): string => tx.transferGroupId ?? tx.id;
    const removed: DB = { ...source, txs: source.txs.filter((tx) => groupKeyOf(tx) !== 'tr-1') };
    const deletion = await commitLiveLedger(SPACE, removed, { handle: h.fake, resolveKeys });
    expect(deletion.changed.txDeleted).toBe(3);
    const afterDelete = await readLiveLedger(SPACE, { handle: h.fake, resolveKeys });
    expect(afterDelete!.txs.some((tx) => groupKeyOf(tx) === 'tr-1')).toBe(false);

    const undoDb: DB = {
      ...afterDelete!,
      txs: restoreRows(afterDelete!.txs, source.txs, (row) => groupKeyOf(row) === 'tr-1'),
    };
    const undo = await commitLiveLedger(SPACE, undoDb, { handle: h.fake, resolveKeys });
    expect(undo.changed.txInserted).toBe(3);
    const restored = await readLiveLedger(SPACE, { handle: h.fake, resolveKeys });
    expectEqualLedger(source, restored!);
    expect(h.fake.count('transactions')).toBe(source.txs.length);
    expect(restored!.txs.filter((tx) => tx.transferGroupId === 'tr-1')).toHaveLength(3);
    expect(restored!.txs.filter((tx) => tx.affectsBalance === false)).toHaveLength(2);
    expect(restored!.txs.find((tx) => tx.id === 'tr-1')?.transferFx?.commissionMinor).toBe(100);

    // تراجع ثانٍ بالحالة نفسها لا يضيف صفاً (idempotent)
    const again = await commitLiveLedger(
      SPACE,
      { ...restored!, txs: restoreRows(restored!.txs, source.txs, (row) => groupKeyOf(row) === 'tr-1') },
      { handle: h.fake, resolveKeys }
    );
    expect(again.changed.txInserted).toBe(0);
    expect(h.fake.count('transactions')).toBe(source.txs.length);
  });

  it('rolls the whole transaction back on a mid-write failure and keeps the previous revision', async () => {
    const { h, source } = await ready();
    const beforeSnap = await readLiveLedgerSnapshot(SPACE, { handle: h.fake, resolveKeys });
    const newTx: Tx = {
      id: 'tx-fail',
      kind: 'expense',
      amount: 999,
      currency: 'SYP',
      accountId: 'acc-cash',
      categoryId: 'cat-food',
      date: '2026-03-07T10:00:00.000Z',
      splits: [
        { id: 'sp-fail-1', categoryId: 'cat-food', amount: 500 },
        { id: 'sp-fail-2', categoryId: 'cat-transport', amount: 499 },
      ],
    };
    h.fake.armFailureAtWrite(2);
    await expect(
      commitLiveLedger(SPACE, { ...source, txs: [newTx, ...source.txs] }, { handle: h.fake, resolveKeys })
    ).rejects.toThrow('simulated-crash');
    h.fake.disarmFailure();
    __resetLiveLedgerForTests();
    const afterSnap = await readLiveLedgerSnapshot(SPACE, { handle: h.fake, resolveKeys });
    expect(afterSnap!.revision).toBe(beforeSnap!.revision);
    expect(afterSnap!.db.txs.some((tx) => tx.id === 'tx-fail')).toBe(false);
    expect(afterSnap!.db.txs).toEqual(beforeSnap!.db.txs);

    // إعادة المحاولة بعد الفشل تنجح مرة واحدة
    const retried = await commitLiveLedger(SPACE, { ...source, txs: [newTx, ...source.txs] }, { handle: h.fake, resolveKeys });
    expect(retried.revision).toBe(afterSnap!.revision + 1);
    expect(h.fake.count('transactions')).toBe(source.txs.length + 1);
  });

  it('increments revisions monotonically and refuses a stale or late writer', async () => {
    const { h, source } = await ready();
    const snap = await readLiveLedgerSnapshot(SPACE, { handle: h.fake, resolveKeys });
    const baseline = snap!.revision;
    const next = { ...source, settings: { ...source.settings, hideAmounts: true } };
    const first = await commitLiveLedger(SPACE, next, { handle: h.fake, resolveKeys });
    expect(first.revision).toBe(baseline + 1);

    // كتابة متأخرة تحمل المراجعة القديمة تُرفض ولا تغيّر شيئاً
    const stale: DB = { ...source, txs: [], settings: source.settings };
    await expect(
      commitLiveLedger(SPACE, stale, { handle: h.fake, resolveKeys, expectedRevision: baseline })
    ).rejects.toBeInstanceOf(LiveLedgerConflictError);
    const after = await readLiveLedger(SPACE, { handle: h.fake, resolveKeys });
    expect(after!.txs.length).toBe(source.txs.length);
    expect(after!.settings.hideAmounts).toBe(true);

    // مراجعة تخزين أحدث من اللقطة (كاتب خارجي) تُرفض أيضاً
    const state = h.fake.findRow('live_ledger_state', SPACE) as { revision: number };
    expect(state.revision).toBe(baseline + 1);
    h.fake.patchRow('live_ledger_state', SPACE, { revision: state.revision + 5 });
    await expect(commitLiveLedger(SPACE, next, { handle: h.fake, resolveKeys })).rejects.toBeInstanceOf(
      LiveLedgerConflictError
    );
  });

  it('preserves account order, settings, recurring rules and meta-only links in one diff', async () => {
    const { h, source } = await ready();
    const reordered: DB = {
      ...source,
      accounts: [...source.accounts].reverse(),
      categories: [...source.categories].reverse(),
      ledgerSources: ['a', 'b'],
      debts: source.debts.map((debt) => (debt.id === 'debt-2' ? { ...debt, hasLinkedPayments: true } : debt)),
      settings: { ...source.settings, hideAmounts: true, hasChosenLanguage: false, theme: 'system' },
      recurring: [...source.recurring, { id: 'rec-3', kind: 'expense', name: 'إنترنت', amount: 50_000, currency: 'SYP', accountId: 'acc-cash' }],
    };
    const result = await commitLiveLedger(SPACE, reordered, { handle: h.fake, resolveKeys });
    expect(result.changed.settingsChanged).toBe(true);
    expect(result.changed.recurringChanged).toBe(true);
    expect(result.changed.metaChanged).toBe(true);
    expect(result.changed.txInserted + result.changed.txUpdated).toBe(0);
    const loaded = await readLiveLedger(SPACE, { handle: h.fake, resolveKeys });
    expect(loaded!.accounts.map((a) => a.id)).toEqual(reordered.accounts.map((a) => a.id));
    expect(loaded!.categories.map((c) => c.id)).toEqual(reordered.categories.map((c) => c.id));
    expect(loaded!.ledgerSources).toEqual(['a', 'b']);
    expect(loaded!.debts.find((d) => d.id === 'debt-2')?.hasLinkedPayments).toBe(true);
    expect(loaded!.settings).toEqual(reordered.settings);
    expect(loaded!.recurring).toEqual(reordered.recurring);
    expectEqualLedger(reordered, loaded!);
  });

  it('keeps spaces isolated: writing one space never touches another and purge removes only its rows', async () => {
    const h = harness();
    const sourceA = makeSource();
    const sourceB: DB = {
      ...makeSource(),
      ledgerSources: undefined,
      txs: [
        { id: 'b-exp', kind: 'expense', amount: 77, currency: 'SYP', accountId: 'acc-cash', categoryId: 'cat-food', date: '2026-03-09T10:00:00.000Z' },
      ],
      debts: [],
      goals: [],
      budgets: [],
      recurring: [],
      rateHistory: [],
    };
    expect((await migrate(h, { spaceId: SPACE, source: sourceA })).ok).toBe(true);
    expect((await migrate(h, { spaceId: OTHER_SPACE, source: sourceB })).ok).toBe(true);
    const rowsA = h.fake.count('transactions');

    const nextB: DB = {
      ...sourceB,
      txs: [
        ...sourceB.txs.map((tx) => ({ ...tx, amount: 88 })),
        { ...sourceB.txs[0], id: 'b-exp-2', amount: 55 },
      ],
    };
    await commitLiveLedger(OTHER_SPACE, nextB, { handle: h.fake, resolveKeys });
    expect(h.fake.count('transactions')).toBe(rowsA + 1);
    const loadedA = await readLiveLedger(SPACE, { handle: h.fake, resolveKeys });
    expect(loadedA!.txs.length).toBe(sourceA.txs.length);

    await purgeLiveLedgerSpace(OTHER_SPACE, { handle: h.fake, resolveKeys });
    expect(await readLiveLedger(OTHER_SPACE, { handle: h.fake, resolveKeys })).toBeNull();
    const stillA = await readLiveLedger(SPACE, { handle: h.fake, resolveKeys });
    expect(stillA!.txs.length).toBe(sourceA.txs.length);
    expectEqualLedger(sourceA, stillA!);
  });

  it('activates only after a verified migration and rolls back only after a verified copy', async () => {
    const h = harness();
    const source = makeSource();
    const flags: Array<{ space: string; source: string }> = [];
    const setSource = async (space: string, next: 'sqlite' | 'async') => {
      flags.push({ space, source: next });
    };
    // قبل الترحيل: لا تفعيل
    const tooEarly = await activateLiveLedger(SPACE, source, { handle: h.fake, resolveKeys, setSource });
    expect(tooEarly.ok).toBe(false);
    expect(tooEarly.reason).toBe('migration-not-verified');
    expect(flags).toEqual([]);

    expect((await migrate(h, { source })).ok).toBe(true);
    const activation = await activateLiveLedger(SPACE, source, { handle: h.fake, resolveKeys, setSource });
    expect(activation.ok).toBe(true);
    expect(flags).toEqual([{ space: SPACE, source: 'sqlite' }]);

    await expect(rollbackLiveLedger(SPACE, { handle: h.fake, resolveKeys, setSource }))
      .rejects.toThrow('rollback-sync-required');
    expect(flags).toEqual([{ space: SPACE, source: 'sqlite' }]);

    await expect(rollbackLiveLedger(SPACE, {
      handle: h.fake, resolveKeys, setSource,
      syncToLegacy: async (snapshot) => {
        expectEqualLedger(source, snapshot);
        expect(flags).toEqual([{ space: SPACE, source: 'sqlite' }]);
      },
    })).resolves.toEqual({ synced: true });
    expect(flags).toEqual([
      { space: SPACE, source: 'sqlite' },
      { space: SPACE, source: 'async' },
    ]);
    // Rollback does not delete the SQLite source rows.
    expect(h.fake.count('transactions')).toBe(source.txs.length);
    expect((await verifyLiveLedger(h.fake, SPACE, source, { resolveKeys })).ok).toBe(true);
  });

  it('builds stable metadata that round-trips through a fresh read', async () => {
    const { h, source } = await ready();
    const meta = buildLiveMeta(source);
    const loaded = await readLiveLedger(SPACE, { handle: h.fake, resolveKeys });
    expect(buildLiveMeta(loaded!)).toEqual(meta);
    expect(meta.txLinks?.['payment-p1']).toEqual({ paymentDebtId: 'debt-1', paymentSpaceId: SPACE });
    expect(meta.debtLinked).toEqual(['debt-1']);
    expect(meta.ledgerSources).toEqual(['joined-space']);
  });
});
