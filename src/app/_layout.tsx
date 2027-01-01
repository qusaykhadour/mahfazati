import 'react-native-gesture-handler';
import appConfig from '../../app.json';
import { MotionProvider, useReducedMotionSetting } from '../components/JadeMotion';
import { UpdateProvider } from '../lib/update-state';
import { KeyboardProvider, KeyboardViewport } from '../components/KeyboardViewport';
import { Text } from '../components/AppText';
import React from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, View, type LayoutChangeEvent } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { localFonts } from '../theme/local-fonts';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StoreProvider, useStore } from '../lib/store';
import { I18nProvider, useI18n } from '../lib/i18n';
import { SplashIntro } from '../components/SplashIntro';
import { RootErrorBoundary } from '../components/RootErrorBoundary';
import { LockGate } from '../components/LockGate';
import { LanguageFirstRunModal } from '../components/LanguageFirstRunModal';
import { PrivacyOverlay, usePrivacyCoverVisible } from '../components/PrivacyOverlay';
import { ExportProofHost } from '../components/ExportProof';
import { ThemedConfirmDialogHost } from '../components/ThemedConfirmDialog';
import { ObscuredContent } from '../components/ProtectedContent';
import { currentConfirmRequest, subscribeConfirmQueue } from '../lib/confirm-queue';
import { getTopModalLayer, subscribeModalLayers } from '../lib/modal-layers';
import { UndoProvider } from '../context/UndoContext';
import { migrateCryptoV1ToV2 } from '../lib/migration';
import { bootTarget } from '../lib/boot';
import { captureShortcutUrl, markBootNavigationSettled } from '../lib/pending-route';
import { notificationSignature, refreshNotifications } from '../lib/notifications';
import { useRtlLayout } from '../lib/rtl';
import { TAB_ITEMS } from '../lib/tabs';
import { isLanguageChosen } from '../lib/language-prefs';
import { getProfileScope, subscribeBackupWarning, hasBackupWarning } from '../lib/storage';
import { bindWallet } from '../lib/wallet-runtime';
import { openMahfazatiDb } from '../db/connection';
import { bootstrapCore, prepareFeatureRuntime } from '../core/init';
import { ensurePinReady, registerPinBootstrap } from '../lib/pin-access';
import { useEffect, useMemo } from 'react';
import { motion } from '../theme/design-tokens';

/**
 * إشعار صرف لنافذة اللغة الأولى (`onDone`): النافذة تتولّى الحفظ بنفسها
 * (`setLocale` + `updateSettings({ hasChosenLanguage: true })`)، وتختفي لأن
 * `hasChosenLanguage` صار `true`، والتنقّل يبقى في `useEffect` واحد داخل الجذر.
 * أي أن هذا الموضع لا يحمل منطق حفظ ولا توجيه — عن قصد.
 */
function noop(): void {}

// Claim the native splash before Expo Router mounts the first route.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);
const STARTUP_WATCHDOG_MS = 2500;

function Startup() {
  const [loaded, error] = useFonts(localFonts);
  const fontsSettled = loaded || !!error;
  const [fontDeadline, setFontDeadline] = React.useState(false);
  const [firstFrame, setFirstFrame] = React.useState(false);
  const [nativeHidden, setNativeHidden] = React.useState(false);
  const [introExpired, setIntroExpired] = React.useState(false);
  const theme = useStore().theme;
  const onBootSurfaceLayout = React.useCallback(({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    if (layout.width > 0 && layout.height > 0) setFirstFrame(true);
  }, []);
  const nativeBackground = React.useRef<string | undefined>(undefined);
  const nativeHide = React.useRef<ReturnType<typeof SplashScreen.hideAsync> | null>(null);

  useEffect(() => {
    if (fontsSettled) return;
    const timer = setTimeout(() => setFontDeadline(true), STARTUP_WATCHDOG_MS);
    return () => clearTimeout(timer);
  }, [fontsSettled]);

  useEffect(() => {
    if (!firstFrame) return;
    if (nativeHidden) {
      if (nativeBackground.current !== theme.bg) {
        nativeBackground.current = theme.bg;
        void SystemUI.setBackgroundColorAsync(theme.bg).catch(() => undefined);
      }
      return;
    }
    let settled = false;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    const finish = (fallback: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(watchdog);
      if (fallback) {
        try { SplashScreen.hide(); } catch { /* Already hidden or the native module is unavailable. */ }
        // The lock/ready (or retry) surface is already laid out. Don't add
        // another intro delay when the native handoff had to use its fallback.
        setIntroExpired(true);
      }
      setNativeHidden(true);
    };
    // onLayout has fired in the lock/ready tree; let the renderer present the
    // themed frame before we remove the OS cover, including on slow startup.
    const frame = requestAnimationFrame(() => {
      watchdog = setTimeout(() => finish(true), STARTUP_WATCHDOG_MS);
      void (async () => {
        nativeBackground.current = theme.bg;
        try { await SystemUI.setBackgroundColorAsync(theme.bg); } catch { /* Use the configured window color. */ }
        if (settled) return;
        // A theme change can resync the background without issuing another hide.
        try { await (nativeHide.current ??= SplashScreen.hideAsync()); finish(false); } catch { finish(true); }
      })();
    });
    return () => {
      settled = true;
      cancelAnimationFrame(frame);
      clearTimeout(watchdog);
    };
  }, [firstFrame, nativeHidden, theme.bg]);

  useEffect(() => {
    if (!nativeHidden || introExpired) return;
    const timer = setTimeout(() => setIntroExpired(true), STARTUP_WATCHDOG_MS);
    return () => clearTimeout(timer);
  }, [nativeHidden, introExpired]);

  if (!fontsSettled && !fontDeadline) {
    return <View style={{ flex: 1, backgroundColor: theme.bg, justifyContent: 'center' }}><ActivityIndicator color={theme.primary} /></View>;
  }
  return (
    <RootErrorBoundary onFallbackLayout={onBootSurfaceLayout}>
      <KeyboardProvider>
        <RootStack introExpired={introExpired} introStarted={nativeHidden} onBootSurfaceLayout={onBootSurfaceLayout} />
      </KeyboardProvider>
    </RootErrorBoundary>
  );
}

// Register the UI independently from native SQLite availability.
prepareFeatureRuntime();
registerPinBootstrap(async () => {
  const handle = await openMahfazatiDb();
  await bootstrapCore(handle);
});

function RootStack({ introExpired, introStarted, onBootSurfaceLayout }: {
  introExpired: boolean;
  introStarted: boolean;
  onBootSurfaceLayout: (event: LayoutChangeEvent) => void;
}) {
  const { t } = useI18n();
  const backupWarning = React.useSyncExternalStore(subscribeBackupWarning, hasBackupWarning, () => false);
  const theme = useStore().theme;
  const reduceMotion = useReducedMotionSetting();
  const navigationTheme = useMemo(() => {
    const base = theme.name === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: { ...base.colors, background: theme.bg, card: theme.card, text: theme.text, border: theme.border, primary: theme.primary },
    };
  }, [theme]);
  const { db, ready, profileCount, bootReady, ownerId, ledgerBlocked, autoSaveError, retryAutoSave } = useStore();
  const webKeyUnavailable = autoSaveError === 'web-key-unavailable';
  const insets = useSafeAreaInsets();
  React.useLayoutEffect(() => {
    if (!ready || !bootReady) return;
    const scope = getProfileScope();
    if (scope) return bindWallet(db,scope,ownerId ?? null);
  },[db,ready,bootReady,ownerId]);
  const router = useRouter();
  // اتجاه حركة الانتقال يتبع لغة التطبيق المختارة، لا لغة نظام الهاتف.
  // ⚠️ عقد v3.7.2: حاوية الجذر تفرض `direction: 'ltr'` **حرفياً** ولا تأخذه من
  // `useRtlLayout().direction`. السبب: لو ورثت الحاوية اتجاه العربية لعكست Yoga
  // كل صفّ مرة تلقائياً، ثم عكسه `rowStyle` (flexDirection) مرة ثانية — انعكاس
  // مزدوج يرجع الصفوف إلى اليسار. الاتجاه هنا فيزيائي ثابت، وترتيب العربية يأتي
  // من `flexDirection` وحده.
  const { isRTL } = useRtlLayout();
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const style = document.createElement('style');
    style.setAttribute('data-mahfazati-scrollbar', 'true');
    /* v3.9.3: لون شريط التمرير من الثيم (حدّ الداكن #1f2937 / الفاتح #dbe4e2) */
    style.textContent = `::-webkit-scrollbar { width: 5px; height: 5px; } ::-webkit-scrollbar-track { background: transparent; } ::-webkit-scrollbar-thumb { background: ${theme.border}; border-radius: 999px; }`;
    document.head.appendChild(style);
    return () => style.remove();
    }
  }, [theme.border]);
  // ── تهيئة النواة (WS-G): فتح اتصال SQLite مرة واحدة واستدعاء bootstrapCore ──
  // يسجّل دورة حياة الأمان + إبطال الحقبة + هجرات 0040..0045 + أقسام الإعدادات
  // الحقيقية وحزم الترجمة — قبل أن تعتمد الواجهة على السجل (شاشة الإعدادات).
  // bootstrapCore idempotent (حارس isBootstrapped) وopenMahfazatiDb يعيد نفس
  // المقبض لكل عملية؛ والفشل يُسجَّل ولا يُسقط التطبيق (طبقة البيانات الحالية
  // تبقى AsyncStorage المشفّر كما هي — لا تغيّر في التخزين).
  useEffect(() => {
    void ensurePinReady().catch(() => console.warn('core bootstrap failed'));
  }, []);
  // ستارة الخصوصية: مستمع AppState ذاتي (بلا مؤقت) يغطي الشاشة عند inactive/background.
  // لا علاقة لها بقرار القفل — طبقة بصرية فقط، ومستمع البوابة يبقى وحده من يقفل.
  const privacyCoverVisible = usePrivacyCoverVisible();
  const confirmation = React.useSyncExternalStore(subscribeConfirmQueue, currentConfirmRequest, currentConfirmRequest);
  const topModalLayer = React.useSyncExternalStore(subscribeModalLayers, getTopModalLayer, getTopModalLayer);
  const navigated = React.useRef(false);
  useEffect(() => {
    if (!ready) return;
    // ترحيل التشفير عند الإقلاع (SPEC §4): آمن للتكرار، لا يحذف v1 قبل نجاح إعادة التشفير
    migrateCryptoV1ToV2().catch(() => console.warn('crypto migration failed'));
  }, [ready]);
  // ── اختصارات المشغّل (v3.6.0): التقاط Deep Link فقط، و**لا تنقّل من هنا** ──
  // سبب الفصل: `LockGate` وحده يعرف متى يكون الجهاز مفتوحاً فعلاً. هنا نُخزّن الوجهة
  // في الذاكرة (انظر src/lib/pending-route.ts) ثم يستأنفها هو بعد تثبيت الفتح.
  // نلتقط الرابط الأول (إقلاع بارد من اختصار) وكل رابط دافئ (onNewIntent)، مرّة واحدة
  // لكل عمر الجذر، مع تنظيف المستمع عند التفكيك.
  useEffect(() => {
    let alive = true;
    void Linking.getInitialURL()
      .then((url) => {
        if (alive) captureShortcutUrl(url, { initial: true });
      })
      .catch(() => {
        // لا رابط أول (إقلاع عادي): لا شيء نلتقطه
      });
    const subscription = Linking.addEventListener('url', ({ url }) => {
      // الرابط الدافئ يمرّ بنفس المصافي: مخطط التطبيق + مسار مسموح فقط
      captureShortcutUrl(url);
    });
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);

  // توجيه واحد بعد الجاهزية: منتقي الشخصيات عند وجود شخصيتين أو أكثر، وإلا الشاشة الرئيسية
  // (وهي نفسها توجّه إلى onboarding عند أول تشغيل). قرار واحد من bootTarget — بلا سباق.
  //
  // 🈯 بوابة اللغة الأولى: لا تنقّل إطلاقاً قبل أن يصبح `settings.hasChosenLanguage === true`.
  // قبل ذلك تبقى نافذة `LanguageFirstRunModal` وحدها على الشاشة (لا توجيه تحتها)، وبعد
  // اختيار اللغة — وهي تحفظ العلم بنفسها — يعيد هذا الأثر نفسه حسابه ويوجّه مرة واحدة.
  // الشرط أُضيف هنا فقط: نفس القرار ونفس `markBootNavigationSettled` كما كانا.
  const languageChosen = db.settings.hasChosenLanguage === true || isLanguageChosen();
  useEffect(() => {
    if (!ready || navigated.current || !languageChosen) return;
    navigated.current = true;
    router.replace(bootTarget(db, profileCount));
    // حاجز سباق الاختصار: يُعلن أن قرار الإقلاع صدر فعلاً، فلا يستأنف الاختصار
    // إلا بعده — ولو دهسه replace الإقلاع لضاعت وجهة المستخدم.
    markBootNavigationSettled();
  }, [ready, languageChosen, db, profileCount, router]);

  // مزامنة التنبيهات المحلية المجدولة (ديون مستحقة + معاملات متكررة) بعد أي تغيير يمسّها.
  // الحماية من التكرار: بصمة الحالة (notificationSignature) — نفس البصمة لا تُعيد الجدولة.
  // إن تغيّرت البصمة قبل انتهاء المهلة نستبدل المؤقت، فلا تعمل إلا أحدث حالة.
  const notifySignature = useMemo(() => notificationSignature(db), [db]);
  const pendingSync = React.useRef<{ signature: string; startup: boolean; timer: ReturnType<typeof setTimeout> } | null>(null);
  const lastHideAmounts = React.useRef<boolean | undefined>(undefined);

  useEffect(() => {
    if (!ready) return;
    const pending = pendingSync.current;
    // نفس الحالة المجدولة سابقاً (الإقلاع أو تغيير غير مؤثر) — لا جدولة مكرّرة
    if (pending?.signature === notifySignature) return;
    if (pending) clearTimeout(pending.timer);
    const hide = db.settings.hideAmounts === true;
    const privacyChanged = lastHideAmounts.current !== undefined && lastHideAmounts.current !== hide;
    // A replacement timer must still reconcile the initial queue, not replay past debts.
    const startup = lastHideAmounts.current === undefined || pending?.startup === true;
    lastHideAmounts.current = hide;
    const sync = () => {
      pendingSync.current = null;
      const mode = startup ? 'startup' : privacyChanged && !pending ? 'privacy' : 'full';
      void refreshNotifications(db, new Date(), mode).catch(() => undefined);
    };
    // Don't leave an exposed reminder pending through the normal two-second debounce.
    if (privacyChanged || (startup && hide)) {
      sync();
      return;
    }
    pendingSync.current = { signature: notifySignature, startup, timer: setTimeout(sync, 2000) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, notifySignature]);

  // تنظيف عند تفكيك الشاشة فقط (لا يلغي المؤقت عند كل تغيير حالة)
  useEffect(
    () => () => {
      if (pendingSync.current) clearTimeout(pendingSync.current.timer);
      pendingSync.current = null;
      lastHideAmounts.current = undefined;
    },
    []
  );
  // ملاحظة ثبات (مهمة لقفل البصمة): `LockGate` هنا في موقع ثابت داخل `RootStack`
  // الذي يُصيَّر مرة واحدة تحت `StoreProvider`، وليس داخل `<Stack>` ولا يحمل `key`.
  // لذلك لا يُعاد تركيبه (unmount/mount) عند تغيّر المسار أو عند تغيّر حالة المخزن —
  // وهذا شرط لازب حتى لا يُعاد القفل ويُطلب الحيوي من جديد بعد كل تنقّل.
  // أي إعادة هيكلة هنا يجب أن تحافظ على هذا الموقع الثابت.
  return (
    <ThemeProvider value={navigationTheme}>
    {/* Keep the root physically LTR; Arabic row order comes from rowStyle. */}
    <View style={{ flex: 1, backgroundColor: theme.bg, direction: 'ltr' }}>
      <StatusBar style={theme.name === 'dark' ? 'light' : 'dark'} />
      <KeyboardViewport>
        <ObscuredContent covered={privacyCoverVisible || !!confirmation || topModalLayer !== 'root'}>
          <LockGate onBootSurfaceLayout={onBootSurfaceLayout}>
          {ledgerBlocked && <Text accessibilityRole="alert" style={{padding:16,color:theme.expense,backgroundColor:theme.card}}>{t('wallet.incomplete')}</Text>}
          {autoSaveError && (
            <View style={{ backgroundColor: theme.card, paddingHorizontal: 16, paddingTop: insets.top + 8 }}>
              <Text accessibilityRole={webKeyUnavailable ? 'text' : 'alert'}
                accessibilityLiveRegion={webKeyUnavailable ? 'polite' : 'assertive'}
                style={{ color: webKeyUnavailable ? theme.text : theme.expense, textAlign: isRTL ? 'right' : 'left' }}>
                {webKeyUnavailable ? t('storage.webKeyUnavailable') : t('storage.saveFailed')}
              </Text>
              <Pressable accessibilityRole="button" onPress={retryAutoSave}
                style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: theme.primary, fontWeight: '600' }}>{t('errors.retry')}</Text>
              </Pressable>
            </View>
          )}
          {!autoSaveError && backupWarning && <Text accessibilityRole="alert" style={{padding:16, color:theme.expense, backgroundColor:theme.card, textAlign:'center'}}>{t('backup.internalWarning')}</Text>}
          <UpdateProvider installed={appConfig.expo.version}>
          <Stack
            key={getProfileScope() ?? 'local'}
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: theme.bg },
              // Preserve the existing transition for routes outside tabs and settings.
              animation: reduceMotion ? 'none' : 'fade',
              animationDuration: motion.duration.nav,
              animationTypeForReplace: 'push',
            }}
          >
            {/* These are Stack routes, not a Tabs navigator. Keep covered tabs active;
                replace still removes the outgoing route. Only ScreenTransition moves them. */}
            {TAB_ITEMS.map(({ route }) => (
              <Stack.Screen key={route} name={route === '/' ? 'index' : route.slice(1)}
                activityEnabled={false} options={{ animation: 'none' }} />
            ))}
            <Stack.Screen
              name="settings"
              options={{
                contentStyle: { backgroundColor: theme.bg },
                animation: reduceMotion ? 'none' : 'slide_from_bottom',
                animationDuration: motion.duration.settingsVertical,
              }}
            />
          </Stack>
          </UpdateProvider>
        </LockGate>
        {/*
          شاشة البداية خارج بوابة القفل عن قصد: داخل البوابة كانت تُفكّك وتُركّب من جديد
          مع كل قفل/فتح، فتُعيد حركاتها ومؤقّتها — وهو ما ظهر على الجهاز كـ«تعليق على
          شاشة البداية». هنا تُركّب مرة واحدة لكل عملية وتختفي نهائياً بعد ~١٫٦ ثانية.
        */}
        {!introExpired && <SplashIntro started={introStarted} />}
        {/*
          🈯 نافذة اللغة الأولى: تظهر فقط بعد الجاهزية وقبل اختيار اللغة، فوق شاشة
          البداية (zIndex 900 مقابل 100 لها) فلا تحجب تلاشيها ولا تمنع انتهاء مؤقتها.
          لا تبدأ التنقّل أبداً — نافذة `useEffect` أعلاه هي من يوجّه بعد الاختيار.
          الـ`onDone` إشعار صرف: النافذة تحفظ الاختيار بنفسها (setLocale + await
          updateSettings)، واختفاؤها يحصل من تغيّر الحالة لا من منطق هنا.
          عقد v3.7.2: النافذة لا تستدعي `onDone` إلا بعد نجاح الحفظ، فإغلاقها
          بلا حفظ مستحيل — ولأن تركيبها مشروط بهذا العلم، لا تظهر لحظة إن كان
          `hasChosenLanguage === true` محفوظاً من تشغيل سابق.
        */}
        {ready && !languageChosen ? <LanguageFirstRunModal onDone={noop} /> : null}
        {/*
          ↩️ شريط التراجع العالمي انتقل إلى **داخل** `LockGate`: هناك يُخفى فور القفل
          ويبقى مركّباً مرة واحدة، فلا يُعاد تركيب شريط التراجع ولا يُصفَّر مؤقّت
          الخمس ثوانٍ. (كان هنا آخر عنصر في الجذر — لا تُعِد إضافته هنا، وإلا ظهر مرتين.)

          🔒 ستارة الخصوصية: آخر عنصر في الجذر عن قصد، بـ`zIndex/elevation` ٩٠٠٠،
          فتُغطي كل ما تحتها — بوابة القفل (40/60/70) وشاشة البداية (100) وشريط
          التراجع (20) — ولا تُركَّب إلا عند خروج التطبيق من الواجهة.
          الترتيب هنا ثابت: الغطاء هو آخر ما يُصيَّر دائماً، فترتيب الطبقات حتمي.
        */}
        {/*
          🪟 كل نافذة منبثقة في التطبيق (تأكيد/تنبيه) تُرسم هنا بهوية Royal Emerald.
          تُركَّب مرة واحدة تحت ستارة الخصوصية (8500 < 9000) فلا يبقى نصها في لقطة
          شريط المهام عند خروج التطبيق.
        */}
        </ObscuredContent>
        <ThemedConfirmDialogHost />
      </KeyboardViewport>
      <PrivacyOverlay visible={privacyCoverVisible} />
      {/*
        🛡️ مضيف إثبات الحضور: نافذة الرمز/البصمة التي يطلبها حارس التصدير
        (`guardPlaintextExport`) قبل كتابة PDF/CSV غير مشفّر. مركّبة مرة واحدة هنا
        كي تستدعيها كل الشاشات عبر `requestExportProof` بلا تركيب مكرّر —
        ونافذتها من نوع Modal فهي فوق كل الطبقات بطبيعتها.
      */}
      <ExportProofHost />
    </View>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <I18nProvider>
          <MotionProvider><StoreProvider>
            <UndoProvider>
              <Startup />
            </UndoProvider>
          </StoreProvider></MotionProvider>
        </I18nProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
