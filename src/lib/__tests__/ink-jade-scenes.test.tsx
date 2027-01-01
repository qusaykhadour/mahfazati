import { periodTotals, todayMonthKey } from '../selectors';
import * as updates from '../update-state';
import { UpdateControls } from '../../components/Updates';
import * as controls from '../../components/ui';
import { screenTopInset } from '../../components/useScreenInsets';
import { setRateFetchImpl } from '../rates';
import { UndoProvider } from '../../context/UndoContext';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { defaultDB } from '../storage';
import { themes } from '../theme';
import { setTranslateLocale, t } from '../i18n/translate';
import { RateCard } from '../../components/RateCard';
import * as trend from '../../components/LineChart';
import Home from '../../app/index';
import * as sections from '../../components/CollapsibleSection';
import Accounts from '../../app/accounts';
import Debts from '../../app/debts';
import Reports from '../../app/reports';
import Transactions from '../../app/transactions';
import Savings from '../../app/savings';
import Budgets from '../../app/budgets';
import Recurring from '../../app/recurring';
import AccountForm from '../../app/account-form';
import DebtForm from '../../app/debt-form';
import GoalForm from '../../app/goal-form';
import { TransactionDetails } from '../../components/TransactionDetails';
import { TxForm } from '../../components/TxForm';

import Settings from '../../app/settings';
import Profiles from '../../app/profiles';
import Onboarding from '../../app/onboarding';
import ImportCsv from '../../app/import-csv';
import TxNew from '../../app/tx-new';
import TxEdit from '../../app/tx-edit';
import { LanguageFirstRunModal } from '../../components/LanguageFirstRunModal';
import { UserGate } from '../../components/UserGate';
import { PINSetupModal } from '../../components/PINSetupModal';
import { ReportPreviewModal } from '../../components/ReportPreviewModal';
import { ForgotPinRecoveryScreen } from '../../components/recovery/ForgotPinRecoveryScreen';
import { EmergencyRecoverySetupScreen } from '../../components/recovery/EmergencyRecoverySetupScreen';
import { LockGate } from '../../components/LockGate';
import { SplashIntro } from '../../components/SplashIntro';
const mockUpdateSettings = jest.fn();
let mockPanel: string | undefined;
let mockWidth = 390;
let mockTop = 0;
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('../../__mocks__/safe-area-context'),
  useSafeAreaInsets: () => ({ top: mockTop, left: 0, right: 0, bottom: 0 }),
}));
let mockLocale: 'ar'|'en' = 'ar';
let mockTheme = themes.light;
let mockDb: ReturnType<typeof defaultDB>;
jest.mock('react-native', () => ({
  ...jest.requireActual('react-native-web'),
  Modal: ({visible, children}:{visible:boolean;children:React.ReactNode})=>visible?children:null,
  useWindowDimensions: () => ({width:mockWidth, height:mockWidth===390?844:mockWidth===800?1280:800, scale:1, fontScale:1}),
}));
jest.mock('../store', () => ({
  useStore: () => ({db:mockDb,updateSettings:mockUpdateSettings,theme:mockTheme,ready:true,bootReady:true,profileCount:1}),
  newId:(type:string)=>type+'-sample',
}));
jest.mock('../i18n', () => ({
  ...jest.requireActual('../i18n'),
  useI18n: () => ({
    t:jest.requireActual('../i18n/translate').t,locale:mockLocale,dir:mockLocale==='ar'?'rtl':'ltr',
    isRTL:mockLocale==='ar',currencyLabel:(c:string)=>c,accountName:(a:{name:string})=>a.name,
    categoryName:(c:{name:string})=>c.name,
  }),
}));
jest.mock('expo-router', () => ({
  Redirect:({href}:{href:string})=><div data-route={href} />,
  useRouter:()=>({push:jest.fn(),replace:jest.fn(),back:jest.fn()}),usePathname:()=>'/',
  useFocusEffect:()=>undefined,useLocalSearchParams:()=>({panel:mockPanel,id:'test'}),
}));
jest.mock('../share',()=>({sharePdf:jest.fn(),savePdfQuietly:jest.fn()}));
jest.mock('expo-local-authentication',()=>({}));
jest.mock('expo-constants',()=>({expoConfig:{version:'4.1.1'}}));
jest.mock('expo-updates',()=>({}));
jest.mock('expo-notifications',()=>({}));

const screens = {Home,Accounts,Transactions,Debts,Reports,Savings,Budgets,Recurring,AccountForm,DebtForm,GoalForm};
const secretNote = 'sample-private-note';
function seed(empty:boolean, hidden:boolean) {
  mockDb=defaultDB();
  mockDb.settings.hideAmounts=hidden;
  mockDb.settings.rateCardCollapsed=false;
  mockDb.settings.rates.USD={parallel:{buy:14321,sell:14356,manual:true},official:{buy:0,sell:0,manual:true}};
  mockDb.accounts=[];
  mockDb.txs=[];
  if(empty) return;
  for(const currency of ['SYP','USD','EUR','TRY','CNY'] as const) {
    mockDb.accounts.push({id:'acct-'+currency,name:'Sample '+currency,kind:'cash',currency,opening:123456789,archived:false});
  }
  mockDb.txs.push({id:'test',date:new Date().toISOString(),kind:'expense',amount:12345678,
    accountId:'acct-SYP',currency:'SYP',note:secretNote,categoryId:mockDb.categories[0]?.id});
}

test.each(['ar', 'en'] as const)('home shows all currency shares without a local FX scenario (%s)', locale => {
  mockLocale = locale;
  setTranslateLocale(locale);
  seed(true, false);
  mockDb.settings.homeSectionsCollapsed = { details: false };
  const rates = { parallel: { buy: 100, sell: 100 }, official: { buy: 100, sell: 100 } };
  mockDb.settings.rates = { USD: rates, EUR: rates };
  mockDb.accounts = (['SYP', 'USD', 'EUR'] as const).map(currency => ({
    id: currency, name: currency, kind: 'cash', currency, opening: 50,
  }));
  const shares = () => {
    const html = renderToString(<Home />);
    const card = html.split(t('exposure.title'))[1]?.split(t('exposure.totalLabel'))[0] ?? '';
    expect(card.match(/±10%/g)).toHaveLength(2);
    return Array.from(card.matchAll(/>(\d+)%</g), match => Number(match[1]));
  };
  expect(shares()).toEqual([34, 33, 33]);
  mockDb.accounts[0].opening = -100;
  expect(shares()).toEqual([50, 25, 25]);
  mockDb.settings.hideAmounts = true;
  expect(renderToString(<Home />).includes(t('exposure.title'))).toBe(false);
});

test.each(['ar', 'en'] as const)('local New Year: home, report and chart agree in %s', locale => {
  mockWidth = 390;
  mockLocale = locale;
  setTranslateLocale(locale);
  seed(false, false);
  const now = new Date(2027, 0, 1, 1, 30);
  const tx = { ...mockDb.txs[0], amount: 5000, date: now.toISOString(), note: 'new-year-coffee' };
  mockDb.txs = [tx, {
    ...tx, id: 'previous', amount: 700, date: new Date(2026, 11, 31, 23, 59).toISOString(), note: 'previous-day',
  }];
  const chart = jest.spyOn(trend, 'LineChart');
  jest.useFakeTimers({ now });
  try {
    const home = renderToString(<Home />);
    expect(home.includes('new-year-coffee')).toBe(true);
    expect(home.includes('previous-day')).toBe(false);
    const report = renderToString(<Reports />);
    expect(report.includes(locale === 'ar' ? 'كانون الثاني 2027' : 'January 2027')).toBe(true);
    expect(report.includes('5,000')).toBe(true);
    expect(chart.mock.calls[0][0].data.slice(-2)).toMatchObject([
      { month: '2026-12', expenseMinor: 700 },
      { month: '2027-01', expenseMinor: 5000 },
    ]);
  } finally {
    jest.useRealTimers();
    chart.mockRestore();
  }
});

test.each(['ar', 'en'] as const)('recurring shows the local run date after midnight (%s)', locale => {
  mockLocale = locale;
  setTranslateLocale(locale);
  seed(false, false);
  mockDb.recurring = [{
    id: 'rent', name: 'Rent', kind: 'expense', accountId: 'acct-SYP', amount: 5000, currency: 'SYP',
    lastRun: new Date(2027, 0, 1, 1, 30).toISOString(),
  }];
  expect(renderToString(<Recurring />).includes('2027-01-01')).toBe(true);
});

test.each(['ar', 'en'] as const)('missing rates in transaction and budget summaries (%s)', locale => {
  mockWidth = 390;
  mockLocale = locale;
  setTranslateLocale(locale);
  seed(false, false);
  mockDb.settings.rates = {};
  const expense = { ...mockDb.txs[0], amount: 1000, currency: 'USD' as const, accountId: 'acct-USD', categoryId: 'food' };
  mockDb.txs = [expense];
  mockDb.budgets = [{ id: 'budget', categoryId: 'food', capMinor: 5000, month: todayMonthKey() }];
  const screens = () => [renderToString(<Transactions />), renderToString(<Budgets />)];
  for (const html of screens()) expect(html.includes(t('rates.totalUnavailable'))).toBe(true);
  mockDb.txs.push({ ...expense, id: 'local', accountId: 'acct-SYP', currency: 'SYP', amount: 2500 });
  for (const html of screens()) {
    expect(html.includes(t('rates.partialTotal'))).toBe(true);
    expect(html.includes('2,500')).toBe(true);
  }
  mockDb.settings.hideAmounts = true;
  for (const html of screens()) {
    expect(html.includes(t('rates.partialTotal'))).toBe(false);
    expect(html.includes('2,500')).toBe(false);
  }
});

describe.each([390,800,1280])('Ink & Jade · width %i', width => {
  for(const locale of ['ar','en'] as const) for(const appearance of ['light','dark'] as const) {
    for(const mode of ['empty','rich','hidden'] as const) {
      it([locale,appearance,mode].join(' '),()=>{
        mockWidth=width;mockLocale=locale;mockTheme=themes[appearance];setTranslateLocale(locale);
        seed(mode==='empty',mode==='hidden');
        for(const [name,Screen] of Object.entries(screens)) {
          let html:string;
          try { html=renderToString(<Screen />); }
          catch (error) { throw new Error(name+' · '+String(error)); }
          expect(html.length).toBeGreaterThan(300);
          if (name === 'Home' && mode === 'empty') {
            const spy = jest.spyOn(sections, 'CollapsibleSection');
            try {
              for (const previous of [undefined, false, true]) {
                spy.mockClear();
                mockDb.settings.homeSectionsCollapsed = previous === undefined ? undefined :
                  { budgets: previous, details: previous, netWorthRates: previous };
                renderToString(<Home />);
                expect(spy.mock.calls.map(([p]) => p.id)).toEqual(['budgets', 'details', 'netWorthRates']);
                for (const [{ id, collapsed, onToggle }] of spy.mock.calls) {
                  expect(collapsed).toBe(previous !== false);
                  onToggle();
                  expect(mockUpdateSettings).toHaveBeenLastCalledWith({
                    homeSectionsCollapsed: { ...mockDb.settings.homeSectionsCollapsed, [id]: !collapsed },
                  });
                }
              }
            } finally {
              spy.mockRestore();
              mockDb.settings.homeSectionsCollapsed = undefined;
            }
          }
          if(name==='Transactions') {
            for (const key of ['reports.income','reports.expense','reports.net']) expect(html).toContain(t(key));
            if (mode === 'rich') {
              const tx = mockDb.txs[0];
              const list = [...Array(51).fill(tx), { ...tx, kind:'income', amount:1 }, { ...tx, kind:'transfer' }];
              expect(periodTotals(list, mockDb.settings)).toEqual({ income:1, expense:51*tx.amount, net:1-51*tx.amount });
              expect(periodTotals([{ ...tx, amount:Number.MAX_SAFE_INTEGER }, tx], mockDb.settings)).toBeNull();
            }
          }
          if(name==='Accounts') {
            expect(html).toContain(t('accounts.totalBalance'));
            expect(html.includes('Sample USD')).toBe(mode!=='empty');
            if(width!==390) expect(html).toContain(t('tab.settings'));
          }
          if(mode==='hidden') expect(html).not.toContain(secretNote);
        }
        const rates=renderToString(<RateCard />);
        expect(rates.includes('14,321')).toBe(mode!=='hidden');
        expect(rates.includes(t('rates.compactCalc'))).toBe(mode!=='hidden');
        expect(renderToString(<TxForm />).length).toBeGreaterThan(300);
        if(mode!=='empty') {
          const detail=renderToString(<TransactionDetails id="test" onClose={()=>{}} inline />);
          expect(detail).toContain(t('tx.editTitle'));
          expect(detail.includes(secretNote)).toBe(mode==='rich');
        }
      });
    }
  }
});

describe.each([390,800,1280])('entry, dialogs and settings at %i', width => {
  for (const locale of ['ar','en'] as const) for (const appearance of ['light','dark'] as const) {
    it(locale+' '+appearance,()=>{
      mockWidth=width;mockLocale=locale;mockTheme=themes[appearance];setTranslateLocale(locale);
      seed(false,false);
      const done = () => undefined;
      const render = (node:React.ReactElement) => {
        const html=renderToString(node);
        expect(html.length).toBeGreaterThan(100);
        return html;
      };
      expect(renderToString(<Profiles/>)).toContain('data-route="/"');
      for (const Screen of [Onboarding,ImportCsv,TxNew,TxEdit,Settings,SplashIntro]) render(<Screen />);
      render(<LanguageFirstRunModal onDone={done} />);
      render(<UserGate onPicked={done} />);
      render(<UndoProvider><LockGate><Settings /></LockGate></UndoProvider>);
      for (const mode of ['set','change','remove'] as const)
        render(<PINSetupModal visible mode={mode} onClose={done} onDone={done} />);
      render(<ForgotPinRecoveryScreen spaceId="test" onApplyNewPin={done} onComplete={done} onCancel={done}/>);
      for (const mode of ['provision','rotate'] as const)
        render(<EmergencyRecoverySetupScreen mode={mode} spaceId="test" keyRing={new Uint8Array(64)} onClose={done}/>);
      render(<ReportPreviewModal visible title="Preview" html="<p>Report</p>" onClose={done} onShare={async()=>true} />);
      for (const [code,buy] of [['USD',157.5],['EUR',171.3],['TRY',3.09]] as const) {
        mockDb.settings.rates[code] = {parallel:{buy,sell:buy+1},official:{buy:0,sell:0}};
      }
      try {
        for (const panel of ['currencies','security','backup']) {
          mockPanel=panel;
          const html=render(<Settings />);
          if (panel === 'currencies') {
            for (const quote of ['157.5','171.3','3.09']) expect(html.includes(quote)).toBe(true);
            expect(html.includes(t('settings.rates.refreshBtn'))).toBe(true);
          }
        }
      } finally { mockPanel=undefined; }
    });
  }
});

it('invokes the settings refresh button and preserves all prices on a later outage',async()=>{
  mockLocale='ar'; setTranslateLocale('ar'); mockWidth=390; mockTheme=themes.light;
  seed(false,false);
  mockDb.settings.rates = defaultDB().settings.rates;
  mockPanel='currencies';
  let press:(()=>void) | undefined;
  const Button = controls.Btn;
  const spy = jest.spyOn(controls,'Btn').mockImplementation(props=>{
    if (props.label===t('settings.rates.refreshBtn') && !props.disabled) press=props.onPress;
    return <Button {...props} />;
  });
  const body = JSON.stringify({rates:[['USD',157.5,157.6],['EUR',171.3,171.4],['TRY',3.09,3.19]].map(([code,buy,sell])=>({
    code,cities:{damascus:{buy,sell}},
  }))});
  try {
    mockUpdateSettings.mockClear();
    setRateFetchImpl(async()=>({url:'https://sp-today.com/',ok:true,
      headers:{get:(k:string)=>k==='content-type'?'text/html':null},text:async()=>body}) as unknown as Response);
    renderToString(<Settings />);
    expect(press).toBeDefined();
    await press!();
    expect(mockUpdateSettings).toHaveBeenCalledTimes(1);
    const patch=mockUpdateSettings.mock.calls[0][0];
    mockDb.settings={...mockDb.settings,...patch};
    const updated=renderToString(<Settings />);
    for(const price of ['157.5','171.3','3.09']) expect(updated.includes(price)).toBe(true);
    setRateFetchImpl(async()=>{throw Error('offline');});
    await press!();
    expect(mockUpdateSettings).toHaveBeenCalledTimes(1);
  } finally { mockPanel=undefined; setRateFetchImpl(null); spy.mockRestore(); }
});

test('Android tablet status bar and top inset are not added twice', () => {
  expect(screenTopInset(0, 800, 0)).toBe(32);
  expect(screenTopInset(0, 800, 42)).toBe(50);
  expect(screenTopInset(48, 1280, 36)).toBe(56);
  expect(screenTopInset(30, 390, 40)).toBe(30);
  expect(screenTopInset(36, 800)).toBe(36);
});

describe.each([800, 1280])('tablet header at %i', width => {
  test.each(['ar','en'] as const)('settings and panes respect the top inset in %s', locale => {
    mockWidth = width;
    mockLocale = locale;
    setTranslateLocale(locale);
    mockTop = 47;
    try {
      seed(false, false);
      const html = renderToString(<Settings />);
      expect(html).toContain(t('settings.title'));
      // Rail and screen are siblings. The content has a single inset outside its scroller.
      expect(html.match(/padding-top:47px/g)).toHaveLength(2);
      for (const Pane of [Accounts, Transactions, Debts]) {
        const pane = renderToString(<Pane />);
        expect(pane.match(/padding-top:47px/g)?.length).toBeGreaterThanOrEqual(2);
      }
    } finally { mockTop = 0; }
  });
});

test.each(['ar', 'en'] as const)('payment details and direct edit route are protected in %s', locale => {
  mockWidth = 800;
  mockLocale = locale;
  setTranslateLocale(locale);
  seed(false, false);
  const tx = mockDb.txs[0];
  tx.paymentDebtId = 'debt';
  for (const html of [
    renderToString(<TransactionDetails id={tx.id} onClose={() => {}} inline />),
    renderToString(<TxForm initial={tx} />),
  ]) {
    expect(html.includes(t('tx.paymentProtected'))).toBe(true);
    expect(html.includes(t('tx.editTitle'))).toBe(false);
    expect(html.includes(t('tx.delete'))).toBe(false);
  }
});

test.each(['ar', 'en'] as const)('update controls, shared settings dot and Home banner in %s', locale => {
  mockLocale = locale;
  mockWidth = locale === 'ar' ? 1280 : 390;
  mockTheme = themes[locale === 'ar' ? 'dark' : 'light'];
  setTranslateLocale(locale);
  seed(false, false);
  const state: ReturnType<typeof updates.useUpdates> = {
    phase: 'idle', loaded: true, autoUpdateCheckEnabled: true, visible: true, version: '4.10.0',
    later: jest.fn(), open: jest.fn(), check: jest.fn(), toggle: jest.fn(),
  };
  const spy = jest.spyOn(updates, 'useUpdates').mockReturnValue(state);
  try {
    const home = renderToString(<Home />);
    expect(home.includes(t('update.settingsBadge'))).toBe(true);
    expect(home.includes(t('update.later'))).toBe(true);
    expect(home.includes(t('update.action'))).toBe(true);
    state.visible = false;
    expect(renderToString(<Home />).includes(t('update.later'))).toBe(false);
    mockPanel = 'about';
    const settings = renderToString(<Settings />);
    expect(settings.includes(t('update.check'))).toBe(true);
    expect(settings.includes(t('update.download'))).toBe(true);
    expect(settings.includes('v4.10.0')).toBe(true);
    state.version = undefined;
    for (const phase of ['current', 'checking', 'offline', 'openFailed'] as const) {
      state.phase = phase;
      const controls = renderToString(<UpdateControls />);
      expect(controls.includes(t('update.' + phase))).toBe(true);
      expect(controls.includes(t('update.download'))).toBe(false);
    }
    expect(renderToString(<Home />).includes(t('update.offline'))).toBe(false);
  } finally { spy.mockRestore(); mockPanel = undefined; }
});
