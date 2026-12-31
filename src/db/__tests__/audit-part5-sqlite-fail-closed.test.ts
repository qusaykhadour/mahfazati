// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { LiveLedgerCard } from '../../components/LiveLedgerCard';
import { decryptText } from '../../lib/guarded-crypt';
import {
  __resetLiveLedgerForTests,
  __setLiveLedgerHandleForTests,
  buildLiveMeta,
  rollbackLiveLedger,
} from '../live-ledger';
import { markLedgerVerified } from '../../lib/ledger-commit';
import {
  getLedgerSource,
  LEDGER_SOURCE_KEY,
  LEGACY_LEDGER_SPACE,
  readLedgerSourceMap,
  setLedgerSource,
} from '../../lib/ledger-source';
import {
  freshDB,
  LEGACY_KEY,
  loadDB,
  rollbackSqliteLedgerToAsync,
  saveDB,
  setProfileScope,
} from '../../lib/storage';

jest.mock('@react-native-async-storage/async-storage', () => {
  const items = new Map<string, string>();
  return {
    getItem: async (key: string) => items.get(key) ?? null,
    setItem: async (key: string, value: string) => { items.set(key, value); },
    removeItem: async (key: string) => { items.delete(key); },
    clear: async () => { items.clear(); },
  };
});

jest.mock('react-native', () => ({ ...jest.requireActual('react-native'), Platform: { OS: 'android' } }));
jest.mock('../../components/AppText', () => ({ Text: 'LedgerText' }));
jest.mock('../../components/ui', () => ({
  Btn: 'LedgerButton', Card: 'LedgerCard', SectionTitle: 'LedgerTitle',
  useAppLayout: () => ({}), useTheme: () => ({}),
}));
jest.mock('../../lib/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
jest.mock('../../lib/store', () => {
  const reloadActiveProfile = jest.fn(async () => undefined);
  return { useStore: () => ({ reloadActiveProfile }) };
});
jest.mock('../../lib/confirm-queue', () => ({ requestConfirm: async () => true }));

jest.mock('../repositories', () => ({
  createRepositories: jest.fn(),
  loadRecurringRules: jest.fn(async () => []),
}));

jest.mock('../sqlite-crypto', () => ({ ensureSpaceCryptoKeys: jest.fn(async () => ({})) }));

jest.mock('../../lib/guarded-crypt', () => ({
  setCryptProfileScope: jest.fn(),
  getRecoveryStorageKey: jest.fn(() => 'test.recovery'),
  isEncryptedPayload: jest.fn((value: string) => value.startsWith('test-encrypted:')),
  encryptText: jest.fn(async (text: string) => `test-encrypted:${text}`),
  decryptText: jest.fn(async (text: string) => text.slice('test-encrypted:'.length)),
  encryptRecovery: jest.fn(async (text: string) => `test-recovery:${text}`),
}));

jest.mock('../../lib/backups', () => ({
  setBackupProfileScope: jest.fn(),
  saveDailyBackup: jest.fn(async () => undefined),
}));

const SOURCE = JSON.stringify({ [LEGACY_LEDGER_SPACE]: 'sqlite', sibling: 'sqlite' });
const previous = () => JSON.stringify({ ...freshDB(), txs: [] });

function useSqliteSnapshot({ missing = false, unreadable = false, incomplete = false, droppedTx = false,
  missingSettings = false } = {}) {
  const latest = freshDB();
  latest.txs.push({
    id: 'latest-tx', accountId: latest.accounts[0].id, currency: 'SYP',
    kind: 'income', amount: 500, date: '2026-12-31T00:00:00.000Z',
  });
  const meta = buildLiveMeta(latest);
  if (incomplete) delete meta.order?.accounts;
  const repositories = jest.requireMock('../repositories');
  repositories.createRepositories.mockReturnValue({
    accounts: { list: async () => latest.accounts },
    budgetGoals: {
      listCategories: async () => latest.categories,
      listBudgets: async () => latest.budgets,
      listGoals: async () => latest.goals,
    },
    debts: { list: async () => latest.debts },
    tx: { list: async () => ({ items: latest.txs }) },
    rates: { getRateHistory: async () => latest.rateHistory, getSettings: async () => latest.settings },
  });
  const handle = {
    execAsync: jest.fn(async () => undefined),
    runAsync: jest.fn(),
    getFirstAsync: jest.fn(async (sql: string) => {
      if (sql.includes('FROM live_ledger_state')) {
        if (unreadable) throw Error('sqlite-read-failed');
        return missing ? null : { revision: 1 };
      }
      if (sql.includes('FROM live_ledger_meta')) return { meta_json: JSON.stringify(meta) };
      if (sql.includes('FROM app_settings')) return missingSettings ? null : { space_id: LEGACY_LEDGER_SPACE };
      throw Error(`Unexpected query: ${sql}`);
    }),
    getAllAsync: jest.fn(async (sql: string) => {
      if (sql.includes('FROM transactions')) return droppedTx ? [...latest.txs, { id: 'omitted-tx' }] : latest.txs;
      if (sql.includes('FROM transaction_splits')) return [];
      throw Error(`Unexpected query: ${sql}`);
    }),
  };
  __setLiveLedgerHandleForTests(handle as unknown as Parameters<typeof __setLiveLedgerHandleForTests>[0]);
  return { handle, latest };
}

beforeEach(async () => {
  await AsyncStorage.clear();
  setProfileScope(null);
  markLedgerVerified(null);
  __resetLiveLedgerForTests();
});

afterEach(() => {
  jest.restoreAllMocks();
  __setLiveLedgerHandleForTests(null);
});

describe('audit part 5: fail-closed live ledger rollback', () => {
  it.each([
    ['missing state row (null)', { missing: true }],
    ['SQLite read exception', { unreadable: true }],
    ['incomplete metadata', { incomplete: true }],
    ['missing settings rows', { missingSettings: true }],
    ['transaction missing from the extracted snapshot', { droppedTx: true }],
  ])('preserves the source and both stores for %s', async (_name, failure) => {
    const { handle } = useSqliteSnapshot(failure);
    const oldPayload = previous();
    await AsyncStorage.setItem(LEDGER_SOURCE_KEY, SOURCE);
    await AsyncStorage.setItem(LEGACY_KEY, oldPayload);
    const write = jest.spyOn(AsyncStorage, 'setItem');
    const remove = jest.spyOn(AsyncStorage, 'removeItem');
    write.mockClear();
    remove.mockClear();

    expect(await rollbackSqliteLedgerToAsync()).toMatchObject({ ok: false, synced: false });
    expect(await getLedgerSource(null)).toBe('sqlite');
    expect(await AsyncStorage.getItem(LEDGER_SOURCE_KEY)).toBe(SOURCE);
    expect(await AsyncStorage.getItem(LEGACY_KEY)).toBe(oldPayload);
    expect(write).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(handle.runAsync).not.toHaveBeenCalled();
  });

  it('cannot flip an active source with the lower-level API without syncing', async () => {
    await AsyncStorage.setItem(LEDGER_SOURCE_KEY, SOURCE);
    await expect(rollbackLiveLedger(LEGACY_LEDGER_SPACE)).rejects.toThrow();
    expect(await getLedgerSource(null)).toBe('sqlite');
  });

  it('does not touch the routing map if already using standard storage', async () => {
    const validMap = JSON.stringify({ sibling: 'sqlite' });
    await AsyncStorage.setItem(LEDGER_SOURCE_KEY, validMap);
    const write = jest.spyOn(AsyncStorage, 'setItem');
    write.mockClear();
    expect(await rollbackSqliteLedgerToAsync()).toMatchObject({ ok: true, synced: false });
    expect(write).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(LEDGER_SOURCE_KEY)).toBe(validMap);
  });

  it('retains the SQLite source if the stored payload cannot be read back', async () => {
    useSqliteSnapshot();
    await AsyncStorage.setItem(LEDGER_SOURCE_KEY, SOURCE);
    const getItem = AsyncStorage.getItem.bind(AsyncStorage);
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async key => {
      if (key === LEGACY_KEY) throw Error('destination-unreadable');
      return getItem(key);
    });
    expect(await rollbackSqliteLedgerToAsync()).toMatchObject({ ok: false, synced: false });
    expect(await AsyncStorage.getItem(LEDGER_SOURCE_KEY)).toBe(SOURCE);
  });

  it('does not overwrite the legacy payload if the encrypted copy does not round-trip', async () => {
    useSqliteSnapshot();
    const oldPayload = previous();
    await AsyncStorage.setItem(LEGACY_KEY, oldPayload);
    await AsyncStorage.setItem(LEDGER_SOURCE_KEY, SOURCE);
    jest.mocked(decryptText).mockResolvedValueOnce('{}');

    expect(await rollbackSqliteLedgerToAsync()).toMatchObject({ ok: false, synced: false });
    expect(await AsyncStorage.getItem(LEGACY_KEY)).toBe(oldPayload);
    expect(await getLedgerSource(null)).toBe('sqlite');
  });

  it('switches only after a complete encrypted copy and leaves sibling routing intact', async () => {
    const { latest } = useSqliteSnapshot();
    await AsyncStorage.setItem(LEDGER_SOURCE_KEY, SOURCE);
    expect(await rollbackSqliteLedgerToAsync()).toMatchObject({ ok: true, synced: true });
    const payload = await AsyncStorage.getItem(LEGACY_KEY);
    expect(payload).toMatch(/^test-encrypted:/);
    expect(JSON.parse(payload!.slice('test-encrypted:'.length))).toEqual(latest);
    expect(await readLedgerSourceMap()).toEqual({ sibling: 'sqlite' });
  });
});

describe('audit part 5: ledger-source map rejects ambiguous routing', () => {
  it.each(['', '{', 'null', '[]', '{"legacy-space":"invalid","sibling":"sqlite"}',
    '{"legacy-space":"sqlite","sibling":"invalid"}'])('rejects corrupt map %j in reads and writes', async raw => {
    await AsyncStorage.setItem(LEDGER_SOURCE_KEY, raw);
    await expect(getLedgerSource(null)).rejects.toThrow();
    await expect(setLedgerSource(null, 'async')).rejects.toThrow();
    expect(await AsyncStorage.getItem(LEDGER_SOURCE_KEY)).toBe(raw);
  });

  it('defaults normally only when the map or the space entry is absent', async () => {
    expect(await getLedgerSource(null)).toBe('async');
    await AsyncStorage.setItem(LEDGER_SOURCE_KEY, '{"sibling":"sqlite"}');
    expect(await getLedgerSource(null)).toBe('async');
    expect(await getLedgerSource('sibling')).toBe('sqlite');
  });

  it('rejects a transient flag read failure without trying a second read to clear it', async () => {
    await AsyncStorage.setItem(LEDGER_SOURCE_KEY, SOURCE);
    const getItem = AsyncStorage.getItem.bind(AsyncStorage);
    let rejectFlagRead = true;
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async key => {
      if (key === LEDGER_SOURCE_KEY && rejectFlagRead) {
        rejectFlagRead = false;
        throw Error('source-read-failed');
      }
      return getItem(key);
    });
    expect(await rollbackSqliteLedgerToAsync()).toMatchObject({ ok: false, synced: false });
    expect(await getLedgerSource(null)).toBe('sqlite');
  });

  it('does not route a regular save or load to an old payload when the map is unreadable', async () => {
    await AsyncStorage.setItem(LEDGER_SOURCE_KEY, '{');
    await AsyncStorage.setItem(LEGACY_KEY, previous());
    const read = jest.spyOn(AsyncStorage, 'getItem');
    const write = jest.spyOn(AsyncStorage, 'setItem');
    read.mockClear();
    write.mockClear();
    await expect(saveDB(freshDB())).rejects.toThrow();
    expect(await loadDB({ explicitReload: true })).toMatchObject({ ok: false, error: 'snapshot-unavailable' });
    expect(read).not.toHaveBeenCalledWith(LEGACY_KEY);
    expect(write).not.toHaveBeenCalled();
  });

  it('rejects a write verification that matches the target but loses a sibling', async () => {
    await AsyncStorage.setItem(LEDGER_SOURCE_KEY, SOURCE);
    const setItem = AsyncStorage.setItem.bind(AsyncStorage);
    jest.spyOn(AsyncStorage, 'setItem').mockImplementationOnce((key) => setItem(key, '{}'));
    await expect(setLedgerSource(null, 'async')).rejects.toThrow();
    await expect(getLedgerSource('sibling')).rejects.toThrow();
    await setItem(LEDGER_SOURCE_KEY, SOURCE);
    expect(await getLedgerSource('sibling')).toBe('sqlite');
  });

  it('does not lose one space flag when two spaces are enabled concurrently', async () => {
    await Promise.all([setLedgerSource('first', 'sqlite'), setLedgerSource('second', 'sqlite')]);
    expect(await readLedgerSourceMap()).toEqual({ first: 'sqlite', second: 'sqlite' });
  });
});

describe('audit part 5: Settings does not claim false success', () => {
  let card: ReactTestRenderer;

  async function mountCard(): Promise<void> {
    await act(async () => { card = create(createElement(LiveLedgerCard)); });
  }

  afterEach(async () => {
    await act(async () => { card?.unmount(); });
  });

  it('shows a rollback error without reloading or displaying success for a missing SQLite snapshot', async () => {
    useSqliteSnapshot({ missing: true });
    await AsyncStorage.setItem(LEDGER_SOURCE_KEY, SOURCE);
    await mountCard();

    await act(async () => { card.root.findByProps({ label: 'ledger.rollbackBtn' }).props.onPress(); });

    expect(card.root.findByProps({ children: 'ledger.rollbackFailed' })).toBeTruthy();
    expect(card.root.findAllByProps({ children: 'ledger.rollbackSuccess' })).toHaveLength(0);
    expect(card.root.findByProps({ children: 'ledger.modeSqlite' })).toBeTruthy();
    expect(jest.requireMock('../../lib/store').useStore().reloadActiveProfile).not.toHaveBeenCalled();
  });

  it('does not offer either action or show standard mode when the source is unreadable', async () => {
    await AsyncStorage.setItem(LEDGER_SOURCE_KEY, '{');
    await mountCard();

    expect(card.root.findByProps({ children: 'ledger.sourceUnavailable' })).toBeTruthy();
    expect(card.root.findAllByProps({ children: 'ledger.modeAsync' })).toHaveLength(0);
    expect(card.root.findAllByProps({ label: 'ledger.activateBtn' })).toHaveLength(0);
    expect(card.root.findAllByProps({ label: 'ledger.rollbackBtn' })).toHaveLength(0);
  });
});
