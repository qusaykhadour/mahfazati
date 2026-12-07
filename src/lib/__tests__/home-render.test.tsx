/**
 * اختبار تصيير الشاشة الرئيسية (منع الشاشة السوداء الصامتة):
 * يصيّر HomeScreen كاملاً بقاعدة بيانات فارغة (أول تشغيل بعد onboarding)
 * ثم بقاعدة مليئة، ويتأكد من أن HTML ناتج فعلاً وأن التوجيه لا يعيد إلى onboarding.
 */
jest.mock('expo-router', () => {
  const replace = jest.fn();
  const push = jest.fn();
  return {
    useRouter: () => ({ replace, push }),
    usePathname: () => '/',
    // تصيير النص (renderToString) لا ينفّذ التأثيرات — mock بلا تنفيذ يكفي
    useFocusEffect: () => undefined,
    useLocalSearchParams: () => ({}),
    __setMockReplace: replace,
  };
});
jest.mock('expo-updates', () => ({ reloadAsync: jest.fn() }));
jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn(async () => false),
  isEnrolledAsync: jest.fn(async () => false),
  authenticateAsync: jest.fn(async () => ({ success: false })),
}));

import React from 'react';
import { renderToString } from 'react-dom/server';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StoreProvider, useStore } from '../store';
import { I18nProvider } from '../i18n';
import { defaultDB } from '../storage';
import HomeScreen from '../../app/index';
import { bootTarget } from '../boot';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const routerModule = require('expo-router');

function Probe({ onDb }: { onDb: (db: ReturnType<typeof defaultDB>) => void }) {
  const { db } = useStore();
  onDb(db);
  return null;
}

function renderHome(onDb?: (db: ReturnType<typeof defaultDB>) => void) {
  return renderToString(
    <SafeAreaProvider>
      <I18nProvider>
        <StoreProvider>
          {onDb ? <Probe onDb={onDb} /> : null}
          <HomeScreen />
        </StoreProvider>
      </I18nProvider>
    </SafeAreaProvider>,
  );
}

describe('تصيير الشاشة الرئيسية (منع الشاشة السوداء)', () => {
  it('يصيّر HomeScreen بقاعدة فارغة بلا انهيار وبمحتوى فعلي', () => {
    let html = '';
    expect(() => {
      html = renderHome();
    }).not.toThrow();
    expect(html.length).toBeGreaterThan(500);
  });

  it('يصيّر HomeScreen ببيانات حقيقية (حسابات وحركات وموازنات) بلا انهيار', () => {
    let html = '';
    expect(() => {
      html = renderHome((db) => {
        db.accounts.push({
          id: 'a1',
          name: 'نقداً',
          kind: 'cash',
          currency: 'SYP',
          opening: 0,
          archived: false,
        } as never);
        db.txs.push({
          id: 't1',
          date: '2026-11-25',
          kind: 'expense',
          amount: 25000,
          currency: 'SYP',
          accountId: 'a1',
          categoryId: 'food',
          note: 'غداء',
        } as never);
      });
    }).not.toThrow();
    expect(html.length).toBeGreaterThan(500);
  });

  it('بعد onboarding (welcomed=true) لا يعيد bootTarget التوجيه بعيداً عن الرئيسية', () => {
    const db = defaultDB();
    db.settings.welcomed = true;
    expect(bootTarget(db, 1)).toBe('/');
    expect(bootTarget(db, 0)).toBe('/');
  });

  it('قبل onboarding يعيد التوجيه إلى شاشة الترحيب لا إلى حلقة فارغة', () => {
    const db = defaultDB();
    expect(bootTarget(db, 0)).toBe('/onboarding');
  });
});
