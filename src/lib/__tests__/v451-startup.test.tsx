// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AccessibilityInfo, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { browserLedger, webLedgerReady } from '../web-ledger';
import { encryptText } from '../guarded-crypt';
import { useUpdates } from '../update-state';
import { MotionProvider } from '../../components/JadeMotion';


const mockRoute = jest.fn();
const mockStack = jest.fn();
const mockStackOptions = jest.fn();
const mockNavTheme = jest.fn();
const mockPass = ({ children }: React.PropsWithChildren) => children;
const mockWallet = { settings: { hasChosenLanguage: true, welcomed: false } };
let mockTheme = { name: 'light', bg: '#F4F7F5' };
let mockBootSurfaceReady = true;
jest.mock('react-native', () => {
  const rn = jest.requireActual('react-native-web');
  return { ...rn, Platform: { ...rn.Platform, OS: 'android' },
    Linking: { getInitialURL: async () => null, addEventListener: () => ({ remove() {} }) } };
});
jest.mock('expo-font', () => ({ useFonts: jest.fn() }));
jest.mock('expo-splash-screen', () => ({ hide: jest.fn(), hideAsync: jest.fn(), preventAutoHideAsync: jest.fn(async () => true) }));
jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: jest.fn(async () => undefined) }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('expo-router', () => ({
  Stack: ({ screenOptions }: { screenOptions: unknown }) => {
    mockStack(useUpdates()); mockStackOptions(screenOptions); return null;
  },
  ThemeProvider: ({ children, value }: React.PropsWithChildren<{ value: unknown }>) => { mockNavTheme(value); return children; },
  DefaultTheme: { colors: {} }, DarkTheme: { colors: {} },
  useRouter: () => ({ replace: mockRoute }),
}));
jest.mock('../../theme/local-fonts', () => ({ localFonts: {} }));
jest.mock('../../components/KeyboardViewport', () => ({ KeyboardProvider: mockPass, KeyboardViewport: mockPass }));
jest.mock('../../components/AppText', () => ({ Text: mockPass }));
jest.mock('../../components/SplashIntro', () => ({ SplashIntro: () => 'intro' }));
jest.mock('../../components/RootErrorBoundary', () => ({ RootErrorBoundary: mockPass }));
jest.mock('../../components/LockGate', () => ({ LockGate: ({ children, onBootSurfaceLayout }: React.PropsWithChildren<{ onBootSurfaceLayout?: () => void }>) =>
  React.createElement(React.Fragment, null, children, mockBootSurfaceReady && React.createElement('boot-frame', { onLayout: onBootSurfaceLayout })),
}));
jest.mock('../../components/LanguageFirstRunModal', () => ({}));
jest.mock('../../components/PrivacyOverlay', () => ({ PrivacyOverlay: () => null, usePrivacyCoverVisible: () => false }));
jest.mock('../../components/ExportProof', () => ({ ExportProofHost: () => null }));
jest.mock('../../components/ThemedConfirmDialog', () => ({ ThemedConfirmDialogHost: () => null }));
jest.mock('../../components/ProtectedContent', () => ({ ObscuredContent: mockPass }));
jest.mock('../../context/UndoContext', () => ({ UndoProvider: mockPass }));
jest.mock('../i18n', () => ({ I18nProvider: mockPass, useI18n: () => ({}) }));
jest.mock('../store', () => ({ StoreProvider: mockPass, useStore: () => ({
  theme: mockTheme, db: mockWallet, ready: true, bootReady: true, profileCount: 0,
}) }));
jest.mock('../migration', () => ({ migrateCryptoV1ToV2: async () => {} }));
jest.mock('../notifications', () => ({ notificationSignature: () => '', refreshNotifications: async () => {} }));
jest.mock('../pending-route', () => ({ captureShortcutUrl: jest.fn(), markBootNavigationSettled: jest.fn() }));
jest.mock('../rtl', () => ({ useRtlLayout: () => ({ isRTL: false }) }));
jest.mock('../storage', () => ({ getProfileScope: () => null, subscribeBackupWarning: () => () => {}, hasBackupWarning: () => false }));
jest.mock('../wallet-runtime', () => ({}));
jest.mock('../../db/connection', () => ({}));
jest.mock('../../core/init', () => ({ prepareFeatureRuntime: jest.fn() }));
jest.mock('../pin-access', () => ({ registerPinBootstrap: jest.fn(), ensurePinReady: async () => {} }));
jest.mock('../crypt', () => ({ encryptText: async () => 'native', isEncryptedPayload: () => true }));
jest.mock('../../db/sqlite-crypto', () => ({}));
jest.mock('../ledger-commit', () => ({}));
jest.mock('../profiles', () => ({}));
jest.mock('../backups', () => ({}));

const RootLayout = jest.requireActual<typeof import('../../app/_layout')>('../../app/_layout').default;
const never = () => new Promise<never>(() => {});
const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = env.IS_REACT_ACT_ENVIRONMENT;
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
const originalFrame = Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame');
const originalCancelFrame = Object.getOwnPropertyDescriptor(globalThis, 'cancelAnimationFrame');
const browserAccess = jest.fn(() => { throw Error('DOM storage on native'); });
let root: ReactTestRenderer | undefined;

beforeEach(() => {
  jest.useFakeTimers();
  Object.defineProperty(globalThis, 'requestAnimationFrame', { configurable: true,
    value: (callback: FrameRequestCallback) => setTimeout(() => callback(Date.now()), 16) });
  Object.defineProperty(globalThis, 'cancelAnimationFrame', { configurable: true, value: clearTimeout });
  jest.clearAllMocks();
  mockTheme = { name: 'light', bg: '#F4F7F5' };
  mockBootSurfaceReady = true;
  env.IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: Object.defineProperties({}, {
    localStorage: { get: browserAccess }, indexedDB: { get: browserAccess },
  }) });
  jest.mocked(useFonts).mockReturnValue([true, null]);
  jest.mocked(SplashScreen.hideAsync).mockResolvedValue(undefined);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async key => key.endsWith('autoUpdateCheckEnabled') ? 'false' : null);
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = undefined;
  if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
  else Reflect.deleteProperty(globalThis, 'window');
  if (originalFrame) Object.defineProperty(globalThis, 'requestAnimationFrame', originalFrame);
  else Reflect.deleteProperty(globalThis, 'requestAnimationFrame');
  if (originalCancelFrame) Object.defineProperty(globalThis, 'cancelAnimationFrame', originalCancelFrame);
  else Reflect.deleteProperty(globalThis, 'cancelAnimationFrame');
  env.IS_REACT_ACT_ENVIRONMENT = previous;
  jest.restoreAllMocks();
  jest.useRealTimers();
});
async function mount() {
  await act(async () => { root = create(<RootLayout />); });
}
async function advance(ms: number) {
  await act(async () => { await jest.advanceTimersByTimeAsync(ms); });
}

async function layoutBootSurface() {
  await act(async () => { root!.root.findByType('boot-frame' as React.ElementType).props.onLayout({ nativeEvent: { layout: { width: 390, height: 844 } } }); });
  await advance(32);
}

test('cold boot waits for the lock surface to lay out and uses the same color in both navigation layers', async () => {
  mockBootSurfaceReady = false;
  mockTheme = { name: 'dark', bg: '#060D0B' };
  await mount();
  await advance(2500);
  expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
  expect(SplashScreen.hide).not.toHaveBeenCalled();
  expect(mockNavTheme).toHaveBeenLastCalledWith(expect.objectContaining({ colors: expect.objectContaining({ background: '#060D0B' }) }));
  expect(mockStackOptions).toHaveBeenLastCalledWith(expect.objectContaining({ contentStyle: { backgroundColor: '#060D0B' } }));

  mockBootSurfaceReady = true;
  await act(async () => { root!.update(<RootLayout />); });
  expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
  await act(async () => { root!.root.findByType('boot-frame' as React.ElementType).props.onLayout({ nativeEvent: { layout: { width: 0, height: 844 } } }); });
  await advance(32);
  expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
  await layoutBootSurface();
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  await layoutBootSurface();
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
});

test('Android actually links motion, gesture and haptics packages, independent of Jest mocks', () => {
  const cli = join(process.cwd(), 'node_modules/expo-modules-autolinking/bin/expo-modules-autolinking.js');
  const env = { ...process.env, EXPO_NO_DOTENV: '1' };
  const manifest = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));
  const excluded: string[] = manifest.expo?.autolinking?.exclude ?? [];
  const installed = (name: string) => JSON.parse(
    readFileSync(join(process.cwd(), 'node_modules', name, 'package.json'), 'utf8'),
  ).version;
  for (const module of ['react-native-reanimated', 'react-native-worklets', 'react-native-gesture-handler', 'expo-haptics']) {
    expect(manifest.dependencies[module]).toBeDefined();
    expect(excluded).not.toContain(module);
  }
  const config = JSON.parse(execFileSync(process.execPath, [cli, 'react-native-config', '--platform', 'android', '--json'],
    { encoding: 'utf8', env }));
  for (const [module, name] of [
    ['react-native-reanimated', 'ReanimatedPackage'],
    ['react-native-worklets', 'WorkletsPackage'],
    ['react-native-gesture-handler', 'RNGestureHandlerPackage'],
  ]) {
    expect(config.dependencies[module]?.platforms?.android?.packageImportPath).toContain(name);
  }
  const expo = JSON.parse(execFileSync(process.execPath, [cli, 'resolve', '--platform', 'android', '--json'],
    { encoding: 'utf8', env }));
  const haptics = expo.modules.find((module: { packageName?: string }) => module.packageName === 'expo-haptics');
  expect(haptics?.packageVersion).toBe(installed('expo-haptics'));
  expect(haptics?.projects?.[0]?.sourceDir).toContain(join('node_modules', 'expo-haptics', 'android'));
}, 30000);

test.each(['android', 'ios'])('%s window alias never selects browser storage', async os => {
  jest.replaceProperty(Platform, 'OS', os as typeof Platform.OS);
  const secure = jest.spyOn(SecureStore, 'getItemAsync').mockResolvedValue(null);
  expect(typeof window).toBe('object');
  expect(browserLedger()).toBe(false);
  expect(await webLedgerReady()).toBe(false);
  expect(await encryptText('fixture')).toBe('native');
  expect(AsyncStorage.getItem).toHaveBeenCalledWith('mahfazati.crypt.mode.v1');
  expect(secure).toHaveBeenCalledWith('mahfazati.db.key.v1');
  expect(browserAccess).not.toHaveBeenCalled();
});

test('stalled Android fonts fall back at 2500 ms but still wait for the safe layout', async () => {
  jest.mocked(useFonts).mockReturnValue([false, null]);
  await mount();
  const gestureRoot = root!.root.findByType(GestureHandlerRootView);
  expect(root!.root.findAllByType(GestureHandlerRootView)).toHaveLength(1);
  expect(gestureRoot.props.style).toEqual({ flex: 1 });
  expect(gestureRoot.findAllByType(SafeAreaProvider).length).toBeGreaterThan(0);
  expect(gestureRoot.findAllByType(MotionProvider)).toHaveLength(1);
  await advance(2499);
  expect(mockRoute).not.toHaveBeenCalled();
  await advance(1);
  expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
  expect(mockRoute).toHaveBeenCalledWith('/onboarding');
  await layoutBootSurface();
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  expect(browserAccess).not.toHaveBeenCalled();
});

test('stalled native hide and intro cannot outlive the deadline or remount navigation', async () => {
  jest.mocked(SplashScreen.hideAsync).mockImplementation(never);
  await mount();
  expect(mockRoute).toHaveBeenCalledWith('/onboarding');
  await layoutBootSurface();
  expect(JSON.stringify(root?.toJSON())).toContain('intro');
  await advance(5000);
  expect(SplashScreen.hide).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(root?.toJSON())).not.toContain('intro');
  expect(mockRoute).toHaveBeenCalledTimes(1);
});

test('font errors and rejected splash hide still reach navigation', async () => {
  jest.mocked(useFonts).mockReturnValue([false, Error('font')]);
  jest.mocked(SplashScreen.hideAsync).mockRejectedValueOnce(Error('hide'));
  await mount();
  await layoutBootSurface();
  expect(SplashScreen.hide).toHaveBeenCalled();
  expect(mockRoute).toHaveBeenCalledWith('/onboarding');
});

test('hanging preferences and motion query cannot hold the root or trigger automatic traffic', async () => {
  jest.mocked(AsyncStorage.getItem).mockImplementation(never);
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockImplementation(never);
  await mount();
  await layoutBootSurface();
  expect(mockRoute).toHaveBeenCalledWith('/onboarding');
  await advance(2500);
  expect(mockStack).toHaveBeenLastCalledWith(expect.objectContaining({ loaded: true, autoUpdateCheckEnabled: false }));
  expect(SplashScreen.hide).not.toHaveBeenCalled();
});

test('synchronous native setup exceptions keep optional services off and the route usable', async () => {
  jest.mocked(AsyncStorage.getItem).mockImplementation(() => { throw Error('storage'); });
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(() => { throw Error('listener'); });
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockImplementation(() => { throw Error('motion'); });
  await mount();
  expect(mockRoute).toHaveBeenCalledWith('/onboarding');
  expect(mockStack).toHaveBeenLastCalledWith(expect.objectContaining({ loaded: true, autoUpdateCheckEnabled: false }));
  expect(root!.root.findAllByType(MotionProvider)).toHaveLength(1);
});

test('unmount cancels the startup watchdog before a late native completion', async () => {
  jest.mocked(SplashScreen.hideAsync).mockImplementation(never);
  await mount();
  await layoutBootSurface();
  await act(async () => { root?.unmount(); });
  root = undefined;
  await advance(2600);
  expect(SplashScreen.hide).not.toHaveBeenCalled();
});
