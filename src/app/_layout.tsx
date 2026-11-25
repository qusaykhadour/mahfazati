import React from 'react';
import { View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StoreProvider, useStore } from '../lib/store';
import { I18nProvider } from '../lib/i18n';
import { SplashIntro } from '../components/SplashIntro';
import { LockGate } from '../components/LockGate';
import { migrateCryptoV1ToV2 } from '../lib/migration';
import { useEffect } from 'react';

function RootStack() {
  const theme = useStore().theme;
  const { ready } = useStore();
  const [multiProfile, setMultiProfile] = React.useState(false);
  useEffect(() => {
    // ترحيل التشفير عند الإقلاع (SPEC §4): آمن للتكرار، لا يحذف v1 قبل نجاح إعادة التشفير
    migrateCryptoV1ToV2().catch((e) => console.warn('crypto migration:', e));
  }, []);
  useEffect(() => {
    if (!ready) return;
    // بوابة تعدد المستخدمين: الإقلاع على منتقي الشخصيات فقط إذا وُجدت شخصيتان أو أكثر
    import('../lib/profiles')
      .then(({ listProfiles }) => listProfiles())
      .then((profiles) => setMultiProfile(profiles.length > 1))
      .catch(() => setMultiProfile(false));
  }, [ready]);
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
      {multiProfile && ready ? <ProfileGate /> : null}
    </View>
  );
}

/** عند وجود شخصيتين أو أكثر: نوجّه إلى منتقي الشخصيات مرة واحدة بعد الإقلاع */
function ProfileGate() {
  const router = useRouter();
  const [done, setDone] = React.useState(false);
  useEffect(() => {
    if (done) return;
    setDone(true);
    router.replace('/profiles');
  }, [done]);
  return null;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <I18nProvider>
        <StoreProvider>
          <RootStack />
        </StoreProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
