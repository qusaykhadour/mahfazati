import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { __reset as resetAsyncStorage } from '../../__mocks__/async-storage';
import { __reset as resetSecureStore } from '../../__mocks__/expo-secure-store';
import {
  PIN_LOCKOUT_MS,
  PIN_MAX_ATTEMPTS,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  __resetPinStateForTests,
  buildMfzFileName,
  changePin,
  clearPin,
  decryptBackupFromMfz,
  encryptBackupToMfz,
  getPinAttemptState,
  hasPinSet,
  isMfzText,
  parseMfzHeader,
  registerPinFailure,
  resetPinFailures,
  setPin,
  validatePinFormat,
  verifyPin,
} from '../pin-crypto';

/**
 * اختبارات رمز الدخول الرئيسي وملف النسخة الاحتياطية `.mfz`:
 *  - الرمز يُخزَّن مجزّأً (PBKDF2) بملح عشوائي في SecureStore، ولا يُخزَّن نصاً أبداً.
 *  - القفل المؤقت بعد ٥ محاولات (٣٠ ثانية) يُشتق من عدّاد AsyncStorage.
 *  - ملف `.mfz` يفكّ على جهاز آخر وبعد تغيير الرمز لأنه يحمل ترويسته كاملة.
 */

// PBKDF2 في الاختبار يعمل عبر expo-crypto الوهمي — نمنح وقتاً كافياً
jest.setTimeout(60_000);

const SAMPLE_DB = JSON.stringify({
  version: 3,
  accounts: [{ id: 'a1', name: 'كاش', balance: 125000 }],
  notes: 'رصيد المحفظة 💰 — نص عربي مع إيموجي',
});

const META = { profileId: 'p-1', profileName: 'شخصي' };

/** يقلب أول حرف hex — أصغر عبث ممكن يكفي لكسر التوقيع */
function flipHex(hex: string): string {
  return (hex.charAt(0) === '0' ? '1' : '0') + hex.slice(1);
}

beforeEach(() => {
  __resetPinStateForTests();
  resetSecureStore();
  resetAsyncStorage();
});

describe('الثوابت', () => {
  it('تطابق العقد المتفق عليه مع settings.tsx', () => {
    expect(PIN_MIN_LENGTH).toBe(4);
    expect(PIN_MAX_LENGTH).toBe(6);
    expect(PIN_MAX_ATTEMPTS).toBe(5);
    expect(PIN_LOCKOUT_MS).toBe(30_000);
  });
});

describe('validatePinFormat', () => {
  it('يقبل ٤–٦ أرقام فقط ويرفض ما عداها', () => {
    expect(validatePinFormat('1234')).toBe(true);
    expect(validatePinFormat('12345')).toBe(true);
    expect(validatePinFormat('123456')).toBe(true);
    expect(validatePinFormat('123')).toBe(false);
    expect(validatePinFormat('1234567')).toBe(false);
    expect(validatePinFormat('12a4')).toBe(false);
    expect(validatePinFormat('12 4')).toBe(false);
    expect(validatePinFormat('')).toBe(false);
    // أرقام هندية/عربية مشرقية ليست أرقاماً لاتينية — لا تُقبل في سجل الرمز
    expect(validatePinFormat('١٢٣٤')).toBe(false);
  });
});

describe('دورة حياة الرمز: ضبط / تحقق / تغيير / حذف', () => {
  it('يبدأ بلا رمز، ويضبط الرمز مجزّأً بملح عشوائي', async () => {
    expect(await hasPinSet()).toBe(false);

    await setPin('1234');
    expect(await hasPinSet()).toBe(true);

    // السجل الخام: لا يحتوي الرمز نصاً، بل ملح ١٦ بايت و hash ٣٢ بايت
    const raw = await SecureStore.getItemAsync('mahfazati.pin.v1');
    expect(raw).toBeTruthy();
    const record = JSON.parse(raw as string) as {
      salt: string;
      hash: string;
      rounds: number;
      createdAt: string;
    };
    expect(record.salt).toMatch(/^[0-9a-f]{32}$/);
    expect(record.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(record.rounds).toBe(4000);
    expect(Number.isNaN(Date.parse(record.createdAt))).toBe(false);
    expect(JSON.stringify(record)).not.toContain('1234');
  });

  it('تحقق صحيح/خاطئ، ورفض الضبط المزدوج، وتغيير الرمز', async () => {
    await setPin('1234');
    expect(await verifyPin('1234')).toBe(true);
    expect(await verifyPin('9999')).toBe(false);
    expect(await verifyPin('')).toBe(false);

    // رمز موجود ⇒ لا ضبط ثانٍ فوقه
    await expect(setPin('5678')).rejects.toThrow('pin-exists');

    // تغيير بالرمز الخطأ يفشل ولا يمسّ السجل
    expect(await changePin('9999', '5678')).toBe(false);
    expect(await verifyPin('1234')).toBe(true);

    // تغيير صحيح
    expect(await changePin('1234', '5678')).toBe(true);
    expect(await verifyPin('1234')).toBe(false);
    expect(await verifyPin('5678')).toBe(true);
  });

  it('الحذف يُبطل الرمز ويعيد الحالة لـ«بلا رمز»', async () => {
    await setPin('246810');
    await clearPin();
    expect(await hasPinSet()).toBe(false);
    expect(await verifyPin('246810')).toBe(false);
  });

  it('يرفض ضبط صيغة غير صالحة برسالة pin-invalid', async () => {
    await expect(setPin('123')).rejects.toThrow('pin-invalid');
    await expect(setPin('1234567')).rejects.toThrow('pin-invalid');
    await expect(setPin('12a4')).rejects.toThrow('pin-invalid');
    expect(await hasPinSet()).toBe(false);
  });
});

describe('القفل المؤقت بعد المحاولات الفاشلة', () => {
  it('ينقص العدّاد، يقفل عند الخامسة، ويُفتح بعد مرور المدة', async () => {
    await setPin('1234');
    const t0 = 1_000_000;

    const first = await registerPinFailure(t0);
    expect(first).toEqual({ attemptsLeft: 4, lockedUntil: 0 });
    expect((await registerPinFailure(t0 + 1)).attemptsLeft).toBe(3);
    expect((await registerPinFailure(t0 + 2)).attemptsLeft).toBe(2);
    expect((await registerPinFailure(t0 + 3)).attemptsLeft).toBe(1);

    // المحاولة الخامسة = قفل ٣٠ ثانية وتصفير العدّاد
    const locked = await registerPinFailure(t0 + 4);
    expect(locked.attemptsLeft).toBe(0);
    expect(locked.lockedUntil).toBe(t0 + 4 + PIN_LOCKOUT_MS);

    // العدّاد محفوظ في AsyncStorage بالمفتاح المتفق عليه
    const rawAttempts = await AsyncStorage.getItem('mahfazati.pin.attempts.v1');
    expect(JSON.parse(rawAttempts as string)).toEqual({
      failures: 0,
      lockedUntil: t0 + 4 + PIN_LOCKOUT_MS,
    });

    // داخل المدة: مقفل، وصفر محاولات
    const almost = await getPinAttemptState(t0 + 4 + PIN_LOCKOUT_MS - 1);
    expect(almost.attemptsLeft).toBe(0);
    expect(almost.lockedUntil).toBe(t0 + 4 + PIN_LOCKOUT_MS);

    // محاولة فاشلة أثناء القفل لا تمدّد المدة ولا تزيد العدّاد
    const duringLock = await registerPinFailure(t0 + 4 + 10);
    expect(duringLock).toEqual({ attemptsLeft: 0, lockedUntil: t0 + 4 + PIN_LOCKOUT_MS });

    // بعد انتهاء المدة: غير مقفل، والمحاولات كاملة من جديد
    const expired = await getPinAttemptState(t0 + 4 + PIN_LOCKOUT_MS);
    expect(expired).toEqual({ attemptsLeft: PIN_MAX_ATTEMPTS, lockedUntil: 0 });
    expect((await registerPinFailure(t0 + 4 + PIN_LOCKOUT_MS)).attemptsLeft).toBe(4);
  });

  it('resetPinFailures يصفّر العدّاد والقفل معاً', async () => {
    const t0 = 5_000_000;
    for (let i = 0; i < PIN_MAX_ATTEMPTS; i++) await registerPinFailure(t0);
    expect((await getPinAttemptState(t0 + 1)).attemptsLeft).toBe(0);

    await resetPinFailures();
    expect(await getPinAttemptState(t0 + 1)).toEqual({
      attemptsLeft: PIN_MAX_ATTEMPTS,
      lockedUntil: 0,
    });
    // ولا محاولات قديمة تُستأنف
    expect((await registerPinFailure(t0 + 2)).attemptsLeft).toBe(4);
  });

  it('عدّاد تالف لا يعطّل القفل', async () => {
    await AsyncStorage.setItem('mahfazati.pin.attempts.v1', 'ليس JSON');
    expect(await getPinAttemptState(1)).toEqual({
      attemptsLeft: PIN_MAX_ATTEMPTS,
      lockedUntil: 0,
    });
  });

  it('عدد محاولات مبالغ فيه يُقصّ إلى صفر متبقٍ', async () => {
    await AsyncStorage.setItem('mahfazati.pin.attempts.v1', JSON.stringify({ failures: 99 }));
    const clamped = await getPinAttemptState(1);
    expect(clamped.attemptsLeft).toBe(0);
    expect(clamped.lockedUntil).toBe(0);
  });
});

describe('اسم ملف النسخة الاحتياطية', () => {
  it('يلخّص اسم الشخصية ويضع التاريخ المحلي', () => {
    const date = new Date(2026, 0, 2); // ٢ كانون الثاني ٢٠٢٦
    expect(buildMfzFileName('Home Space', date)).toBe('mahfazati-Home-Space-2026-01-02.mfz');
    expect(buildMfzFileName('  my-wallet!! ', date)).toBe('mahfazati-my-wallet-2026-01-02.mfz');
    // اسم غير لاتيني بالكامل ⇒ الاسم البديل
    expect(buildMfzFileName('محفظتي', date)).toBe('mahfazati-space-2026-01-02.mfz');
    expect(buildMfzFileName('', date)).toBe('mahfazati-space-2026-01-02.mfz');
    // بلا تاريخ: تاريخ اليوم بصيغة YYYY-MM-DD
    expect(buildMfzFileName('home')).toMatch(/^mahfazati-home-\d{4}-\d{2}-\d{2}\.mfz$/);
  });
});

describe('ملف .mfz — التشفير وفك التشفير', () => {
  it('رحلة كاملة: تشفير ثم فك يعيد نفس JSON تماماً', async () => {
    const mfz = await encryptBackupToMfz(SAMPLE_DB, '4831', META, new Date('2026-12-07T10:00:00.000Z'));
    expect(typeof mfz).toBe('string');
    expect(isMfzText(mfz)).toBe(true);

    const header = parseMfzHeader(mfz);
    expect(header).not.toBeNull();
    expect(header?.format).toBe('mfz1');
    expect(header?.version).toBe(1);
    expect(header?.kdf).toBe('PBKDF2-HMAC-SHA256');
    expect(header?.rounds).toBe(12000);
    expect(header?.salt).toMatch(/^[0-9a-f]{32}$/);
    expect(header?.iv).toMatch(/^[0-9a-f]{32}$/);
    expect(header?.mac).toMatch(/^[0-9a-f]{64}$/);
    expect(header?.profileId).toBe('p-1');
    expect(header?.profileName).toBe('شخصي');
    expect(header?.exportedAt).toBe('2026-12-07T10:00:00.000Z');

    const back = await decryptBackupFromMfz(mfz, '4831');
    expect(back.dbJson).toBe(SAMPLE_DB);
    expect(back.header.profileId).toBe('p-1');
    expect(JSON.parse(back.dbJson).notes).toContain('💰');
  });

  it('الملف يحمل ترويسته: يُفكّ على «جهاز آخر» بعد تغيير الرمز', async () => {
    await setPin('1234');
    const mfz = await encryptBackupToMfz(SAMPLE_DB, '1234', META);
    expect(await changePin('1234', '9999')).toBe(true);
    // الرمز تغيّر، لكن الملف يحمل ملحه ودوراته فبقي قابلاً للفك بالرمز القديم
    expect((await decryptBackupFromMfz(mfz, '1234')).dbJson).toBe(SAMPLE_DB);

    // «جهاز آخر»: لا سجل رمز ولا عدّاد أصلاً
    resetSecureStore();
    resetAsyncStorage();
    __resetPinStateForTests();
    expect(await hasPinSet()).toBe(false);
    expect((await decryptBackupFromMfz(mfz, '1234')).dbJson).toBe(SAMPLE_DB);
  });

  it('الرمز الخاطئ يُرفض قبل فك التشفير', async () => {
    const mfz = await encryptBackupToMfz(SAMPLE_DB, '4831', META);
    await expect(decryptBackupFromMfz(mfz, '1111')).rejects.toThrow('mfz-wrong-pin');
    await expect(decryptBackupFromMfz(mfz, '')).rejects.toThrow('mfz-wrong-pin');
  });

  it('أي عبث في data أو mac أو iv يُكتشف', async () => {
    const mfz = await encryptBackupToMfz(SAMPLE_DB, '4831', META);
    const tampered = (patch: Record<string, string>): string =>
      JSON.stringify({ ...(JSON.parse(mfz) as Record<string, unknown>), ...patch });

    const obj = JSON.parse(mfz) as { data: string; mac: string; iv: string };
    await expect(
      decryptBackupFromMfz(tampered({ data: flipHex(obj.data) }), '4831')
    ).rejects.toThrow('mfz-wrong-pin');
    await expect(
      decryptBackupFromMfz(tampered({ mac: flipHex(obj.mac) }), '4831')
    ).rejects.toThrow('mfz-wrong-pin');
    await expect(
      decryptBackupFromMfz(tampered({ iv: flipHex(obj.iv) }), '4831')
    ).rejects.toThrow('mfz-wrong-pin');
  });

  it('الملف التالف أو غير المطابق للصيغة يُرفض بـ mfz-corrupt', async () => {
    await expect(decryptBackupFromMfz('{}', '4831')).rejects.toThrow('mfz-corrupt');
    await expect(decryptBackupFromMfz('ليس ملفاً', '4831')).rejects.toThrow('mfz-corrupt');
    await expect(decryptBackupFromMfz('{"format":"mfz1"}', '4831')).rejects.toThrow('mfz-corrupt');
    const missingData = JSON.stringify({
      format: 'mfz1',
      version: 1,
      kdf: 'PBKDF2-HMAC-SHA256',
      rounds: 12000,
      salt: 'a'.repeat(32),
      iv: 'b'.repeat(32),
      mac: 'c'.repeat(64),
      profileId: 'p',
      profileName: 'n',
      exportedAt: '2026-01-01T00:00:00.000Z',
    });
    await expect(decryptBackupFromMfz(missingData, '4831')).rejects.toThrow('mfz-corrupt');
    // ملح بطول خاطئ = تلف، لا رمز خاطئ
    await expect(
      decryptBackupFromMfz(missingData.replace(/"salt":"a+"/, '"salt":"ab"'), '4831')
    ).rejects.toThrow('mfz-corrupt');
  });

  it('isMfzText / parseMfzHeader لا يرميان على أي مدخل', () => {
    expect(isMfzText('')).toBe(false);
    expect(isMfzText('{"accounts":[]}')).toBe(false);
    expect(isMfzText('null')).toBe(false);
    expect(isMfzText('[1,2,3]')).toBe(false);
    expect(isMfzText('{"format":"mfz2"}')).toBe(false);
    expect(parseMfzHeader('ليس JSON')).toBeNull();
    expect(parseMfzHeader('')).toBeNull();
  });
});
