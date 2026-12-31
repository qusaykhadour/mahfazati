// Keep the app's import graph intact. Only host APIs and binary assets need stubs.
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  hide: jest.fn(),
  hideAsync: jest.fn(async () => {}),
}));
jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: jest.fn(async () => {}) }));
jest.mock('expo-font', () => ({ useFonts: () => [true] }));
jest.mock('../../theme/local-fonts', () => ({ localFonts: {} }));
jest.mock('expo-router', () => ({ Stack: () => null, useRouter: () => ({}) }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('expo-local-authentication', () => ({}));
jest.mock('expo-constants', () => ({ expoConfig: {} }));
jest.mock('expo-updates', () => ({}));
jest.mock('expo-notifications', () => ({}));
jest.mock('expo-sqlite', () => ({}));

const entries = {
  layout: () => require('../../app/_layout').default,
  storage: () => require('../storage').loadDB,
  profiles: () => require('../profiles').listProfiles,
  crypt: () => require('../crypt').decryptText,
};

it.each(['layout', 'storage', 'profiles', 'crypt'] as const)(
  'cold start with %s first loads the root layout, storage and profiles',
  (first) => {
    jest.isolateModules(() => {
      expect(entries[first]()).toEqual(expect.any(Function));
      for (const load of Object.values(entries)) expect(load()).toEqual(expect.any(Function));
    });
  }
);

it('loads profiles without re-entering crypt or storage during initialization', () => {
  const reentered = () => { throw new Error('Circular profile dependency'); };
  jest.doMock('../crypt', reentered);
  jest.doMock('../storage', reentered);
  try {
    jest.isolateModules(() => expect(entries.profiles()).toEqual(expect.any(Function)));
  } finally {
    jest.dontMock('../crypt');
    jest.dontMock('../storage');
  }
});

it('does not read the recovery key while evaluating storage', () => {
  // CommonJS can silently return undefined where Metro enforces the temporal dead zone.
  jest.doMock('../crypt', () => new Proxy(jest.requireActual('../crypt'), {
    get(target, key) {
      if (key === 'RECOVERY_STORAGE_KEY') throw new ReferenceError('RECOVERY_STORAGE_KEY before initialization');
      return Reflect.get(target, key);
    },
  }));
  try {
    jest.isolateModules(() => expect(entries.storage()).toEqual(expect.any(Function)));
  } finally {
    jest.dontMock('../crypt');
  }
});
