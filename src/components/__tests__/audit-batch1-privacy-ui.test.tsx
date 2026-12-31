// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { AccessibilityInfo, Animated, Pressable, type LayoutChangeEvent } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import * as animations from 'react-native-reanimated';
import AccountForm from '../../app/account-form';
import DebtForm from '../../app/debt-form';
import GoalForm from '../../app/goal-form';
import TxEdit from '../../app/tx-edit';
import { CURRENCY_ORDER } from '../../lib/money';
import { htmlToPreviewLines, maskAmountsInText, textToPreviewLines } from '../../lib/report-preview';
import { expensePieBreakdown } from '../../lib/selectors';
import { defaultDB } from '../../lib/storage';
import { themes } from '../../lib/theme';
import type { Tx } from '../../lib/types';
import { motion } from '../../theme/design-tokens';
import { JadePressable, MotionPress, MotionProvider, PressScale } from '../JadeMotion';
import { NavCapsuleProvider, useNavCapsuleStore } from '../NavCapsule';
import { ReportPreviewModal } from '../ReportPreviewModal';
import { NavigationRail } from '../ResponsiveNavigation';
import { balanceCodes, balancePair, summarizeWealth } from '../RoyalBalanceCard';
import { SplashIntro } from '../SplashIntro';
import { TabBar } from '../TabBar';
import { TxForm } from '../TxForm';
import { Btn, Field, ProgressBar } from '../ui';
import { CurrencySheet } from '../ChoiceSheet';
import { UnifiedDateTimePicker } from '../UnifiedDateTimePicker';

let mockDb: ReturnType<typeof defaultDB>;
let mockRecord = 'record';
let mockLocale: 'ar' | 'en' = 'en';
let mockPath = '/';
let mockWidth = 390;
let mockHeight = 844;
let mockReduce: ((value: boolean) => void) | undefined;
const mockUpdate = jest.fn();
const mockBack = jest.fn();
const mockRouter = { back: mockBack, push: jest.fn(), replace: jest.fn() };

jest.mock('../../lib/store', () => ({
  useStore: () => ({ db: mockDb, theme: themes.light, updateTx: mockUpdate, updateDebt: mockUpdate,
    updateGoal: mockUpdate, updateAccount: mockUpdate }),
  newId: () => 'new-row',
}));
jest.mock('../../lib/i18n', () => ({
  ...jest.requireActual('../../lib/i18n'),
  useI18n: () => ({ t: (key: string, vars: object = {}) => [key, ...Object.values(vars)].join(' '),
    locale: mockLocale, isRTL: mockLocale === 'ar', dir: mockLocale === 'ar' ? 'rtl' : 'ltr',
    currencyLabel: (code: string) => code }),
}));
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => mockPath,
  useLocalSearchParams: () => ({ id: mockRecord }), useFocusEffect: jest.fn() }));
jest.mock('expo-notifications', () => ({}));
jest.mock('../../lib/share', () => ({}));
jest.mock('../ExportProof', () => ({}));
jest.mock('../WalletMark', () => ({ WalletMark: () => null, useWalletMarkInset: () => 105 }));
jest.mock('../KeyboardAwareModal', () => ({
  KeyboardAwareModal: ({ visible, children, footer }: React.PropsWithChildren<{ visible?: boolean; footer?: React.ReactNode }>) =>
    visible ? <>{children}{footer}</> : null,
}));
jest.mock('../AppModal', () => ({
  Modal: ({ visible, children }: React.PropsWithChildren<{ visible?: boolean }>) => visible ? <>{children}</> : null,
}));
jest.mock('../UnifiedDateTimePicker', () => ({ UnifiedDateTimePicker: () => null }));
jest.mock('react-native', () => ({
  ...jest.requireActual('react-native-web'),
  TextInput: (props: object) => React.createElement('input', props),
  useWindowDimensions: () => ({ width: mockWidth, height: mockHeight, scale: 1, fontScale: 1 }),
  AccessibilityInfo: {
    isReduceMotionEnabled: jest.fn(async () => false),
    addEventListener: jest.fn((_event, listener) => { mockReduce = listener; return { remove: jest.fn() }; }),
  },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const MASK = '•••••';
const DATE = '2026-12-15T12:00:00.000Z';
const tx: Tx = { id: 'record', date: DATE, accountId: 'cash', currency: 'SYP', amount: 987654321, kind: 'expense' };
const fx: NonNullable<Tx['transferFx']> = { commissionMinor: 44123, currency: 'USD',
  referenceMinor: 895931, differenceMinor: 70387, rate: 0.01234567, referenceRate: 0.02345678 };
let renderer: ReactTestRenderer | undefined;

async function mount(element: React.ReactElement) {
  await act(async () => { renderer = create(element); });
  return renderer!;
}

function assertMasked(tree: ReactTestRenderer, forbidden: RegExp) {
  const output = JSON.stringify(tree.toJSON());
  expect(output).toContain(MASK);
  expect(output).not.toMatch(forbidden);
  for (const node of tree.root.findAllByType(Field)) {
    expect(JSON.stringify([node.props.value, node.props.placeholder, node.props.accessibilityLabel,
      node.props.accessibilityHint])).not.toMatch(forbidden);
  }
}

async function editField(tree: ReactTestRenderer, label: string, text: string) {
  const field = tree.root.findAllByType(Field).find(node => node.props.label.startsWith(label));
  expect(field).toBeDefined();
  await act(async () => { field!.props.onChangeText(text); });
}

async function press(tree: ReactTestRenderer, label: string) {
  const button = tree.root.findAllByType(Btn).find(node => node.props.label === label);
  expect(button).toBeDefined();
  await act(async () => { await button!.props.onPress(); });
}

beforeEach(() => {
  mockDb = defaultDB();
  mockDb.settings.hideAmounts = true;
  mockDb.accounts = [
    { id: 'cash', kind: 'cash', name: 'Cash', currency: 'SYP', opening: 2000000000 },
    { id: 'usd', kind: 'bank', name: 'Bank', currency: 'USD', opening: 0 },
  ];
  mockDb.txs = [];
  mockRecord = 'record';
  mockLocale = 'en';
  mockPath = '/';
  mockWidth = 390;
  mockHeight = 844;
  jest.clearAllMocks();
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
});

afterEach(async () => {
  if (renderer) await act(async () => { renderer?.unmount(); });
  renderer = undefined;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('H1 preserves the full transfer economics when editing a linked row without reveal', async () => {
  mockRecord = 'fee';
  mockDb.txs = [{ ...tx, kind: 'transfer', toAccountId: 'usd', toAmount: 825544, transferFx: fx },
    { ...tx, id: 'fee', linkedTransferRole: 'commission', transferGroupId: tx.id, amount: 44123 }];
  const tree = await mount(<TxEdit />);
  assertMasked(tree, /987[,.]?654[,.]?321|8255\.44|441\.23|0\.01234567|0\.02345678/);
  await editField(tree, 'tx.note', 'New note');
  const date = tree.root.findByType(UnifiedDateTimePicker);
  await act(async () => { date.props.onChange('2026-12-17T12:00:00.000Z'); });
  await press(tree, 'tx.saveEdit');
  expect(mockUpdate.mock.calls[0][0]).toBe(tx.id);
  expect({ ...mockDb.txs[0], ...mockUpdate.mock.calls[0][1] }).toMatchObject({
    amount: tx.amount, toAmount: 825544, transferFx: fx, note: 'New note', date: '2026-12-17T12:00:00.000Z',
  });
});

it('H1 masks all saved split shares in the editor, then reveals only after an explicit action', async () => {
  const cat = mockDb.categories.find(item => item.kind === 'expense')!.id;
  const splitTx: Tx = { ...tx, splits: [
    { id: 'first', categoryId: cat, amount: 123456789 },
    { id: 'second', categoryId: cat, amount: 864197532 },
  ] };
  mockDb.txs = [splitTx];
  const tree = await mount(<TxEdit />);
  await press(tree, 'split.summary 2');
  assertMasked(tree, /987654321|123456789|864197532/);
  expect(tree.root.findAllByType(Field).some(node => node.props.label.startsWith('split.amount'))).toBe(false);
  await press(tree, 'split.done');
  await editField(tree, 'tx.note', 'Split note');
  await press(tree, 'tx.saveEdit');
  expect({ ...splitTx, ...mockUpdate.mock.calls[0][1] }).toMatchObject({ amount: tx.amount, splits: splitTx.splits, note: 'Split note' });
  await press(tree, 'common.revealAmountForEdit');
  expect(tree.root.findAllByType(Field).some(node => node.props.value === '987654321')).toBe(true);
});

it('H1 hides a prefilled amount but still permits a blank new movement', async () => {
  const tree = await mount(<TxForm prefill={{ amount: 987654321, currency: 'SYP' }} />);
  assertMasked(tree, /987654321/);
  await act(async () => { tree.update(<TxForm key="blank" />); });
  expect(tree.root.findAllByType(Field).find(node => node.props.label.startsWith('tx.amount'))?.props.value).toBe('');
});

it('H2 keeps exact opening minor units through a hidden name and currency edit', async () => {
  mockRecord = 'usd';
  mockDb.accounts[1].opening = 1234567;
  const tree = await mount(<AccountForm />);
  assertMasked(tree, /12345\.67|12,345\.67|1234567/);
  await editField(tree, 'accounts.form.name', 'Renamed');
  await act(async () => { tree.root.findByType(CurrencySheet).props.onChange('SYP'); });
  await press(tree, 'debts.form.save');
  expect({ ...mockDb.accounts[1], ...mockUpdate.mock.calls[0][1] }).toMatchObject({ name: 'Renamed', currency: 'SYP', opening: 1234567 });
  await press(tree, 'common.revealAmountForEdit');
  expect(tree.root.findAllByType(Field).some(node => node.props.value === '12345.67')).toBe(true);
});

it.each([
  ['H3', DebtForm, 'debts.form.note', 'debts.form.save', { amount: 987654, paid: 123456 }],
  ['H4', GoalForm, 'goals.form.note', 'goals.form.save', { target: 987654, saved: 123456 }],
] as const)('%s never mounts a numeric input or progress bar and preserves money', async (_id, Form, note, save, money) => {
  const debt = { id: 'record', date: DATE, person: 'Person', currency: 'USD', direction: 'owed', amount: 987654, paid: 123456 } as const;
  const goal = { id: 'record', name: 'Goal', currency: 'USD', target: 987654, saved: 123456 } as const;
  mockDb.debts = [debt];
  mockDb.goals = [goal];
  const tree = await mount(<Form />);
  assertMasked(tree, /9[,.]?876\.54|1[,.]?234\.56|8[,.]?641\.98|9876\.54|1234\.56|8641\.98/);
  expect(tree.root.findAllByType(ProgressBar)).toHaveLength(0);
  await editField(tree, note, 'Changed');
  await press(tree, save);
  expect({ ...(_id === 'H3' ? debt : goal), ...mockUpdate.mock.calls[0][1] }).toMatchObject({ ...money, note: 'Changed' });
});

it('M3 uses one literal mask per localized amount in HTML, CSV and preview chrome', async () => {
  expect(maskAmountsInText('−$12,345.67 · ١٬٢٣٤٫٥٦ · ۱۲۳٬۴۵۶٫۷۸ · .50')).toBe(`${MASK} · ${MASK} · ${MASK} · ${MASK}`);
  expect(htmlToPreviewLines('<p>Total ١٬٢٣٤٫٥٦</p>', { hideAmounts: true })).toEqual([`Total ${MASK}`]);
  expect(textToPreviewLines('a,b\n"12,345.67",۳۴٫۵۶', { hideAmounts: true })).toEqual(['a,b', `"${MASK}",${MASK}`]);
  const tree = await mount(<ReportPreviewModal visible title="Title ١٢٣٫٤٥" summary="Total 876.54"
    html="<p>987,654.32</p>" hideAmounts onShare={async () => true} onClose={() => {}} />);
  assertMasked(tree, /١٢٣٫٤٥|876\.54|987,654\.32/);
});

it('T4 assigns stable whole shares after grouping Other, independent of ledger order', () => {
  const categories = ['z', 'b', 'a'];
  mockDb.txs = categories.map(categoryId => ({ ...tx, id: categoryId, categoryId, amount: 25 }));
  const result = () => expensePieBreakdown(mockDb, '2026-12').map(row => [row.categoryId, Object(row).percentage]);
  expect(result()).toEqual([['a', 34], ['b', 33], ['z', 33]]);
  mockDb.txs.reverse();
  expect(result()).toEqual([['a', 34], ['b', 33], ['z', 33]]);
  mockDb.txs = [...'abcdefghij'].map(categoryId => ({ ...tx, id: categoryId, categoryId, amount: 25 }));
  expect(result()).toHaveLength(8);
  expect(result().reduce((sum, row) => sum + Number(row[1]), 0)).toBe(100);
});

it('T5 includes the same five currencies in the balance picker and accepts yuan in either slot', () => {
  expect(balanceCodes).toEqual(CURRENCY_ORDER);
  expect(balancePair({ ...mockDb.settings, balancePrimary: 'CNY', balanceSecondary: 'USD' })).toEqual(['CNY', 'USD']);
  expect(balancePair({ ...mockDb.settings, balancePrimary: 'EUR', balanceSecondary: 'CNY' })).toEqual(['EUR', 'CNY']);
});

it.each(['MotionPress', 'JadePressable', 'PressScale'] as const)('T6 %s cancels its spring on reduce-motion and unmount', async name => {
  const spy = jest.spyOn(animations, 'cancelAnimation');
  const spring = jest.spyOn(animations, 'withSpring');
  const Control = name === 'MotionPress' ? MotionPress : JadePressable;
  const control = (pressed: boolean) => <MotionProvider>{name === 'PressScale'
    ? <PressScale pressed={pressed}><></></PressScale>
    : <Control onPress={() => {}}><></></Control>}</MotionProvider>;
  const tree = await mount(control(false));
  if (name === 'PressScale') await act(async () => { tree.update(control(true)); });
  else await act(async () => { tree.root.findByType(Pressable).props.onPressIn({}); });
  expect(spring).toHaveBeenLastCalledWith(motion.press.scale, expect.objectContaining(motion.spring));
  const springCount = spring.mock.calls.length;
  spy.mockClear();
  await act(async () => { mockReduce?.(true); });
  expect(spy).toHaveBeenCalled();
  expect(spring).toHaveBeenCalledTimes(springCount);
  spy.mockClear();
  await act(async () => { tree.unmount(); });
  renderer = undefined;
  expect(spy).toHaveBeenCalled();
});

it('T7 removes the splash immediately when reduce-motion switches on during the intro', async () => {
  jest.useFakeTimers();
  const spring = jest.spyOn(Animated, 'spring');
  const tree = await mount(<MotionProvider><SplashIntro /></MotionProvider>);
  expect(tree.toJSON()).not.toBeNull();
  expect(spring).toHaveBeenCalledWith(expect.anything(), expect.objectContaining(motion.spring));
  await act(async () => { mockReduce?.(true); });
  expect(tree.toJSON()).toBeNull();
});

it.each([false, true])('T8 snaps to the measured inner group after rotation and direction change (rail=%p)', async (rail) => {
  mockWidth = rail ? 800 : 390;
  mockPath = '/transactions';
  let store!: ReturnType<typeof useNavCapsuleStore>;
  function Probe() { const value = useNavCapsuleStore(); React.useEffect(() => { store = value; }, [value]); return null; }
  const view = () => <NavCapsuleProvider sessionKey="session">{rail ? <NavigationRail /> : <TabBar />}<Probe /></NavCapsuleProvider>;
  const tree = await mount(view());
  const measure = (width: number, height: number) => {
    const group = tree.root.findByProps({ testID: 'nav-tab-group' });
    group.props.onLayout({ nativeEvent: { layout: { x: 9, y: 3, width, height } } } as LayoutChangeEvent);
  };
  expect(tree.root.findAllByProps({ testID: 'nav-capsule' })).toHaveLength(0);
  await act(async () => { measure(rail ? 70 : 384, rail ? 392 : 69); });
  expect(store.target).toEqual(rail ? { x: 0, y: 80, width: 70, height: 72 }
    : { x: 384 / 5, y: 0, width: 384 / 5, height: 69 });
  expect(store.opacity.value).toBe(1);
  const spring = jest.spyOn(animations, 'withSpring');
  mockLocale = 'ar'; mockWidth = rail ? 1280 : 550; mockHeight = rail ? 800 : 390;
  await act(async () => { tree.update(view()); });
  await act(async () => { measure(rail ? 183 : 544, rail ? 312 : 69); });
  expect(store.target).toEqual(rail ? { x: 0, y: 64, width: 183, height: 56 }
    : { x: 3 * (544 / 5), y: 0, width: 544 / 5, height: 69 });
  expect(store.opacity.value).toBe(1);
  expect(spring).not.toHaveBeenCalled();
  mockPath = '/settings';
  await act(async () => { tree.update(view()); });
  expect(tree.root.findAllByProps({ testID: 'nav-capsule' })).toHaveLength(0);
});

it('T9 scans the ledger once, preserving negative, archived, and transfer-leg semantics', () => {
  mockDb.accounts.push({ id: 'old', kind: 'cash', name: 'Old', currency: 'SYP', opening: 9000, archived: true });
  mockDb.accounts[0].opening = 10;
  mockDb.txs = [
    { ...tx, kind: 'transfer', toAccountId: 'usd', amount: 20, toAmount: 50 },
    { ...tx, affectsBalance: false },
  ];
  const scans = jest.spyOn(mockDb.txs, Symbol.iterator);
  const { rows } = summarizeWealth(mockDb);
  expect(scans).toHaveBeenCalledTimes(1);
  expect(rows.find(row => row.code === 'SYP')?.nativeMinor).toBe(-10);
  expect(rows.find(row => row.code === 'USD')?.nativeMinor).toBe(50);
});
