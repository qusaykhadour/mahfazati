// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import AccountsScreen from '../../app/accounts';
import { convertMinor } from '../../lib/money';
import { summarizeWealth } from '../../lib/selectors';
import { defaultDB } from '../../lib/storage';
import { themes } from '../../lib/theme';
import { inkHero } from '../../theme/design-tokens';
import { Text } from '../AppText';
import { JadeCard } from '../JadeMotion';
import { RoyalBalanceCard } from '../RoyalBalanceCard';
import { SavingsSection } from '../SavingsSection';
import { MoneyText, ProgressBar } from '../ui';

let mockDb: ReturnType<typeof defaultDB>;
let mockMode: 'light' | 'dark';
jest.mock('../../lib/store', () => ({
  useStore: () => ({ db: mockDb, theme: themes[mockMode], ready: true }),
}));
jest.mock('../../lib/i18n', () => ({
  ...jest.requireActual('../../lib/i18n'),
  useI18n: () => ({ t: (key: string) => key, locale: 'en', dir: 'ltr', isRTL: false }),
}));
jest.mock('expo-router', () => ({ useRouter: () => ({}), usePathname: () => '/accounts' }));
jest.mock('../TransactionDetails', () => ({ TransactionDetails: () => null, useTransactionSelection: () => [null] }));
jest.mock('../ResponsiveNavigation', () => ({
  useResponsiveLayout: () => ({ width: 390, isRail: false, isMasterDetail: false }),
  ResponsiveNavigation: ({ children }: React.PropsWithChildren) => children,
  PaneScroll: ({ children }: React.PropsWithChildren) => children,
  MasterDetailView: ({ master }: { master: React.ReactNode }) => master,
}));
jest.mock('../TabBar', () => ({ TabBar: () => null }));
jest.mock('../KeyboardAwareModal', () => ({ KeyboardAwareModal: () => null }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let tree: ReactTestRenderer | undefined;

beforeEach(() => {
  mockMode = 'light';
  mockDb = defaultDB();
  mockDb.settings.hideAmounts = false;
  mockDb.settings.balancePrimary = 'SYP';
  mockDb.settings.balanceSecondary = 'USD';
  const quote = { buy: 12500, sell: 12600 };
  mockDb.settings.rates.USD = { parallel: quote, official: quote };
  mockDb.accounts = [
    { id: 'cash', name: 'Cash', kind: 'cash', currency: 'SYP', opening: 987654 },
    { id: 'bank', name: 'Bank', kind: 'bank', currency: 'USD', opening: 32109 },
    { id: 'old', name: 'Old', kind: 'wallet', currency: 'USD', opening: 889911, archived: true },
  ];
  mockDb.txs = [];
  mockDb.goals = [{ id: 'goal', name: 'Trip', currency: 'USD', saved: 12345, target: 76543 }];
});

afterEach(async () => {
  await act(async () => { tree?.unmount(); });
  tree = undefined;
});

async function renderCards() {
  await act(async () => { tree = create(<><RoyalBalanceCard /><AccountsScreen /></>); });
  return tree!.root;
}

it('keeps goal deposits and withdrawals out of both currencies and the balance breakdown', () => {
  const withoutGoals = { ...mockDb, goals: [] };
  const baseline = summarizeWealth(withoutGoals);
  expect(baseline.primaryMinor).toBe(987654 + 4013625);
  expect(baseline.secondaryMinor).toBe(32109 + 7901);
  for (const saved of [12345, 54321, 0]) {
    mockDb.goals[0].saved = saved;
    expect(summarizeWealth(mockDb)).toEqual(baseline);
  }
});

it('does not render savings equivalents using an unselected market or a fake zero', async () => {
  mockDb.settings.preferredMarket = 'official';
  mockDb.settings.rates.USD = { parallel: { buy: 12500, sell: 12600 }, official: { buy: 0, sell: 0 } };
  const savings = (await renderCards()).findByType(SavingsSection);
  const card = savings.findAllByType(JadeCard).find(node => node.props.hero)!;
  expect(card.findAllByType(MoneyText)).toHaveLength(0);
  expect(card.findAllByType(Text).some(node => React.Children.toArray(node.props.children).includes('rates.totalUnavailable'))).toBe(true);
});

it('renders separate balance and savings totals on matching ink cards', async () => {
  const root = await renderCards();
  const { primaryMinor, secondaryMinor } = summarizeWealth(mockDb);
  const totals = root.findAllByType(JadeCard).filter(card => card.props.hero)
    .map(card => card.findAllByType(MoneyText).slice(0, 2).map(node => node.props.amount));
  expect(totals).toEqual([
    [primaryMinor, secondaryMinor], [primaryMinor, secondaryMinor],
    [convertMinor(12345, 'USD', 'SYP', mockDb.settings), 12345],
  ]);
});

it.each(['light', 'dark'] as const)('masks each total, account and goal before mounting amounts (%s)', async mode => {
  mockMode = mode;
  mockDb.settings.hideAmounts = true;
  const root = await renderCards();
  const cards = root.findAllByType(JadeCard);
  expect(cards).toHaveLength(5); // Home, accounts total, two active accounts, savings total.
  for (const card of cards) {
    expect(card.findAllByType(Text).some(node => node.props.children === '•••••')).toBe(true);
    if (!card.props.hero) {
      const stroke = mode === 'light' ? inkHero.mark : inkHero.wave;
      expect(card.findAllByProps({ stroke, fill: 'none' }).length).toBeGreaterThan(0);
      expect(card.props.style.backgroundColor).toBeUndefined();
    }
  }
  const savings = root.findByType(SavingsSection);
  expect(savings.findAllByType(Text).filter(node => node.props.children === '•••••')).toHaveLength(2);
  expect(savings.findAllByType(ProgressBar)).toHaveLength(0);
  expect(root.findAllByType(MoneyText)).toHaveLength(0);
  expect(JSON.stringify(tree!.toJSON())).not.toMatch(/987,?654|321\.09|123\.45|765\.43/);
});
