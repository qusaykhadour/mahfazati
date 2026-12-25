// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { HIDDEN_AMOUNT } from '../privacy';
import { defaultDB } from '../storage';
import ar from '../i18n/ar.json';
import en from '../i18n/en.json';
import { LocalInsightsCard } from '../../components/LocalInsightsCard';
import { LiveLedgerCard } from '../../components/LiveLedgerCard';

let mockLocale: 'ar' | 'en' = 'ar';
const mockReload = jest.fn(async () => undefined);
const mockConfirm = jest.fn(async () => true);
let mockSupported = true;
const mockGetSource = jest.fn(async () => 'async' as 'async' | 'sqlite');
const mockMigrate = jest.fn(async () => ({ ok: true }));
const mockActivate = jest.fn(async () => ({ ok: true }));
const mockRollback = jest.fn(async () => ({ ok: true, synced: true }));

jest.mock('react-native', () => ({
  Platform: { OS: 'android', select: (x: Record<string, unknown>) => x.android ?? x.default },
  View: 'View',
  Text: 'Text',
  Pressable: 'Pressable',
  ActivityIndicator: 'ActivityIndicator',
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s },
}));

jest.mock('../../components/AppText', () => ({ Text: 'Text' }));
jest.mock('../../components/ui', () => ({
  Btn: (props: { label: string; onPress?: () => void }) =>
    require('react').createElement('Pressable', { accessibilityLabel: props.label, onPress: props.onPress },
      require('react').createElement('Text', null, props.label)),
  Card: ({ children }: React.PropsWithChildren) => require('react').createElement('View', null, children),
  SectionTitle: ({ children }: React.PropsWithChildren) => require('react').createElement('Text', null, children),
  useTheme: () => ({
    text: '#111111',
    muted: '#666666',
    primary: '#0D9488',
    expense: '#DC2626',
    income: '#059669',
    cardAlt: '#F3F4F6',
    border: '#D1D5DB',
  }),
  useAppLayout: () => ({
    textStyle: { textAlign: mockLocale === 'ar' ? 'right' : 'left' },
    rowStyle: { flexDirection: mockLocale === 'ar' ? 'row-reverse' : 'row' },
    isRTL: mockLocale === 'ar',
  }),
}));

jest.mock('../i18n', () => ({
  useI18n: () => {
    const dict = (mockLocale === 'ar' ? ar : en) as Record<string, string>;
    return {
      locale: mockLocale,
      t: (key: string, params?: Record<string, string | number>) => {
        let out = dict[key] ?? key;
        if (params) {
          for (const [k, v] of Object.entries(params)) out = out.replace(`{${k}}`, String(v));
        }
        return out;
      },
    };
  },
}));

jest.mock('../store', () => ({
  useStore: () => ({ reloadActiveProfile: mockReload }),
}));

jest.mock('../confirm-queue', () => ({
  requestConfirm: () => mockConfirm(),
}));

jest.mock('../ledger-source', () => ({
  isLiveLedgerSupported: () => mockSupported,
}));

jest.mock('../storage', () => {
  const actual = jest.requireActual('../storage');
  return {
    ...actual,
    getActiveLedgerSource: () => mockGetSource(),
    migrateActiveSpaceToSqliteLedger: () => mockMigrate(),
    activateSqliteLedgerAfterVerification: () => mockActivate(),
    rollbackSqliteLedgerToAsync: () => mockRollback(),
  };
});

function buildSampleDb() {
  const db = defaultDB();
  const base = Date.UTC(2026, 10, 1, 12, 0, 0);
  db.txs = [
    {
      id: 't1',
      kind: 'income',
      amount: 987654,
      currency: 'SYP',
      accountId: db.accounts[0]?.id ?? 'acc-cash',
      categoryId: db.categories[0]?.id ?? 'cat-salary',
      date: new Date(base).toISOString(),
      note: 'Salary',
    },
    {
      id: 't2',
      kind: 'expense',
      amount: 123456,
      currency: 'SYP',
      accountId: db.accounts[0]?.id ?? 'acc-cash',
      categoryId: db.categories[0]?.id ?? 'cat-food',
      date: new Date(base + 35 * 86_400_000).toISOString(),
      note: 'Groceries',
    },
  ];
  return db;
}

describe('v4.6.4 LocalInsightsCard', () => {
  beforeEach(() => {
    mockLocale = 'ar';
  });

  it('strictly hides every numeric insight value behind ••••• when hide=true (including accessibility labels)', async () => {
    const db = buildSampleDb();
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<LocalInsightsCard db={db} spaceId="s1" hide />);
    });
    const tree = JSON.stringify(renderer.toJSON());
    expect(tree).toContain(HIDDEN_AMOUNT);
    expect(tree).not.toContain('987,654');
    expect(tree).not.toContain('987654');
    expect(tree).not.toContain('123,456');
    expect(tree).not.toContain('123456');
    expect(tree).toContain(ar['insights.card.hiddenLabel']);
    renderer.unmount();
  });

  it('renders offline badge, insights in ar/en, and re-analyzes on press when hide=false', async () => {
    const db = buildSampleDb();
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<LocalInsightsCard db={db} spaceId="s1" hide={false} />);
    });
    const arTree = JSON.stringify(renderer.toJSON());
    expect(arTree).toContain(ar['insights.card.localBadge']);
    expect(arTree).toContain('123,456');

    const btn = renderer.root.findByProps({ accessibilityLabel: ar['insights.card.reanalyze'] });
    await act(async () => {
      btn.props.onPress();
    });
    expect(JSON.stringify(renderer.toJSON())).toContain(ar['insights.card.localBadge']);
    renderer.unmount();

    mockLocale = 'en';
    await act(async () => {
      renderer = TestRenderer.create(<LocalInsightsCard db={db} spaceId="s1" hide={false} />);
    });
    const enTree = JSON.stringify(renderer.toJSON());
    expect(enTree).toContain(en['insights.card.localBadge']);
    expect(enTree).toContain('Cash flow');
    renderer.unmount();
  });
});

describe('v4.6.4 LiveLedgerCard', () => {
  beforeEach(() => {
    mockLocale = 'ar';
    mockSupported = true;
    mockGetSource.mockReset().mockResolvedValue('async');
    mockMigrate.mockReset().mockResolvedValue({ ok: true });
    mockActivate.mockReset().mockResolvedValue({ ok: true });
    mockRollback.mockReset().mockResolvedValue({ ok: true, synced: true });
    mockReload.mockReset().mockResolvedValue(undefined);
    mockConfirm.mockReset().mockResolvedValue(true);
  });

  it('migrates, verifies, activates, and reloads active profile', async () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<LiveLedgerCard />);
    });
    expect(JSON.stringify(renderer.toJSON())).toContain(ar['ledger.modeAsync']);
    const btn = renderer.root.findByProps({ accessibilityLabel: ar['ledger.activateBtn'] });
    await act(async () => {
      btn.props.onPress();
    });
    expect(mockMigrate).toHaveBeenCalledTimes(1);
    expect(mockActivate).toHaveBeenCalledTimes(1);
    expect(mockReload).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(renderer.toJSON())).toContain(ar['ledger.modeSqlite']);
    renderer.unmount();
  });

  it('keeps sqlite active when rollback fails', async () => {
    mockGetSource.mockResolvedValue('sqlite');
    mockRollback.mockResolvedValue({ ok: false, synced: false });
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<LiveLedgerCard />);
    });
    expect(JSON.stringify(renderer.toJSON())).toContain(ar['ledger.modeSqlite']);
    const btn = renderer.root.findByProps({ accessibilityLabel: ar['ledger.rollbackBtn'] });
    await act(async () => {
      btn.props.onPress();
    });
    expect(mockRollback).toHaveBeenCalledTimes(1);
    expect(mockReload).not.toHaveBeenCalled();
    expect(JSON.stringify(renderer.toJSON())).toContain(ar['ledger.rollbackFailed']);
    expect(JSON.stringify(renderer.toJSON())).toContain(ar['ledger.modeSqlite']);
    renderer.unmount();
  });

  it('shows native-only note on web', async () => {
    mockSupported = false;
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<LiveLedgerCard />);
    });
    expect(JSON.stringify(renderer.toJSON())).toContain(ar['ledger.webUnsupported']);
    renderer.unmount();
  });
});

describe('v4.6.4 PIN error keys parity', () => {
  it('defines distinct ar/en messages for all PIN failure codes', () => {
    for (const key of [
      'security.pin.bootstrapFailed',
      'security.pin.busy',
      'security.pin.storeFailed',
      'security.pin.insecureWeb',
    ] as const) {
      expect(typeof ar[key]).toBe('string');
      expect(ar[key].length).toBeGreaterThan(10);
      expect(typeof en[key]).toBe('string');
      expect(en[key].length).toBeGreaterThan(10);
    }
  });
});
