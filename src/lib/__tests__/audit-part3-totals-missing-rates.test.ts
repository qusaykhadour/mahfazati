// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import AccountsScreen from '../../app/accounts';
import ReportsScreen from '../../app/reports';
import { RoyalBalanceCard, summarizeWealth } from '../../components/RoyalBalanceCard';
import { setTranslateLocale, t } from '../i18n/translate';
import { HIDDEN_AMOUNT } from '../privacy';
import { todayMonthKey } from '../selectors';
import type { Account, DB, RateQuote, Settings, Tx } from '../types';

const mockTheme = { name: 'light' };
let mockDb: DB;
let mockLocale: 'ar' | 'en';

jest.mock('../store', () => ({ useStore: () => ({ db: mockDb, theme: mockTheme, ready: true }) }));
jest.mock('../i18n', () => ({ useI18n: () => ({
  locale: mockLocale,
  t: jest.requireActual('../i18n/translate').t,
  currencyLabel: (code: string) => code,
}) }));
jest.mock('expo-router', () => ({ useRouter: () => ({}) }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null, Path: () => null }));
jest.mock('../../components/AppText', () => ({ Text: 'AuditText' }));
jest.mock('../../components/AppIcon', () => ({ AppIcon: () => null, resolveAppIconName: () => 'shapes' }));
jest.mock('../../components/JadeMotion', () => ({
  JadeCard: 'AuditCard', MotionPress: 'AuditPress', ScreenTransition: 'AuditScreen', StaggerItem: 'AuditStagger',
}));
jest.mock('../../components/ui', () => ({
  AddButton: 'AuditAdd', Btn: 'AuditButton', Card: 'AuditCard', Chip: 'AuditChip', CountText: 'AuditCount',
  Divider: 'AuditDivider', Empty: 'AuditEmpty', Header: 'AuditHeader', MoneyText: 'AuditMoney',
  ProgressBar: 'AuditProgress', RoyalPanel: 'AuditPanel', Screen: 'AuditScreen', SectionTitle: 'AuditTitle',
  radius: { input: 12 }, useTheme: () => mockTheme,
  useAppLayout: () => ({ isRTL: mockLocale === 'ar', rowStyle: {}, textStyle: {} }),
}));
jest.mock('../../components/ResponsiveNavigation', () => ({
  ResponsiveNavigation: 'AuditNavigation', PaneScroll: 'AuditScroll',
  MasterDetailView: ({ master }: { master: React.ReactNode }) => master,
  useResponsiveLayout: () => ({ isMasterDetail: false, isRail: false, width: 390 }),
}));
jest.mock('../../components/KeyboardAwareModal', () => ({
  KeyboardAwareModal: ({ visible, children }: React.PropsWithChildren<{ visible: boolean }>) => visible ? children : null,
}));
jest.mock('../../components/TransactionDetails', () => ({ TransactionDetails: () => null, useTransactionSelection: () => [null] }));
jest.mock('../../components/AccountReorderList', () => ({ AccountReorderList: () => null }));
jest.mock('../../components/SavingsSection', () => ({ SavingsSection: () => null }));
jest.mock('../../components/TabBar', () => ({ TabBar: () => null }));
jest.mock('../../components/LineChart', () => ({ LineChart: () => null }));
jest.mock('../../components/PieChart', () => ({ PieChart: () => null }));
jest.mock('../../components/RateChart', () => ({ RateChart: () => null }));
jest.mock('../../components/LocalInsightsCard', () => ({ LocalInsightsCard: () => null }));
jest.mock('../../components/ReportPreviewModal', () => ({ ReportPreviewModal: () => null }));
jest.mock('../../components/ExportProof', () => ({}));
jest.mock('../share', () => ({}));
jest.mock('../storage', () => ({ getProfileScope: () => 'audit' }));
jest.mock('../profiles', () => ({}));
jest.mock('../account-operations', () => ({}));
jest.mock('../rates', () => ({}));

const usd = { buy: 159, sell: 159.5 };
const partial = { ar: 'إجمالي جزئي — ينقصه سعر الصرف', en: 'Partial total — missing exchange rate' };
const unavailable = { ar: 'غير متوفر — ينقصه سعر الصرف', en: 'Unavailable — missing exchange rate' };

function account(id: string, currency: Account['currency'], opening: number, archived = false): Account {
  return { id, name: id, kind: 'cash', currency, opening, archived };
}

function database(accounts: Account[], settings: Partial<Settings> = {}, txs: Tx[] = []): DB {
  return {
    version: 1, accounts, txs, categories: [], rateHistory: [], debts: [], goals: [], budgets: [], recurring: [],
    settings: { baseCurrency: 'SYP', preferredMarket: 'parallel', rates: { USD: { parallel: usd, official: usd } }, ...settings },
  } as DB;
}

function income(currency: Tx['currency'], amount: number, appliedRate?: Tx['appliedRate']): Tx {
  return { id: `income-${currency}`, kind: 'income', accountId: currency, currency, amount, date: `${todayMonthKey()}-15T12:00:00`, appliedRate };
}

const mounted: ReactTestRenderer[] = [];
function renderSummary(Screen: React.ComponentType, entryKey?: string): ReactTestInstance {
  setTranslateLocale(mockLocale);
  let tree!: ReactTestRenderer;
  act(() => { tree = create(React.createElement(Screen)); });
  mounted.push(tree);
  return entryKey ? tree.root.findByProps({ entryKey }) : tree.root;
}

const displayedAmounts = (root: ReactTestInstance) => root.findAll(node => String(node.type) === 'AuditMoney')
  .map(({ props }) => [props.currency, props.amount]);
const labels = (root: ReactTestInstance) => root.findAll(node => String(node.type) === 'AuditText')
  .flatMap(node => node.children).filter((child): child is string => typeof child === 'string');

beforeEach(() => { mockLocale = 'en'; });
afterEach(() => { act(() => { mounted.splice(0).forEach(tree => tree.unmount()); }); });

describe('audit part 3: totals and missing exchange rates', () => {
  it.each([1, -1])('rounds the combined USD bucket, not the individual %i-cent accounts', (cent) => {
    mockDb = database([
      account('first', 'USD', cent), account('second', 'USD', cent), account('archive', 'SYP', 100, true),
    ]);
    const home = displayedAmounts(renderSummary(RoyalBalanceCard));
    const accounts = displayedAmounts(renderSummary(AccountsScreen, 'accounts:total'));
    expect(home).toEqual([['SYP', 3 * cent], ['USD', 2 * cent]]);
    expect(accounts).toEqual(home);
    expect(summarizeWealth(database([account('combined', 'USD', 2 * cent)])).primaryMinor).toBe(3 * cent);
  });

  it('uses the same configured currencies in both balance cards', () => {
    mockDb = database([account('cash', 'SYP', 318)], { balancePrimary: 'USD', balanceSecondary: 'SYP' });
    const home = displayedAmounts(renderSummary(RoyalBalanceCard));
    expect(home).toEqual([['USD', 200], ['SYP', 318]]);
    expect(displayedAmounts(renderSummary(AccountsScreen, 'accounts:total'))).toEqual(home);
  });

  it('does not round through SYP before converting a balance bucket to the second display currency', () => {
    const eur = { buy: 3, sell: 3.1 };
    mockDb = database([account('tiny', 'EUR', 23)], {
      rates: { USD: { parallel: usd, official: usd }, EUR: { parallel: eur, official: eur } },
    });
    const expected = [['SYP', 1], ['USD', 0]];
    expect(displayedAmounts(renderSummary(RoyalBalanceCard))).toEqual(expected);
    expect(displayedAmounts(renderSummary(AccountsScreen, 'accounts:total'))).toEqual(expected);
  });

  it.each(['ar', 'en'] as const)('marks known subtotals as partial in both cards and the monthly report (%s)', (locale) => {
    mockLocale = locale;
    mockDb = database([account('SYP', 'SYP', 0), account('EUR', 'EUR', 0)], {}, [income('SYP', 318), income('EUR', 100)]);
    expect(summarizeWealth(mockDb)).toMatchObject({ primaryMinor: 318, missingCurrencies: ['EUR'], isPartialTotal: true });
    for (const summary of [renderSummary(RoyalBalanceCard), renderSummary(AccountsScreen, 'accounts:total'), renderSummary(ReportsScreen, 'reports:summary')]) {
      expect(labels(summary)).toContain(partial[locale]);
      expect(displayedAmounts(summary)).toContainEqual(['SYP', 318]);
    }
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects invalid quotes (%s) even with a valid other market', (buy) => {
    const accounts = [account('euro', 'EUR', 100)];
    const invalid: RateQuote = { buy, sell: 5 };
    expect(summarizeWealth(database(accounts, { rates: { EUR: { parallel: invalid, official: invalid } } })))
      .toMatchObject({ primaryMinor: null, missingCurrencies: ['EUR'], isPartialTotal: true });
    const rates = { EUR: { parallel: invalid, official: { buy: 4, sell: 5 } } };
    expect(summarizeWealth(database(accounts, { rates })))
      .toMatchObject({ primaryMinor: null, missingCurrencies: ['EUR'], isPartialTotal: true });
    expect(summarizeWealth(database(accounts, { rates, preferredMarket: 'official' })))
      .toMatchObject({ primaryMinor: 4, missingCurrencies: [], isPartialTotal: false });
  });

  it('does not treat a zero currency bucket or archived balance as missing', () => {
    mockDb = database([
      account('x', 'EUR', 100), account('y', 'EUR', -100), account('empty', 'TRY', 0), account('archived', 'CNY', 45, true),
    ]);
    expect(summarizeWealth(mockDb)).toMatchObject({ primaryMinor: 0, missingCurrencies: [], isPartialTotal: false });
  });

  it('shows unavailable instead of a zero USD equivalent when only the display rate is missing', () => {
    mockDb = database([account('SYP', 'SYP', 0)], { rates: {} }, [income('SYP', 318)]);
    expect(summarizeWealth(mockDb)).toMatchObject({ primaryMinor: 318, secondaryMinor: null, isPartialTotal: false });
    for (const summary of [renderSummary(RoyalBalanceCard), renderSummary(AccountsScreen, 'accounts:total'), renderSummary(ReportsScreen, 'reports:summary')]) {
      expect(labels(summary)).toContain(unavailable.en);
      expect(labels(summary)).not.toContain(partial.en);
      expect(displayedAmounts(summary).every(([currency]) => currency !== 'USD')).toBe(true);
    }
  });

  it('does not flag a monthly transaction with a valid historical quote when the live quote is missing', () => {
    mockDb = database([account('EUR', 'EUR', 0)], {}, [income('EUR', 100, { buy: 175, sell: 175, market: 'parallel', at: '2026-01-01T00:00:00Z' })]);
    const report = renderSummary(ReportsScreen, 'reports:summary');
    expect(labels(report)).not.toContain(partial.en);
    expect(displayedAmounts(report)).toContainEqual(['SYP', 175]);
  });

  it('renders only the fixed masks for summary amounts and suppresses rate warnings when hidden', () => {
    mockDb = database([account('EUR', 'EUR', 0)], { hideAmounts: true, rates: {} }, [income('EUR', 100)]);
    for (const summary of [renderSummary(RoyalBalanceCard), renderSummary(AccountsScreen, 'accounts:total'), renderSummary(ReportsScreen, 'reports:summary')]) {
      expect(labels(summary)).toContain(HIDDEN_AMOUNT);
      expect(labels(summary)).not.toContain(partial.en);
      expect(labels(summary)).not.toContain(unavailable.en);
      expect(displayedAmounts(summary)).toEqual([]);
    }
  });
});

function openDetails(root: ReactTestInstance) {
  const button = root.find(node => typeof node.props.onPress === 'function' &&
    node.findAllByProps({ children: t('home.currencyDetails') }).length > 0);
  act(() => { button.props.onPress(); });
  return labels(root).map(text => text.replace(/[\u2066-\u2069]/g, ''));
}

describe.each(['ar', 'en'] as const)('audit 2B: real balance card (%s)', locale => {
  const parallel = { buy: 157, sell: 159 };
  const official = { buy: 121, sell: 123 };
  const absent = { buy: 0, sell: 0 };
  const titles = locale === 'ar' ? ['الموازي', 'الرسمي'] : ['Parallel', 'Official'];
  const selected = locale === 'ar' ? 'لحساب الرصيد' : 'For balance';
  beforeEach(() => { mockLocale = locale; });

  it.each(['parallel', 'official'] as const)('uses %s for the amount and marks that exact USD row', preferredMarket => {
    mockDb = database([account('cash', 'USD', 200)], { preferredMarket, rates: { USD: { parallel, official } } });
    const root = renderSummary(RoyalBalanceCard);
    expect(displayedAmounts(root)).toEqual([['SYP', preferredMarket === 'parallel' ? 314 : 242], ['USD', 200]]);
    const text = openDetails(root);
    for (const [index, market] of (['parallel', 'official'] as const).entries()) {
      const row = text.find(line => line.includes(titles[index]));
      expect(row).toContain(market === 'parallel' ? '157' : '121');
      expect(row).toContain(market === 'parallel' ? '159' : '123');
      expect(row?.includes(selected)).toBe(market === preferredMarket);
    }
  });

  it.each(['parallel', 'official'] as const)('does not mislabel the only available price when %s is missing', preferredMarket => {
    const missingParallel = preferredMarket === 'parallel';
    const USD = missingParallel ? { parallel: absent, official } : { parallel, official: absent };
    mockDb = database([account('cash', 'SYP', 314)], { preferredMarket, rates: { USD } });
    const root = renderSummary(RoyalBalanceCard);
    expect(displayedAmounts(root)).toEqual([['SYP', 314]]);
    expect(labels(root)).toContain(unavailable[locale]);
    const text = openDetails(root);
    const missing = text.find(line => line.includes(titles[missingParallel ? 0 : 1]));
    expect(missing).toContain(t('rates.unavailable'));
    expect(missing).toContain(selected);
    expect(missing).not.toMatch(/\d/);
    expect(text.find(line => line.includes(titles[missingParallel ? 1 : 0]))).toContain(missingParallel ? '121' : '157');
  });

  it('keeps real zero and marks both missing quotes without a fake price', () => {
    mockDb = database([account('cash', 'SYP', 0)], { rates: {} });
    const root = renderSummary(RoyalBalanceCard);
    expect(displayedAmounts(root)).toContainEqual(['SYP', 0]);
    const text = openDetails(root);
    for (const title of titles) expect(text.find(line => line.includes(title))).toContain(t('rates.unavailable'));
  });

  it('never mounts numbers or prices in the hidden detail sheet', () => {
    mockDb = database([account('cash', 'USD', 200)], { rates: { USD: { parallel, official } }, hideAmounts: true });
    const root = renderSummary(RoyalBalanceCard);
    const text = openDetails(root);
    expect(text.filter(line => line === '•••••')).toHaveLength(3);
    expect(text.join(' ')).not.toMatch(/\d|%/);
    expect(displayedAmounts(root)).toEqual([]);
  });
});
