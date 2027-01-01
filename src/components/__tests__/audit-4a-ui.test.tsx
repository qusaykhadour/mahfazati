// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React, { act } from 'react';
import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native';
import { Polyline, Text as SvgText } from 'react-native-svg';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import Home from '../../app/index';
import { setTranslateLocale, t } from '../../lib/i18n/translate';
import { HIDDEN_AMOUNT } from '../../lib/privacy';
import * as selectors from '../../lib/selectors';
import { defaultDB } from '../../lib/storage';
import { themes } from '../../lib/theme';
import { getTypeScale, jadeHeader, touch, typography } from '../../theme/design-tokens';
import { Text } from '../AppText';
import { LineChart } from '../LineChart';
import { RateChart } from '../RateChart';
import { ReportPreviewModal } from '../ReportPreviewModal';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let mockDb: ReturnType<typeof defaultDB>;
let mockLocale: 'ar' | 'en';
let mockWidth: number;
jest.mock('../../lib/store', () => ({ useStore: () => ({ db: mockDb, theme: themes.light,
  ready: true, bootReady: true, profileCount: 1 }) }));
jest.mock('../../lib/rates-auto', () => ({ maybeAutoRefreshRates: async () => null }));
jest.mock('../../lib/i18n', () => ({
  ...jest.requireActual('../../lib/i18n'),
  useI18n: () => ({ t, locale: mockLocale, isRTL: mockLocale === 'ar', dir: mockLocale === 'ar' ? 'rtl' : 'ltr',
    currencyLabel: (code: string) => code, categoryName: (item: { name: string }) => item.name }),
}));
jest.mock('react-native', () => ({
  ...jest.requireActual('react-native-web'),
  useWindowDimensions: () => ({ width: mockWidth, height: mockWidth === 390 ? 844 : mockWidth === 800 ? 1280 : 800,
    scale: 1, fontScale: 1 }),
}));
jest.mock('../AppModal', () => ({ Modal: ({ visible, children }: React.PropsWithChildren<{ visible: boolean }>) =>
  visible ? children : null }));
jest.mock('expo-router', () => ({ useRouter: () => ({}), usePathname: () => '/', useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({}) }));
jest.mock('expo-local-authentication', () => ({}));
jest.mock('expo-constants', () => ({ expoConfig: {} }));
jest.mock('expo-updates', () => ({}));
jest.mock('expo-notifications', () => ({}));
jest.mock('../../lib/share', () => ({}));

let tree: ReactTestRenderer;
function mount(node: React.ReactElement) { act(() => { tree = create(node); }); }
function styleOf(node: ReactTestInstance) {
  const { style } = node.props;
  return StyleSheet.flatten(typeof style === 'function' ? style({ pressed: false }) : style);
}

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2027, 0, 15, 12));
  mockDb = defaultDB();
  mockDb.settings.homeSectionsCollapsed = { budgets: false };
  mockDb.settings.hideAmounts = false;
  mockDb.settings.rates = {};
  mockDb.budgets = [{ id: 'b', month: '2027-01', categoryId: 'food', capMinor: 5000 }];
  mockDb.txs = [{ id: 'a', date: '2027-01-02', categoryId: 'food', accountId: 'cash',
    kind: 'expense', amount: 4000, currency: 'SYP' }];
  mockLocale = 'en';
  mockWidth = 390;
  setTranslateLocale(mockLocale);
});
afterEach(() => {
  act(() => tree?.unmount());
  jest.restoreAllMocks();
  jest.useRealTimers();
});

function budgetLabel() {
  const strip = tree.root.findByProps({ nativeID: 'collapsible-budgets' });
  return strip.findAllByType(Text).map(node => node.props.children).at(-1);
}

it('reuses the budget calculation on a layout render but refreshes on data and local month changes', () => {
  const rows = jest.spyOn(selectors, 'budgetRows');
  mount(<Home />);
  expect(budgetLabel()).toBe(t('budgets.stripSummary', { over: 0, warn: 1 }));
  mockWidth = 800;
  act(() => tree.update(<Home />));
  expect(rows).toHaveBeenCalledTimes(1);
  mockDb = { ...mockDb, txs: [{ ...mockDb.txs[0], amount: 5100 }] };
  act(() => tree.update(<Home />));
  expect(budgetLabel()).toBe(t('budgets.stripSummary', { over: 1, warn: 0 }));
  jest.setSystemTime(new Date(2027, 1, 1, 12));
  act(() => tree.update(<Home />));
  expect(budgetLabel()).toBe(t('budgets.createEmpty'));
  expect(rows.mock.calls.map(([, month]) => month)).toEqual(['2027-01', '2027-01', '2027-02']);
});

it('skips hidden budgets and distinguishes missing, partial and fully priced totals after reveal', () => {
  const rows = jest.spyOn(selectors, 'budgetRows');
  const local = mockDb.txs[0];
  mockDb.txs = [{ ...local, id: 'foreign', currency: 'USD', amount: 100 }];
  mount(<Home />);
  expect(budgetLabel()).toBe(t('rates.totalUnavailable'));
  mockDb.settings.hideAmounts = true;
  act(() => tree.update(<Home />));
  expect(budgetLabel()).toBe(HIDDEN_AMOUNT);
  mockDb = { ...mockDb, txs: [...mockDb.txs, local] };
  act(() => tree.update(<Home />));
  expect(rows).toHaveBeenCalledTimes(1);
  mockDb.settings.hideAmounts = false;
  act(() => tree.update(<Home />));
  expect(budgetLabel()).toBe(t('rates.partialTotal'));
  const quote = { buy: 1200, sell: 1200 };
  mockDb = { ...mockDb, settings: { ...mockDb.settings, rates: { USD: { parallel: quote, official: quote } } } };
  act(() => tree.update(<Home />));
  expect(budgetLabel()).toBe(t('budgets.stripSummary', { over: 1, warn: 0 }));
});

describe.each(['ar', 'en'] as const)('preview and charts (%s)', locale => {
  beforeEach(() => { mockLocale = locale; setTranslateLocale(locale); });

  it.each([390, 800, 1280])('keeps three independent preview targets and a compact close tile at %i', async width => {
    mockWidth = width;
    const onClose = jest.fn();
    const onShare = jest.fn(async () => true);
    const save = width === 800;
    mount(<ReportPreviewModal visible title="Preview" html="<p>Report</p>" onClose={onClose} onShare={onShare}
      actionLabel={save ? t('reportPreview.save') : undefined} />);
    const buttons = tree.root.findAllByType(Pressable);
    expect(buttons.map(button => button.props.accessibilityLabel)).toEqual([
      t('reportPreview.close'), t('reportPreview.close'), t(save ? 'reportPreview.save' : 'reportPreview.share'),
    ]);
    for (const button of buttons) {
      const box = styleOf(button);
      expect(box.minWidth ?? box.width ?? 0).toBeGreaterThanOrEqual(touch.min);
      expect(box.minHeight ?? box.height ?? 0).toBeGreaterThanOrEqual(touch.min);
      expect(button.props.hitSlop).toBeUndefined();
    }
    expect(buttons[0].findAllByType(View).map(styleOf)).toContainEqual(expect.objectContaining({
      width: jadeHeader.width, height: jadeHeader.height,
    }));
    const footer = tree.root.findAllByType(View).find(view => view.findAllByType(Pressable).length === 2)!;
    expect(styleOf(footer)).toMatchObject({ flexDirection: locale === 'ar' ? 'row-reverse' : 'row', direction: 'ltr' });
    expect(styleOf(footer).gap).toBeGreaterThan(0);
    act(() => { buttons[0].props.onPress(); buttons[1].props.onPress(); });
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onShare).not.toHaveBeenCalled();
    await act(async () => { buttons[2].props.onPress(); });
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it('uses the local numeric face and device type scale without mirroring month positions', () => {
    const data = ['2026-12', '2027-01'].map(month => ({ month, incomeMinor: 1200, expenseMinor: 350 }));
    mount(<LineChart data={data} hide={false} />);
    for (const width of [390, 800, 1280]) {
      mockWidth = width;
      act(() => tree.update(<LineChart data={data} hide={false} />));
      const axis = tree.root.findAllByType(SvgText).map(label => label.props);
      expect(axis.map(label => label.children)).toEqual(['12', '01']);
      expect(axis[0].x).toBeLessThan(axis[1].x);
      for (const label of axis) expect(label).toMatchObject({ fontFamily: typography.fontFamily.latin,
        fontSize: getTypeScale(width).overline.fontSize, textAnchor: 'middle' });
    }
  });

  it('matches the rate series stroke while retaining the dashed expense line', () => {
    const data = ['2026-12', '2027-01'].map(month => ({ month, incomeMinor: 1200, expenseMinor: 350 }));
    mount(<LineChart data={data} hide={false} />);
    const lines = tree.root.findAllByType(Polyline);
    expect(lines.map(line => line.props.strokeDasharray)).toEqual([undefined, '5 3']);
    for (const line of lines) expect(line.props).toMatchObject({ strokeWidth: 2.5, strokeLinecap: 'round', strokeLinejoin: 'round' });
  });

  it('does not draw an unpriced monthly series as a zero line', () => {
    const data = [
      { month: '2026-12', incomeMinor: 1200, expenseMinor: null, incomeStatus: 'complete' as const, expenseStatus: 'unavailable' as const, missingCurrencies: ['USD' as const] },
      { month: '2027-01', incomeMinor: 1400, expenseMinor: null, incomeStatus: 'complete' as const, expenseStatus: 'unavailable' as const, missingCurrencies: ['USD' as const] },
    ];
    mount(<LineChart data={data} hide={false} />);
    expect(tree.root.findAllByType(Polyline)).toHaveLength(1);
    expect(tree.root.findAllByProps({ children: t('rates.totalUnavailable') }).length).toBeGreaterThan(0);
  });

  it('breaks the expense line at gaps and masks the plot and pricing notices on hide', () => {
    const data = [100, 200, null, 300, 400, 500].map((expenseMinor, i) => ({
      month: `2026-0${i + 1}`, incomeMinor: 700, expenseMinor,
      expenseStatus: i === 5 ? 'partial' as const : expenseMinor === null ? 'unavailable' as const : 'complete' as const,
    }));
    mount(<LineChart data={data} hide={false} />);
    const expenses = tree.root.findAllByType(Polyline).filter(line => line.props.strokeDasharray);
    expect(expenses.map(line => line.props.points.split(' ').length)).toEqual([2, 2]);
    for (const key of ['rates.totalUnavailable', 'rates.partialTotal'] as const) {
      expect(tree.root.findAllByProps({ children: t(key) }).length).toBeGreaterThan(0);
    }
    act(() => tree.update(<LineChart data={data} hide />));
    expect(tree.root.findAllByType(Polyline)).toHaveLength(0);
    expect(tree.root.findAllByType(Text).map(node => node.props.children)).toEqual([HIDDEN_AMOUNT]);
  });

  it('uses tabular figures for both rate extremes and the selected day', () => {
    mount(<RateChart currency="USD" market="parallel" history={[{ currency: 'USD', market: 'parallel',
      day: '2027-01-14', at: '2027-01-14T12:00:00Z', buy: 12345, sell: 12346 }]} />);
    const surface = tree.root.findByType(RateChart).find(node => node.type === View &&
      !!node.props.onResponderGrant && styleOf(node)?.position === 'absolute');
    act(() => surface.props.onResponderGrant({ nativeEvent: { locationX: 14 } }));
    const labels = tree.root.findAllByType(NativeText).filter(node => ['12,345', '01-14'].includes(node.props.children));
    expect(labels).toHaveLength(4);
    for (const label of labels) expect(styleOf(label)).toMatchObject({
      fontFamily: typography.fontFamily.latin, fontVariant: ['tabular-nums'],
    });
  });
});
