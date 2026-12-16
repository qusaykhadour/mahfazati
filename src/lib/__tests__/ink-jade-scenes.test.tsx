import React from 'react';
import { renderToString } from 'react-dom/server';
import { defaultDB } from '../storage';
import { themes } from '../theme';
import { setTranslateLocale, t } from '../i18n/translate';
import { RateCard } from '../../components/RateCard';
import Home from '../../app/index';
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

let mockWidth = 390;
let mockLocale: 'ar'|'en' = 'ar';
let mockTheme = themes.light;
let mockDb: ReturnType<typeof defaultDB>;
jest.mock('react-native', () => ({
  ...jest.requireActual('react-native-web'),
  useWindowDimensions: () => ({width:mockWidth, height:mockWidth===390?844:mockWidth===800?1280:800, scale:1, fontScale:1}),
}));
jest.mock('../store', () => ({
  useStore: () => ({db:mockDb,theme:mockTheme,ready:true,bootReady:true,profileCount:1}),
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
  useRouter:()=>({push:jest.fn(),replace:jest.fn(),back:jest.fn()}),usePathname:()=>'/',
  useFocusEffect:()=>undefined,useLocalSearchParams:()=>({}),
}));
jest.mock('../share',()=>({sharePdf:jest.fn(),savePdfQuietly:jest.fn()}));
jest.mock('expo-local-authentication',()=>({}));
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
