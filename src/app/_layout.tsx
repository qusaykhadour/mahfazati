import React from 'react';
import { View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StoreProvider, useStore } from '../lib/store';
import { I18nProvider } from '../lib/i18n';
import { SplashIntro } from '../components/SplashIntro';
import { RootErrorBoundary } from '../components/RootErrorBoundary';
import { LockGate } from '../components/LockGate';
import { migrateCryptoV1ToV2 } from '../lib/migration';
import { bootTarget } from '../lib/boot';
import { refreshNotifications } from '../lib/notifications';
import { useEffect } from 'react';

function RootStack() {
  const theme = useStore().theme;
  const { db, ready, profileCount } = useStore();
  const router = useRouter();
  const [navigated, setNavigated] = React.useState(false);
  useEffect(() => {
    if (!ready) return;
    // ترحيل التشفير عند الإقلاع (SPEC §4): آمن للتكرار، لا يحذف v1 قبل نجاح إعادة التشفير
    migrateCryptoV1ToV2().catch((e) => console.warn('crypto migration:', e));
  }, [ready]);
  // توجيه واحد بعد الجاهزية: منتقي الشخصيات عند وجود شخصيتين أو أكثر، وإلا الشاشة الرئيسية
  // (وهي نفسها توجّه إلى onboarding عند أول تشغيل). قرار واحد من bootTarget — بلا سباق.
  useEffect(() => {
    if (!ready || navigated) return;
    setNavigated(true);
    router.replace(bootTarget(db, profileCount));
  }, [ready, navigated]);

  // مزامنة التنبيهات المحلية المجدولة (ديون مستحقة + معاملات متكررة) بعد أي تغيير يمسّها.
  // مؤجلة قصيراً حتى لا تزاحم اكتمال أول تصيير، ومحصورة على هذه البيانات كي لا تتكرر بلا سبب.
  useEffect(() => {
    if (!ready) return;
    if (db.debts.length === 0 && db.recurring.length === 0) return;
    const timer = setTimeout(() => {
      void refreshNotifications(db);
    }, 2000);
    return () => clearTimeout(timer);
  }, [ready, db.debts, db.recurring]);
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <StatusBar style={theme.name === 'dark' ? 'light' : 'dark'} />
      <LockGate>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.bg },
            animation: 'slide_from_left',
          }}
        />
        <SplashIntro />
      </LockGate>
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <I18nProvider>
        <StoreProvider>
          <RootErrorBoundary>
            <RootStack />
          </RootErrorBoundary>
        </StoreProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
