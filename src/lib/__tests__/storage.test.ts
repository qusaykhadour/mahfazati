import { parseImportedDB, defaultDB, isValidDueDate } from '../storage';

describe('storage import sanitization', () => {
  it('round-trips archived records, valid due dates, and transfer endpoints', () => {
    const db = defaultDB();
    db.accounts = [
      { id: 'archived', name: 'قديم', kind: 'cash', currency: 'SYP', opening: 1000, archived: true },
      { id: 'active', name: 'حالي', kind: 'bank', currency: 'USD', opening: 0, archived: false },
    ];
    db.debts = [
      {
        id: 'debt',
        direction: 'owed',
        person: 'أحمد',
        amount: 5000,
        paid: 1000,
        currency: 'SYP',
        date: '2026-11-01',
        dueDate: '2026-12-31T23:59:00Z',
        archived: true,
      },
    ];
    db.txs = [
      {
        id: 'transfer',
        kind: 'transfer',
        amount: 3000,
        currency: 'SYP',
        accountId: 'archived',
        toAccountId: 'active',
        toAmount: 20,
        date: '2026-11-02',
      },
    ];

    const imported = parseImportedDB(JSON.stringify(db));
    expect(imported.accounts.map((account) => account.archived)).toEqual([true, false]);
    expect(imported.debts[0]).toMatchObject({
      dueDate: '2026-12-31T23:59:00Z',
      archived: true,
    });
    expect(imported.txs[0]).toMatchObject({
      kind: 'transfer',
      accountId: 'archived',
      toAccountId: 'active',
      toAmount: 20,
    });
  });

  it('rejects invalid due dates without discarding the debt', () => {
    const db = defaultDB();
    const invalidDebt = {
        id: 'debt',
        direction: 'owing',
        person: 'ليلى',
        amount: 1000,
        paid: 0,
        currency: 'SYP',
        date: '2026-11-01',
        dueDate: '2026-02-30',
        archived: 'true',
      };
    const imported = parseImportedDB(JSON.stringify({
      ...db,
      debts: [
        invalidDebt,
      ],
    }));
    expect(imported.debts[0]).not.toHaveProperty('dueDate');
    expect(imported.debts[0]).not.toHaveProperty('archived');
  });

  it('validates calendar dates in date-only and ISO datetime formats', () => {
    expect(isValidDueDate('2026-12-31')).toBe(true);
    expect(isValidDueDate('2026-12-31T23:59:00Z')).toBe(true);
    expect(isValidDueDate('2026-02-30')).toBe(false);
    expect(isValidDueDate('2026-12-31T23:59:00')).toBe(false);
  });
});
