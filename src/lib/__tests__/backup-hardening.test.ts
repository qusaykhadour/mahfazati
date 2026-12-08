import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import aesjs from 'aes-js';
import { __reset as resetAsyncStorage } from '../../__mocks__/async-storage';
import { __reset as resetSecureStore } from '../../__mocks__/expo-secure-store';
import {
  FALLBACK_COMPAT_KEY,
  __resetCryptStateForTests,
  fromHex,
  getCryptModeAsync,
  hmacSha256Hex,
  isFallbackCompatEnabled,
  pbkdf2Hex,
  setFallbackCompatEnabled,
  sha256Hex,
  toHex,
  utf8ToBytes,
} from '../crypt';
import {
  MFZ_KDF_ITERATIONS,
  MFZ_KDF_ITERATIONS_LEGACY,
  MFZ_MAX_ROUNDS,
  PIN_KDF_ROUNDS,
  PIN_KDF_ROUNDS_LEGACY,
  PIN_LOCKOUT_STAGES_MS,
  PIN_MAX_ATTEMPTS,
  __isAttemptCounterMemoryOnlyForTests,
  __resetPinStateForTests,
  __setPinKdfRoundsForTests,
  decryptBackupFromMfz,
  encryptBackupToMfz,
  getPinAttemptState,
  parseMfzHeader,
  passphraseStrength,
  registerPinFailure,
  resetPinFailures,
  setPin,
  validateBackupPassphrase,
  verifyPin,
  type MfzMeta,
  type PinAttemptState,
} from '../pin-crypto';

/**
 * اختبارات تقوية التشفير والنسخ الاحتياطي (3.4.0):
 *  ١) عبارة مرور النسخة الاحتياطية منفصلة عن رمز التطبيق (تحقق + قوة).
 *  ٢) صيغة `.mfz` الجديدة (formatVersion 2 / kdfIterations) بترويسة تفكّها القارئات
 *     القديمة، وقراءة ملفات 3.2.x/3.3.0 القديمة بلا أي ترحيل.
 *  ٣) حواجز الأمان: عبث/تلف/دورات ضخمة.
 *  ٤) عدّاد المحاولات في SecureStore مع تصعيد ٣٠ث ← ٢د ← ١٠د وترحيل v1.
 *  ٥) الوضع المحلي المشتق (fallback) صار اختياراً صريحاً لا صامتاً.
 *  ٦) ترقية سجل الرمز الشفافة عند أول تحقق ناجح.
 *
 * ملاحظة سرعة: كل عمليات PBKDF2 هنا إمّا بدورات اختبارية صغيرة
 * (`__setPinKdfRoundsForTests` / `opts.iterations`) أو بعدد الدورات القديم
 * الحقيقي (12000/4000) لأن اختبار التوافق الخلفي يجب أن يكون حقيقياً.
 */

jest.setTimeout(60_000);

/** دورات سجل الرمز داخل الاختبار — الإنتاج 100000 (أبطأ من أن يتحمّله Jest) */
const TEST_PIN_ROUNDS = 60;
/** دورات ملف `.mfz` داخل الاختبار — الإنتاج 150000 */
const TEST_MFZ_ROUNDS = 120;

const DB_JSON = JSON.stringify({
  version: 3,
  accounts: [{ id: 'a1', name: 'كاش', balance: 250000 }],
  note: 'ملاحظة عربية 💰',
});
const META: MfzMeta = { profileId: 'p-1', profileName: 'شخصي' };

const PIN_KEY = 'mahfazati.pin.v1';
const ATTEMPTS_SECURE_KEY = 'mahfazati.pin.attempts.v2';
const ATTEMPTS_LEGACY_KEY = 'mahfazati.pin.attempts.v1';
const CRYPT_MODE_KEY = 'mahfazati.crypt.mode.v1';
const FALLBACK_SEED_KEY = 'mahfazati.crypt.fallback.seed.v1';

beforeEach(() => {
  __resetPinStateForTests();
  __resetCryptStateForTests();
  resetSecureStore();
  resetAsyncStorage();
  __setPinKdfRoundsForTests(TEST_PIN_ROUNDS);
});

/** يقلب أول حرف hex — أصغر عبث ممكن يكفي لكسر التوقيع */
function flipHex(hex: string): string {
  return (hex.charAt(0) === '0' ? '1' : '0') + hex.slice(1);
}

/** يبني ملف `.mfz` بصيغة قديمة (بلا formatVersion ولا kdfIterations) كما في 3.2.x/3.3.0 */
async function buildLegacyMfz(
  dbJson: string,
  passphrase: string,
  rounds: number,
  meta: MfzMeta
): Promise<string> {
  const salt = toHex(new Uint8Array(16).fill(0x11));
  const iv = toHex(new Uint8Array(16).fill(0x22));
  const keyHex = await pbkdf2Hex(toHex(utf8ToBytes(passphrase)), salt, rounds, 32);
  const encKey = fromHex(await sha256Hex(keyHex + ':enc'));
  const macKey = fromHex(await sha256Hex(keyHex + ':mac'));
  const ctr = new aesjs.ModeOfOperation.ctr(encKey, new aesjs.Counter(fromHex(iv)));
  const data = toHex(ctr.encrypt(utf8ToBytes(dbJson)));
  const mac = await hmacSha256Hex(macKey, `${salt}:${iv}:${data}`);
  return JSON.stringify({
    format: 'mfz1',
    version: 1,
    kdf: 'PBKDF2-HMAC-SHA256',
    rounds,
    salt,
    iv,
    mac,
    profileId: meta.profileId,
    profileName: meta.profileName,
    exportedAt: '2026-01-01T00:00:00.000Z',
    data,
  });
}

/** خمس محاولات فاشلة متتالية = قفل واحد؛ يعيد حالة القفل */
async function triggerLock(at: number): Promise<PinAttemptState> {
  let state: PinAttemptState = {
    attemptsLeft: PIN_MAX_ATTEMPTS,
    lockedUntil: 0,
    stage: 0,
  };
  for (let i = 0; i < PIN_MAX_ATTEMPTS; i++) state = await registerPinFailure(at);
  return state;
}

/** يكتب سجل رمز قديم يدوياً (بعدد دورات أقل) لاختبار الترقية الشفافة */
async function writeLegacyPinRecord(pin: string, rounds: number): Promise<string> {
  const salt = 'ab'.repeat(16);
  const hash = await pbkdf2Hex(toHex(utf8ToBytes(pin)), salt, rounds, 32);
  await SecureStore.setItemAsync(
    PIN_KEY,
    JSON.stringify({ salt, hash, rounds, createdAt: '2020-01-01T00:00:00.000Z' })
  );
  return salt;
}

describe('١) تحقق عبارة مرور النسخة الاحتياطية', () => {
  it('يقبل عبارة ٨+ مع حرف ورقم، ويرفض الناقص برموز ASCII ثابتة', () => {
    const good = validateBackupPassphrase('wallet2026');
    expect(good.ok).toBe(true);
    // الرمز تنبيه إرشادي فقط: يجعل reasons أطول ولا يُسقط ok
    expect(good.reasons).toContain('weak-symbols');

    expect(validateBackupPassphrase('wallet2026!')).toEqual({ ok: true, reasons: [] });

    expect(validateBackupPassphrase('ab12')).toEqual({
      ok: false,
      reasons: ['too-short', 'weak-symbols'],
    });
    expect(validateBackupPassphrase('12345678')).toEqual({
      ok: false,
      reasons: ['no-letter', 'weak-symbols'],
    });
    expect(validateBackupPassphrase('password')).toEqual({
      ok: false,
      reasons: ['no-digit', 'weak-symbols'],
    });
    expect(validateBackupPassphrase('').ok).toBe(false);
    // مدخل غير نصي لا يرمي
    expect(validateBackupPassphrase(undefined as unknown as string).ok).toBe(false);
  });

  it('الحدود الدقيقة: ٨ أحرف بالضبط مقبولة، و٧ مرفوضة', () => {
    expect(validateBackupPassphrase('abcdefg1').ok).toBe(true);
    expect(validateBackupPassphrase('abcdef1').ok).toBe(false);
    expect(validateBackupPassphrase('abcdef1').reasons).toContain('too-short');
  });
});

describe('٢) قوة عبارة المرور', () => {
  it('مصفوفة القوة: weak / fair / strong', () => {
    // weak: قصيرة أو بلا حرف/رقم
    expect(passphraseStrength('')).toBe('weak');
    expect(passphraseStrength('Abc1')).toBe('weak');
    expect(passphraseStrength('abcdefgh')).toBe('weak'); // بلا رقم
    expect(passphraseStrength('12345678')).toBe('weak'); // بلا حرف

    // fair: ٨+ مع حرف ورقم، أو ١٢+ مع حرف ورقم بلا رمز
    expect(passphraseStrength('wallet2026')).toBe('fair');
    expect(passphraseStrength('wallet2026!')).toBe('fair'); // رمز لكن أقصر من ١٢
    expect(passphraseStrength('longpassword1')).toBe('fair'); // ١٣ حرفاً بلا رمز

    // strong: ١٢+ مع حرف ورقم ورمز
    expect(passphraseStrength('wallet-2026-ok')).toBe('strong');
    expect(passphraseStrength('MyWallet#2026')).toBe('strong');
    // حتمية: نفس المدخل ⇒ نفس النتيجة
    expect(passphraseStrength('wallet-2026-ok')).toBe('strong');
  });
});

describe('٣) ملف .mfz — الصيغة الجديدة v2', () => {
  it('عبارة قوية: ترويسة formatVersion 2 + kdfIterations + passphraseKind=strong', async () => {
    const mfz = await encryptBackupToMfz(DB_JSON, 'wallet-2026-ok', META, new Date(), {
      iterations: TEST_MFZ_ROUNDS,
    });
    const header = parseMfzHeader(mfz);
    expect(header?.format).toBe('mfz1');
    expect(header?.version).toBe(1);
    expect(header?.formatVersion).toBe(2);
    expect(header?.kdfIterations).toBe(TEST_MFZ_ROUNDS);
    expect(header?.rounds).toBe(TEST_MFZ_ROUNDS); // يبقى للقارئات القديمة
    expect(header?.passphraseKind).toBe('strong');
    expect(header?.salt).toMatch(/^[0-9a-f]{32}$/);
    expect(header?.iv).toMatch(/^[0-9a-f]{32}$/);
    expect(header?.mac).toMatch(/^[0-9a-f]{64}$/);

    const back = await decryptBackupFromMfz(mfz, 'wallet-2026-ok');
    expect(back.dbJson).toBe(DB_JSON);
    expect(back.header.kdfIterations).toBe(TEST_MFZ_ROUNDS);
    // العبارة الخاطئة تُرفض بنفس الرسالة (لا تفريق يسرّب معلومة)
    await expect(decryptBackupFromMfz(mfz, 'wallet-2026-no')).rejects.toThrow('mfz-wrong-pin');
  });

  it('رمز التطبيق القديم ٤–٦ أرقام يبقى مقبولاً (passphraseKind=app-pin)', async () => {
    const mfz = await encryptBackupToMfz(DB_JSON, '4831', META, new Date(), {
      iterations: TEST_MFZ_ROUNDS,
    });
    expect(parseMfzHeader(mfz)?.passphraseKind).toBe('app-pin');
    expect((await decryptBackupFromMfz(mfz, '4831')).dbJson).toBe(DB_JSON);

    // قرار صريح: kind='app-pin' مع عبارة ليست ٤–٦ أرقام ⇒ pin-invalid
    await expect(
      encryptBackupToMfz(DB_JSON, 'wallet-2026-ok', META, new Date(), {
        iterations: TEST_MFZ_ROUNDS,
        kind: 'app-pin',
      })
    ).rejects.toThrow('pin-invalid');
  });

  it('الثوابت الافتراضية الإنتاجية معلنة بالعقد المتفق عليه', () => {
    expect(MFZ_KDF_ITERATIONS).toBe(150_000);
    expect(MFZ_KDF_ITERATIONS_LEGACY).toBe(12_000);
    expect(PIN_KDF_ROUNDS).toBe(100_000);
    expect(PIN_KDF_ROUNDS_LEGACY).toBe(4_000);
    expect(MFZ_MAX_ROUNDS).toBe(1_000_000);
  });
});

describe('٤) التوافق الخلفي: ملفات 3.2.x / 3.3.0 بلا formatVersion', () => {
  it('ملف legacy بـ rounds=12000 يُقرأ ويُفكّ كما هو', async () => {
    const legacy = await buildLegacyMfz(DB_JSON, '4831', MFZ_KDF_ITERATIONS_LEGACY, META);
    const header = parseMfzHeader(legacy);
    expect(header).not.toBeNull();
    // غياب الحقول الجديدة يعني الصيغة 1 والدورات = rounds
    expect(header?.formatVersion).toBe(1);
    expect(header?.kdfIterations).toBe(MFZ_KDF_ITERATIONS_LEGACY);
    expect(header?.rounds).toBe(MFZ_KDF_ITERATIONS_LEGACY);
    expect(header?.passphraseKind).toBeUndefined();

    const back = await decryptBackupFromMfz(legacy, '4831');
    expect(back.dbJson).toBe(DB_JSON);
    expect(back.header.formatVersion).toBe(1);
    await expect(decryptBackupFromMfz(legacy, '1111')).rejects.toThrow('mfz-wrong-pin');
  });

  it('ملف legacy من 3.2.x بدورات 4000 (رمز التطبيق القديم) يُفكّ كذلك', async () => {
    const legacy = await buildLegacyMfz(DB_JSON, '1234', 4_000, META);
    const header = parseMfzHeader(legacy);
    expect(header?.kdfIterations).toBe(4_000);
    expect(header?.formatVersion).toBe(1);
    expect((await decryptBackupFromMfz(legacy, '1234')).dbJson).toBe(DB_JSON);
  });

  it('ملف حديث بلا rounds لكن بكdfIterations مقبول (قارئ متسامح للأمام)', () => {
    const file = JSON.stringify({
      format: 'mfz1',
      version: 1,
      kdf: 'PBKDF2-HMAC-SHA256',
      formatVersion: 2,
      kdfIterations: 150_000,
      salt: 'a'.repeat(32),
      iv: 'b'.repeat(32),
      mac: 'c'.repeat(64),
      data: '00ff',
      profileId: 'p',
      profileName: 'n',
      exportedAt: '2026-01-01T00:00:00.000Z',
    });
    const header = parseMfzHeader(file);
    expect(header?.kdfIterations).toBe(150_000);
    expect(header?.rounds).toBe(150_000);
  });
});

describe('٥) حواجز الأمان: تلف، عبث، دورات ضخمة', () => {
  it('ترويسة تالفة أو صيغة غير معروفة ⇒ mfz-corrupt', async () => {
    await expect(decryptBackupFromMfz('{}', '4831')).rejects.toThrow('mfz-corrupt');
    await expect(decryptBackupFromMfz('', '4831')).rejects.toThrow('mfz-corrupt');
    await expect(decryptBackupFromMfz('[]', '4831')).rejects.toThrow('mfz-corrupt');
    const newFile = await encryptBackupToMfz(DB_JSON, 'wallet-2026-ok', META, new Date(), {
      iterations: TEST_MFZ_ROUNDS,
    });
    const obj = JSON.parse(newFile) as Record<string, unknown>;
    const patch = (extra: Record<string, unknown>): string => JSON.stringify({ ...obj, ...extra });
    await expect(decryptBackupFromMfz(patch({ format: 'mfz2' }), 'x')).rejects.toThrow(
      'mfz-corrupt'
    );
    await expect(decryptBackupFromMfz(patch({ version: 2 }), 'x')).rejects.toThrow('mfz-corrupt');
    await expect(decryptBackupFromMfz(patch({ data: 'zz' }), 'x')).rejects.toThrow('mfz-corrupt');
    await expect(decryptBackupFromMfz(patch({ salt: 'ab' }), 'x')).rejects.toThrow('mfz-corrupt');
    // formatVersion مستقبلي غير معروف لا يُخمَّن
    await expect(decryptBackupFromMfz(patch({ formatVersion: 3 }), 'x')).rejects.toThrow(
      'mfz-corrupt'
    );
  });

  it('حارس DoS: دورات غير صحيحة أو > MFZ_MAX_ROUNDS تُرفض قبل أي اشتقاق', () => {
    const base = {
      format: 'mfz1',
      version: 1,
      kdf: 'PBKDF2-HMAC-SHA256',
      salt: 'a'.repeat(32),
      iv: 'b'.repeat(32),
      mac: 'c'.repeat(64),
      data: '00ff',
      profileId: 'p',
      profileName: 'n',
      exportedAt: '2026-01-01T00:00:00.000Z',
    };
    const build = (extra: Record<string, unknown>): string =>
      JSON.stringify({ ...base, ...extra });

    expect(parseMfzHeader(build({ rounds: 12_000 }))).not.toBeNull();
    // فوق السقف
    expect(parseMfzHeader(build({ rounds: MFZ_MAX_ROUNDS + 1 }))).toBeNull();
    expect(parseMfzHeader(build({ rounds: 12_000, kdfIterations: 2_000_000 }))).toBeNull();
    // صفر أو كسري أو سالب
    expect(parseMfzHeader(build({ rounds: 0 }))).toBeNull();
    expect(parseMfzHeader(build({ rounds: 12_000, kdfIterations: 1.5 }))).toBeNull();
    expect(parseMfzHeader(build({ rounds: -12_000 }))).toBeNull();
    // والحد الأقصى نفسه مقبول
    expect(parseMfzHeader(build({ rounds: MFZ_MAX_ROUNDS }))).not.toBeNull();
  });

  it('عبث في data/mac/iv يُرفض بـ mfz-wrong-pin (التوقيع قبل فك التشفير)', async () => {
    const mfz = await encryptBackupToMfz(DB_JSON, 'wallet-2026-ok', META, new Date(), {
      iterations: TEST_MFZ_ROUNDS,
    });
    const obj = JSON.parse(mfz) as { data: string; mac: string; iv: string };
    const patch = (extra: Record<string, string>): string =>
      JSON.stringify({ ...(JSON.parse(mfz) as Record<string, unknown>), ...extra });
    await expect(
      decryptBackupFromMfz(patch({ data: flipHex(obj.data) }), 'wallet-2026-ok')
    ).rejects.toThrow('mfz-wrong-pin');
    await expect(
      decryptBackupFromMfz(patch({ mac: flipHex(obj.mac) }), 'wallet-2026-ok')
    ).rejects.toThrow('mfz-wrong-pin');
    await expect(
      decryptBackupFromMfz(patch({ iv: flipHex(obj.iv) }), 'wallet-2026-ok')
    ).rejects.toThrow('mfz-wrong-pin');
  });

  it('عبارة ضعيفة في مسار «قوية» ⇒ mfz-weak-passphrase، ودورات غير صالحة ⇒ mfz-bad-iterations', async () => {
    await expect(
      encryptBackupToMfz(DB_JSON, 'abc1', META, new Date(), { iterations: TEST_MFZ_ROUNDS })
    ).rejects.toThrow('mfz-weak-passphrase');
    await expect(
      encryptBackupToMfz(DB_JSON, '12345678', META, new Date(), { iterations: TEST_MFZ_ROUNDS })
    ).rejects.toThrow('mfz-weak-passphrase');
    await expect(
      encryptBackupToMfz(DB_JSON, 'wallet-2026-ok', META, new Date(), { iterations: 0 })
    ).rejects.toThrow('mfz-bad-iterations');
    await expect(
      encryptBackupToMfz(DB_JSON, 'wallet-2026-ok', META, new Date(), {
        iterations: MFZ_MAX_ROUNDS + 1,
      })
    ).rejects.toThrow('mfz-bad-iterations');
    await expect(encryptBackupToMfz('', 'wallet-2026-ok', META)).rejects.toThrow('mfz-empty');
  });
});

describe('٦) عدّاد المحاولات المتصاعد في SecureStore', () => {
  it('التصعيد: ٣٠ث ثم دقيقتان ثم ١٠د كسقف لا يُتجاوز', async () => {
    await setPin('1234');
    let at = 10_000_000;

    const first = await triggerLock(at);
    expect(first.attemptsLeft).toBe(0);
    expect(first.lockedUntil - at).toBe(PIN_LOCKOUT_STAGES_MS[0]);
    expect(first.stage).toBe(0);

    at = first.lockedUntil;
    const second = await triggerLock(at);
    expect(second.lockedUntil - at).toBe(PIN_LOCKOUT_STAGES_MS[1]);
    expect(second.stage).toBe(1);

    at = second.lockedUntil;
    const third = await triggerLock(at);
    expect(third.lockedUntil - at).toBe(PIN_LOCKOUT_STAGES_MS[2]);
    expect(third.stage).toBe(2);

    // بعد السقف: يبقى ١٠ دقائق دائماً ولا يتضاعف
    at = third.lockedUntil;
    const fourth = await triggerLock(at);
    expect(fourth.lockedUntil - at).toBe(PIN_LOCKOUT_STAGES_MS[2]);
    expect(fourth.stage).toBe(2);
    expect((await getPinAttemptState(at + 1)).stage).toBe(2);
  });

  it('العدّاد في SecureStore v2، وAsyncStorage v1 لا يُكتب أبداً', async () => {
    await registerPinFailure(1_000);
    expect(await SecureStore.getItemAsync(ATTEMPTS_SECURE_KEY)).toBeTruthy();
    expect(await AsyncStorage.getItem(ATTEMPTS_LEGACY_KEY)).toBeNull();
  });

  it('ترحيل عدّاد AsyncStorage القديم مرة واحدة ثم حذفه', async () => {
    await AsyncStorage.setItem(
      ATTEMPTS_LEGACY_KEY,
      JSON.stringify({ failures: 3, lockedUntil: 0 })
    );
    const state = await getPinAttemptState(5_000);
    expect(state).toEqual({ attemptsLeft: 2, lockedUntil: 0, stage: 0 });

    const migrated = JSON.parse((await SecureStore.getItemAsync(ATTEMPTS_SECURE_KEY)) as string);
    expect(migrated).toEqual({ failures: 3, lockedUntil: 0, stage: 0, locks: 0 });
    // لا يُكتب القديم مرة أخرى، والمفتاح القديم يُمسح بعد نجاح الترحيل
    expect(await AsyncStorage.getItem(ATTEMPTS_LEGACY_KEY)).toBeNull();
    await registerPinFailure(5_001);
    expect(await AsyncStorage.getItem(ATTEMPTS_LEGACY_KEY)).toBeNull();
  });

  it('تعطّل SecureStore: العدّاد يبقى في الذاكرة ولا يُكتب في AsyncStorage', async () => {
    const spy = jest
      .spyOn(SecureStore, 'setItemAsync')
      .mockRejectedValue(new Error('keystore dead'));
    try {
      const at = 7_000;
      for (let i = 0; i < PIN_MAX_ATTEMPTS; i++) await registerPinFailure(at);
      const locked = await getPinAttemptState(at + 1);
      expect(locked.attemptsLeft).toBe(0);
      expect(__isAttemptCounterMemoryOnlyForTests()).toBe(true);
      expect(await AsyncStorage.getItem(ATTEMPTS_LEGACY_KEY)).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it('getPinAttemptState لا يرمي أبداً ولو تعطّلت القراءة كلها', async () => {
    const spy = jest
      .spyOn(SecureStore, 'getItemAsync')
      .mockRejectedValue(new Error('keystore dead'));
    try {
      await expect(getPinAttemptState(1)).resolves.toEqual({
        attemptsLeft: PIN_MAX_ATTEMPTS,
        lockedUntil: 0,
        stage: 0,
      });
    } finally {
      spy.mockRestore();
    }
  });

  it('نجاح التحقق يُصفّر التصعيد (stage يعود 0)', async () => {
    await setPin('1234');
    await triggerLock(20_000_000);
    expect((await getPinAttemptState(20_000_001)).stage).toBe(0);

    expect(await verifyPin('1234')).toBe(true);
    expect(await getPinAttemptState(20_000_002)).toEqual({
      attemptsLeft: PIN_MAX_ATTEMPTS,
      lockedUntil: 0,
      stage: 0,
    });
    // ثم تصفير صريح لا يغيّر شيئاً
    await resetPinFailures();
    expect((await getPinAttemptState(20_000_003)).stage).toBe(0);
  });
});

describe('٧) الوضع المحلي المشتق (fallback) صار اختياراً صريحاً', () => {
  it('isFallbackCompatEnabled افتراضياً false، والتفعيل/الإيقاف يعودان صحيحين', async () => {
    expect(await isFallbackCompatEnabled()).toBe(false);
    await setFallbackCompatEnabled(true);
    expect(await isFallbackCompatEnabled()).toBe(true);
    expect(await AsyncStorage.getItem(FALLBACK_COMPAT_KEY)).toBe('1');
    await setFallbackCompatEnabled(false);
    expect(await isFallbackCompatEnabled()).toBe(false);
    expect(await AsyncStorage.getItem(FALLBACK_COMPAT_KEY)).toBeNull();
  });

  it('setFallbackCompatEnabled لا يرمي أبداً عند تعطّل التخزين', async () => {
    const spy = jest
      .spyOn(AsyncStorage, 'setItem')
      .mockRejectedValue(new Error('disk dead'));
    try {
      await expect(setFallbackCompatEnabled(true)).resolves.toBeUndefined();
      expect(await isFallbackCompatEnabled()).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it('SecureStore معطّل وبلا موافقة ⇒ locked، ولا تُنشأ بذرة صامتة', async () => {
    const getSpy = jest
      .spyOn(SecureStore, 'getItemAsync')
      .mockRejectedValue(new Error('keystore dead'));
    const setSpy = jest
      .spyOn(SecureStore, 'setItemAsync')
      .mockRejectedValue(new Error('keystore dead'));
    try {
      __resetCryptStateForTests();
      expect(await getCryptModeAsync()).toBe('locked');
      // لا بذرة محلية ولا علامة وضع: لا كتابة بمفتاح أضعف بصمت
      expect(await AsyncStorage.getItem(FALLBACK_SEED_KEY)).toBeNull();
      expect(await AsyncStorage.getItem(CRYPT_MODE_KEY)).toBeNull();
    } finally {
      getSpy.mockRestore();
      setSpy.mockRestore();
    }
  });

  it('SecureStore معطّل + موافقة صريحة ⇒ fallback (حالة شاومي الموثّقة)', async () => {
    await setFallbackCompatEnabled(true);
    const getSpy = jest
      .spyOn(SecureStore, 'getItemAsync')
      .mockRejectedValue(new Error('keystore dead'));
    const setSpy = jest
      .spyOn(SecureStore, 'setItemAsync')
      .mockRejectedValue(new Error('keystore dead'));
    try {
      __resetCryptStateForTests();
      expect(await getCryptModeAsync()).toBe('fallback');
      expect(await AsyncStorage.getItem(CRYPT_MODE_KEY)).toBe('fallback');
      expect(await AsyncStorage.getItem(FALLBACK_SEED_KEY)).toMatch(/^[0-9a-f]{64}$/);
    } finally {
      getSpy.mockRestore();
      setSpy.mockRestore();
    }
  });

  it('جهاز قديم يحمل MODE_MARKER=fallback يبقى يعمل بلا أي موافقة (لا قفل للإصدارات القديمة)', async () => {
    // بذرة قديمة بلا عدد دورات محفوظ ⇒ 1000 دورة (كلفة صغيرة، والسلوك هو المقصود)
    await AsyncStorage.setItem(FALLBACK_SEED_KEY, 'ab'.repeat(32));
    await AsyncStorage.setItem(CRYPT_MODE_KEY, 'fallback');
    __resetCryptStateForTests();
    expect(await isFallbackCompatEnabled()).toBe(false);
    expect(await getCryptModeAsync()).toBe('fallback');
  });
});

describe('٨) الترقية الشفافة لسجل الرمز', () => {
  it('سجل بدورات أقل يُرقّى بعد نجاح التحقق، والدخول يبقى ناجحاً', async () => {
    const oldSalt = await writeLegacyPinRecord('1234', 30);
    expect(await verifyPin('1234')).toBe(true);

    const upgraded = JSON.parse((await SecureStore.getItemAsync(PIN_KEY)) as string) as {
      salt: string;
      rounds: number;
      createdAt: string;
    };
    expect(upgraded.rounds).toBe(TEST_PIN_ROUNDS);
    // ملح جديد (لا إعادة استعمال) مع الحفاظ على وقت الإنشاء الأصلي
    expect(upgraded.salt).not.toBe(oldSalt);
    expect(upgraded.createdAt).toBe('2020-01-01T00:00:00.000Z');
    // والرمز نفسه يعمل بعد الترقية
    expect(await verifyPin('1234')).toBe(true);
    expect(await verifyPin('9999')).toBe(false);
  });

  it('فشل كتابة الترقية لا يُفشل الدخول نفسه (أفضل جهد)', async () => {
    await writeLegacyPinRecord('1234', 30);
    const spy = jest
      .spyOn(SecureStore, 'setItemAsync')
      .mockRejectedValue(new Error('keystore dead'));
    try {
      await expect(verifyPin('1234')).resolves.toBe(true);
    } finally {
      spy.mockRestore();
    }
    const stillOld = JSON.parse((await SecureStore.getItemAsync(PIN_KEY)) as string) as {
      rounds: number;
    };
    expect(stillOld.rounds).toBe(30);
  });
});
