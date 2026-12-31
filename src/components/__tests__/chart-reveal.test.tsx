// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React, { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import Svg, { Circle, ClipPath, G, Path, Polyline, Rect } from 'react-native-svg';
import * as animations from 'react-native-reanimated';
import { LineChart } from '../LineChart';
import { RateChart } from '../RateChart';
import { HIDDEN_AMOUNT } from '../../lib/privacy';
import type { RatePoint } from '../../lib/types';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let mockReduced = false;
let mockReady = true;
jest.mock('../JadeMotion', () => ({
  useReducedMotionSetting: () => mockReduced, useMotionReady: () => mockReady,
}));
jest.mock('../AppIcon', () => ({ AppIcon: 'Icon' }));
jest.mock('../AppText', () => ({ Text: 'Text' }));
jest.mock('../ui', () => ({ Chip: 'Chip', useTheme: () => ({}), useAppLayout: () => ({ isRTL: true }) }));
jest.mock('../../lib/i18n', () => ({ useI18n: () => ({
  t: (key: string, vars = {}) => [key, ...Object.values(vars)].join(' '),
}) }));
jest.mock('../../lib/storage', () => ({ MAX_RATE_POINTS: 100 }));

const data = [
  { month: '2026-11', incomeMinor: 1234567, expenseMinor: 71000 },
  { month: '2026-12', incomeMinor: 80000, expenseMinor: 63000 },
];
const quote: RatePoint = { day: '2026-12-29', currency: 'USD', market: 'parallel',
  buy: 12345, sell: 12789, at: '2026-12-29T12:00:00Z' };
const rates = (hide = false, history = [quote]) =>
  <RateChart currency="USD" market="parallel" history={history} hide={hide} />;
let tree: ReactTestRenderer;
function mount(node: React.ReactElement) { act(() => { tree = create(node); }); }
function pickFirst() {
  const surface = tree.root.findAll(node => !!node.props?.onResponderGrant)[0];
  act(() => surface.props.onResponderGrant({ nativeEvent: { locationX: 14 } }));
}

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 31, 12));
  mockReduced = false;
  mockReady = true;
  jest.spyOn(animations, 'withTiming');
  jest.spyOn(animations, 'cancelAnimation');
});
afterEach(() => {
  act(() => tree.unmount());
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('reveals both series in one clip, keeping expense dashes, without replaying on layout', () => {
  mount(<LineChart data={data} hide={false} />);
  expect(animations.withTiming).toHaveBeenCalledWith(1, expect.objectContaining({
    duration: 520, easing: animations.Easing.out(animations.Easing.cubic),
  }));
  const clip = tree.root.findByType(ClipPath);
  const group = tree.root.findByType(G);
  expect(group.props.clipPath).toBe(`url(#${clip.props.id})`);
  expect(group.findAllByType(Polyline).map(line => line.props.strokeDasharray)).toEqual([undefined, '5 3']);
  expect(clip.findByType(Rect).props.animatedProps.width).toBe(0);
  act(() => tree.root.findAll(node => !!node.props?.onLayout)[0].props.onLayout({ nativeEvent: { layout: { width: 401 } } }));
  expect(tree.root.findByType(Rect).props.animatedProps.width).toBe(401);
  expect(animations.withTiming).toHaveBeenCalledTimes(1);
});

it('reveals price, fill and endpoint together on data arrival and a new time window, not on touch', () => {
  mount(rates(false, []));
  expect(animations.withTiming).not.toHaveBeenCalled();
  act(() => tree.update(rates()));
  const group = tree.root.findByType(G);
  expect(group.findAllByType(Path)).toHaveLength(1);
  expect(group.findAllByType(Polyline)).toHaveLength(1);
  expect(group.findAllByType(Circle)).toHaveLength(1);
  pickFirst();
  expect(JSON.stringify(tree.toJSON())).toContain('12,789');
  expect(animations.withTiming).toHaveBeenCalledTimes(1);
  act(() => tree.root.findByProps({ label: 'rateHistory.window7' }).props.onPress());
  expect(animations.withTiming).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(tree.toJSON())).not.toContain('12,789');
});

it('removes the clip synchronously when reduction turns on and cancels the running reveal', () => {
  mount(rates());
  expect(tree.root.findAllByType(ClipPath)).toHaveLength(1);
  mockReduced = true;
  act(() => tree.update(rates()));
  expect(animations.cancelAnimation).toHaveBeenCalled();
  expect(tree.root.findAllByType(ClipPath)).toHaveLength(0);
  expect(tree.root.findAllByType(Polyline)).toHaveLength(1);
});

it('shows a single quote immediately and keeps drag selection working after resize', () => {
  const today = { ...quote, day: '2026-12-31', buy: 12000, sell: 12100 };
  mount(rates(false, [today]));
  expect(animations.withTiming).not.toHaveBeenCalled();
  expect(tree.root.findByType(Circle).props.cx).toBe(160);
  pickFirst();
  expect(JSON.stringify(tree.toJSON())).toContain('12,100');
  act(() => tree.update(rates(false, [quote, today])));
  act(() => tree.root.findAll(node => !!node.props?.onLayout)[0].props.onLayout({ nativeEvent: { layout: { width: 800 } } }));
  const touch = tree.root.findAll(node => !!node.props?.onResponderMove)[0].props;
  expect(touch.onStartShouldSetResponder()).toBe(true);
  expect(touch.onMoveShouldSetResponder()).toBe(true);
  act(() => touch.onResponderMove({ nativeEvent: { locationX: 900 } }));
  expect(JSON.stringify(tree.toJSON())).toContain('12,100');
  expect(tree.root.findByType(Circle).props.cx).toBe(786);
  expect(animations.withTiming).toHaveBeenCalledTimes(1);
});

it.each([true, false])('keeps charts fully visible with reduced or unresolved motion (ready=%s)', ready => {
  mockReady = ready;
  mockReduced = ready;
  mount(<><LineChart data={data} hide={false} />{rates()}</>);
  expect(animations.withTiming).not.toHaveBeenCalled();
  expect(tree.root.findAllByType(ClipPath)).toHaveLength(0);
  expect(tree.root.findAllByType(Polyline)).toHaveLength(3);
});

it('unmounts the plots, tooltip and touch surface on hide, and forgets the selection', () => {
  const charts = (hide: boolean) => <><LineChart data={data} hide={hide} />{rates(hide)}</>;
  mount(charts(true));
  expect(animations.withTiming).not.toHaveBeenCalled();
  act(() => tree.update(charts(false)));
  pickFirst();
  expect(JSON.stringify(tree.toJSON())).toContain('12,789');
  act(() => tree.update(charts(true)));
  expect(tree.root.findAllByType(Svg)).toHaveLength(0);
  expect(tree.root.findAll(node => !!node.props?.onResponderGrant)).toHaveLength(0);
  expect(tree.root.findAll(node => node.props?.children === HIDDEN_AMOUNT)).toHaveLength(2);
  expect(JSON.stringify(tree.toJSON())).not.toMatch(/\d,\d|buySell|12345|12789|animatedProps/);
  act(() => tree.update(charts(false)));
  expect(JSON.stringify(tree.toJSON())).not.toContain('12,789');
});
