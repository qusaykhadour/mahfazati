import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset as resetAsync } from '../../__mocks__/async-storage';
import * as SecureStoreMock from '../../__mocks__/expo-secure-store';
import { __resetCryptStateForTests } from '../crypt';

import { defaultDB, saveDB, LEGACY_KEY, setProfileScope } from '../storage';
import { createProfile, PROFILES_KEY, ACTIVE_PROFILE_KEY } from '../profiles';
import { bootstrap, bootTarget } from '../boot';
import { isLedgerLocked, markLedgerVerified } from '../ledger-commit';

beforeEach(async () => {
  resetAsync();
  // Each test simulates a fresh runtime, including the legacy scope's session lock.
  markLedgerVerified(null);
  await SecureStoreMock.__reset();
  __resetCryptStateForTests();
  setProfileScope(null);
});

describe('cold boot path (splash never hangs)', () => {
  it('fresh install: ready resolves, target is onboarding', async () => {
    const res = await bootstrap();
    expect(res.ok).toBe(true);
    expect(res.profileCount).toBe(0);
    expect(bootTarget(res.db, res.profileCount)).toBe('/onboarding');
  });

  it('existing single-profile data: target is home, welcomed state survives', async () => {
    const db = defaultDB();
    db.settings.welcomed = true;
    db.settings.userName = 'أحمد';
    await saveDB(db);

    const res = await bootstrap();
    expect(res.ok).toBe(true);
    expect(res.db.settings.welcomed).toBe(true);
    expect(res.db.settings.userName).toBe('أحمد');
    expect(bootTarget(res.db, res.profileCount)).toBe('/');
  });

  it('legacy single-user data is migrated into first profile', async () => {
    const db = defaultDB();
    db.settings.welcomed = true;
    await saveDB(db);

    const res = await bootstrap();
    expect(res.profileCount).toBe(1);
    expect(res.db.settings.welcomed).toBe(true);
    expect(bootTarget(res.db, res.profileCount)).toBe('/');
  });

  it('two or more profiles: boot still lands on home — user choice moved to the gate', async () => {
    const db = defaultDB();
    db.settings.welcomed = true;
    await saveDB(db);
    await bootstrap();
    await createProfile('User 2');

    const res = await bootstrap();
    expect(res.profileCount).toBe(2);
    // v3.7.2: اختيار المستخدم انتقل إلى بوابة المستخدمين (UserGate داخل LockGate)،
    // و`bootTarget` لم يعد يوجّه إلى شاشة المساحات `/profiles` إطلاقاً — حتى مع
    // عدة ملفات شخصية يبقى الإقلاع على الرئيسية والتبديل من داخل التطبيق فقط.
    expect(bootTarget(res.db, res.profileCount)).toBe('/');
  });

  it('bootstrap never throws even when storage fails: caller can always set ready', async () => {
    const spy = jest.spyOn(AsyncStorage, 'getItem').mockRejectedValue(new Error('storage dead'));
    try {
      await expect(bootstrap()).resolves.toMatchObject({ ok: false });
      expect(isLedgerLocked(null)).toBe(true);
    } finally { spy.mockRestore(); }
  });

  it('readiness invariants: bootTarget only ever returns known screens', async () => {
    for (const profileCount of [0, 1, 2, 5]) {
      for (const welcomed of [false, true]) {
        const db = defaultDB();
        db.settings.welcomed = welcomed;
        const target = bootTarget(db, profileCount);
        expect(['/onboarding', '/']).toContain(target); // v3.7.2: لا وجهة /profiles عند الإقلاع
      }
    }
  });

  it('profiles index keys exist in AsyncStorage after migration boot', async () => {
    await saveDB(defaultDB());
    await bootstrap();
    const rawProfiles = await AsyncStorage.getItem(PROFILES_KEY);
    const rawActive = await AsyncStorage.getItem(ACTIVE_PROFILE_KEY);
    expect(rawProfiles).toBeTruthy();
    expect(rawActive).toBeTruthy();
    expect(rawProfiles).not.toBeNull();
  });

  it('onboarding → home: welcomed=true يعطي توجيه الرئيسية ويبقى ثابتاً (لا حلقة redirect)', async () => {
    // 1) إقلاع أول: التوجيه إلى onboarding
    const first = await bootstrap();
    expect(bootTarget(first.db, first.profileCount)).toBe('/onboarding');

    // 2) المستخدم أكمل onboarding: حفظ welcomed=true (كما يفعل onboarding.tsx)
    const db = defaultDB();
    db.settings.welcomed = true;
    db.settings.userName = 'قُصي';
    await saveDB(db);

    // 3) قتل قسري من الخلفية وإعادة إقلاع: التوجيه يجب أن يكون الرئيسية مباشرة
    const second = await bootstrap();
    expect(bootTarget(second.db, second.profileCount)).toBe('/');
    expect(second.db.settings.welcomed).toBe(true);
    expect(second.db.settings.userName).toBe('قُصي');

    // 4) الثبات: على الشاشة الرئيسية نفسها يبقى القرار '/' — لا يعود إلى onboarding
    expect(bootTarget(second.db, second.profileCount)).toBe('/');
  });

  it('welcome flag persists through save/load round-trip (force-close data safety)', async () => {
    const db = defaultDB();
    db.settings.welcomed = true;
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
      amount: 10000,
      currency: 'SYP',
      accountId: 'a1',
      categoryId: 'food',
      note: 'غداء',
    } as never);
    await saveDB(db);
    const res = await bootstrap();
    expect(res.db.settings.welcomed).toBe(true);
    expect(res.db.txs).toHaveLength(1);
    expect(res.db.txs[0].note).toBe('غداء');
    expect(bootTarget(res.db, res.profileCount)).toBe('/');
  });
});
