import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as Crypto from 'expo-crypto';
import aesjs from 'aes-js';
import { __reset as resetAsyncStorage } from '../../__mocks__/async-storage';
import { __reset as resetSecureStore } from '../../__mocks__/expo-secure-store';
import {
  fromHex,
  hmacSha256Hex,
  pbkdf2Hex,
  sha256Hex,
  toHex,
  utf8ToBytes,
} from '../crypt';
import { createSpace, createUser } from '../profiles';
import {
  MAX_AMOUNT_MINOR,
  MAX_MONEY_MINOR,
  assertMoneyMinor,
  numberToMinor,
  parseAmount,
} from '../money';
import {
  MAX_KDF_ITERATIONS,
  MFZ_FORMAT_VERSION,
  MFZ_MAX_ROUNDS,
  MFZ_V2_INVALID,
  MfzFormatError,
  __resetPinStateForTests,
  decryptBackupFromMfz,
  encryptBackupToMfz,
  isMfzText,
  parseMfzHeader,
  type MfzMeta,
} from '../pin-crypto';

/**
 * اختبارات تقوية المراجعة الأمنية (v3.5.0):
 *  ١) معرّفات المساحات/المستخدمين من مولّد عشوائي تشفيري (لا Math.random).
 *  ٢) حارس المبالغ الصارم `assertMoneyMinor` (يرمي ولا يقيّد).
 *  ٣) ترويسة `.mfz` v2: سقف صريح للدورات (DoS)، ومنع أي نزول صامت من v2 إلى v1.
 *  ٤) ترتيب فكّ الملف: HMAC بزمن ثابت **قبل** أي AES — إثبات أن مسار الفكّ
 *     لا يُلمس إطلاقاً عند توقيع فاسد.
 *
 * ملاحظة سرعة: كل PBKDF2 هنا بدورات اختبارية صغيرة (`opts.iterations` أو 120)
 * بدل 150000 الإنتاجية، فلا يستغرق الملف ثواني طويلة.
 */

jest.setTimeout(120_000);

/** دورات ملف `.mfz` داخل الاختبار (الإنتاج 150000) */
const TEST_MFZ_ROUNDS = 120;

const DB_JSON = JSON.stringify({
  version: 3,
  accounts: [{ id: 'a1', name: 'كاش', balance: 125000 }],
  note: 'نص عربي مع إيموجي 💰',
});

const META: MfzMeta = { profileId: 'p-1', profileName: 'شخصي' };

/** ترويسة أساسية صالحة غير مشفّرة فعلياً — لاختبار التحليل وحده */
const HEADER_BASE: Record<string, unknown> = {
  format: 'mfz1',
  version: 1,
  kdf: 'PBKDF2-HMAC-SHA256',
  salt: 'a'.repeat(32),
  iv: 'b'.repeat(32),
  mac: 'c'.repeat(64),
  data: '00ff',
  profileId: 'p-1',
  profileName: 'n',
  exportedAt: '2026-01-01T00:00:00.000Z',
};

/** يبني نص ترويسة (بلا formatVersion ⇒ صيغة v1 القديمة) */
function headerText(extra: Record<string, unknown>): string {
  return JSON.stringify({ ...HEADER_BASE, ...extra });
}

/** يقلب أول حرف hex — أصغر عبث ممكن يكفي لكسر التوقيع */
function flipHex(hex: string): string {
  return (hex.charAt(0) === '0' ? '1' : '0') + hex.slice(1);
}

/* ---------- عدّاد كائن AES: يثبت أن مسار الفكّ لم يُلمس ---------- */

type AesCtrLike = {
  encrypt(bytes: Uint8Array): Uint8Array;
  decrypt(bytes: Uint8Array): Uint8Array;
};
type CtrFactory = new (key: Uint8Array, counter: Uint8Array) => AesCtrLike;

/**
 * يلفّ `aesjs.ModeOfOperation.ctr` بعدّاد استدعاءات.
 * `aes-js` يُصدَّر كـCommonJS لنفس نسخة الوحدة المستوردة في `pin-crypto.ts`،
 * فاستبدال الخاصية هنا يلتقط كل إنشاء لكائن AES في أثناء الاختبار.
 */
function installCtrCounter(): { calls: () => number; restore: () => void } {
  const holder = aesjs.ModeOfOperation as unknown as { ctr: CtrFactory };
  const real = holder.ctr;
  let calls = 0;
  const wrapped = function (this: unknown, key: unknown, counter: unknown): AesCtrLike {
    calls += 1;
    return new real(key as Uint8Array, counter as Uint8Array);
  };
  holder.ctr = wrapped as unknown as CtrFactory;
  return {
    calls: () => calls,
    restore: () => {
      holder.ctr = real;
    },
  };
}

/* ---------- بناء ملف v1 قديم (3.2.x / 3.3.0) بلا formatVersion ---------- */

async function buildLegacyV1Mfz(
  dbJson: string,
  passphrase: string,
  rounds: number
): Promise<string> {
  const salt = '11'.repeat(16);
  const iv = '22'.repeat(16);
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
    profileId: 'p-legacy',
    profileName: 'قديم',
    exportedAt: '2026-01-01T00:00:00.000Z',
    data,
  });
}

beforeEach(() => {
  __resetPinStateForTests();
  resetSecureStore();
  resetAsyncStorage();
});

/* ==================================================================== */
/* ١) معرّفات آمنة تشفيرياً                                            */
/* ==================================================================== */

describe('١) معرّفات المساحات والمستخدمين', () => {
  /** حامل `randomUUID` القابل للحقن في الاختبار (غائب في الـ mock افتراضياً) */
  const cryptoHolder = Crypto as unknown as { randomUUID?: () => unknown };

  /** يستعيد `randomUUID` إلى ما كان عليه قبل الاختبار */
  const restoreUuid = (had: boolean, original: (() => unknown) | undefined): void => {
    if (had) cryptoHolder.randomUUID = original;
    else delete cryptoHolder.randomUUID;
  };

  it('صيغة المعرّف: بادئة مقروءة + ١٦ بايت hex (32 حرفاً)', async () => {
    const space = await createSpace('بيت');
    const user = await createUser('قصي');

    expect(space.id).toMatch(/^p-[0-9a-f]{32}$/);
    expect(user.id).toMatch(/^u-[0-9a-f]{32}$/);
    // البادئتان مختلفتان: لا التباس بين مستخدم ومساحة في السجلات
    expect(space.id.slice(0, 2)).toBe('p-');
    expect(user.id.slice(0, 2)).toBe('u-');
    expect(space.id.slice(2)).not.toBe(user.id.slice(2));
  });

  it('٢٠٠٠ معرّف مولَّد بلا أي تكرار', async () => {
    const ids = new Set<string>();
    // دفعات صغيرة مع تصفير المخزن: يبقى الاختبار سريعاً والفهرس لا يتضخم
    for (let batch = 0; batch < 10; batch += 1) {
      resetAsyncStorage();
      for (let index = 0; index < 200; index += 1) {
        const space = await createSpace(`space-${batch}-${index}`);
        ids.add(space.id);
      }
    }
    expect(ids.size).toBe(2000);
    for (const id of ids) expect(id).toMatch(/^p-[0-9a-f]{32}$/);
  });

  it('المسار الإنتاجي: Crypto.randomUUID يُستعمل ولا تُطلب بايتات احتياطية', async () => {
    const hadUuid = 'randomUUID' in cryptoHolder;
    const original = cryptoHolder.randomUUID;
    const fixedUuid = '3b241101-e2bb-4255-8caf-4136c566a962';
    cryptoHolder.randomUUID = () => fixedUuid;
    const bytesSpy = jest.spyOn(Crypto, 'getRandomBytesAsync');
    try {
      const space = await createSpace('uuid-space');
      // UUID v4 بلا فواصل: صيغة موحّدة مع المسار الاحتياطي
      expect(space.id).toBe('p-3b241101e2bb42558caf4136c566a962');
      expect(space.id.length).toBe(2 + 32);
      expect(bytesSpy).not.toHaveBeenCalled();

      const user = await createUser('uuid-user');
      expect(user.id).toBe('u-3b241101e2bb42558caf4136c566a962');
    } finally {
      bytesSpy.mockRestore();
      restoreUuid(hadUuid, original);
    }
  });

  it('المسار الاحتياطي: ١٦ بايت من getRandomBytesAsync، ولا Math.random إطلاقاً', async () => {
    const hadUuid = 'randomUUID' in cryptoHolder;
    const original = cryptoHolder.randomUUID;
    // نُزيل randomUUID كي نسلك الاحتياط (كما في الـ mock الحالي)
    delete cryptoHolder.randomUUID;
    // بايتات حتمية معروفة: 00 01 02 … 0f ⇒ '000102…0f' — يثبت الترميز hex والطول
    const bytesSpy = jest
      .spyOn(Crypto, 'getRandomBytesAsync')
      .mockImplementation(async (length: number): Promise<Uint8Array> => {
        const out = new Uint8Array(length);
        for (let i = 0; i < length; i += 1) out[i] = i % 256;
        return out;
      });
    const mathSpy = jest.spyOn(Math, 'random');
    try {
      const space = await createSpace('fallback-space');
      expect(space.id).toBe('p-000102030405060708090a0b0c0d0e0f');
      expect(bytesSpy).toHaveBeenCalledWith(16);
      // المولّد الضعيف لا يُستعمل مطلقاً — حتى كاحتياط
      expect(mathSpy).not.toHaveBeenCalled();
    } finally {
      mathSpy.mockRestore();
      bytesSpy.mockRestore();
      restoreUuid(hadUuid, original);
    }
  });

  it('كود profiles.ts خالٍ من استدعاء Math.random (فحص المصدر)', () => {
    const source = readFileSync(join(__dirname, '..', 'profiles.ts'), 'utf8');
    // نمنع الاستدعاء نفسه: ذكر الاسم في تعليق عربي توضيحي مسموح
    expect(source).not.toMatch(/Math\.random\s*\(/);
  });
});

/* ==================================================================== */
/* ٢) حارس المبالغ الصارم                                              */
/* ==================================================================== */

describe('٢) assertMoneyMinor', () => {
  it('السقف المُصدَّر: MAX_MONEY_MINOR = MAX_AMOUNT_MINOR = مليون مليار', () => {
    expect(MAX_MONEY_MINOR).toBe(1_000_000_000_000_000);
    expect(MAX_AMOUNT_MINOR).toBe(MAX_MONEY_MINOR);
  });

  it('يقبل الأعداد الصحيحة الآمنة داخل السقف (بالسالب أيضاً)', () => {
    expect(assertMoneyMinor(0)).toBe(0);
    expect(assertMoneyMinor(1)).toBe(1);
    expect(assertMoneyMinor(-1)).toBe(-1);
    expect(assertMoneyMinor(MAX_MONEY_MINOR)).toBe(MAX_MONEY_MINOR);
    expect(assertMoneyMinor(-MAX_MONEY_MINOR)).toBe(-MAX_MONEY_MINOR);
    expect(assertMoneyMinor(MAX_MONEY_MINOR - 1)).toBe(MAX_MONEY_MINOR - 1);
    expect(assertMoneyMinor(-(MAX_MONEY_MINOR - 1))).toBe(-(MAX_MONEY_MINOR - 1));
    // السالب مقصود: استرجاعات وأرصدة سالبة حالات حقيقية في الدفتر
    expect(assertMoneyMinor(-125_000, 'balance')).toBe(-125_000);
  });

  it('يرفض NaN / Infinity / الكسور / تجاوز السقف', () => {
    for (const bad of [
      NaN,
      Infinity,
      -Infinity,
      1.5,
      -0.5,
      MAX_MONEY_MINOR + 1,
      -(MAX_MONEY_MINOR + 1),
      Number.MAX_SAFE_INTEGER + 2,
      Number.MAX_VALUE,
    ]) {
      expect(() => assertMoneyMinor(bad, 'amount')).toThrow(RangeError);
    }
  });

  it('يرفض bigint والنصوص وnull وundefined والأشياء والدوال', () => {
    for (const bad of [
      1n,
      0n,
      '100',
      '',
      null,
      undefined,
      {},
      { amount: 1 },
      [1],
      true,
      false,
      Symbol('m'),
      () => 1,
    ]) {
      expect(() => assertMoneyMinor(bad, 'cap')).toThrow(RangeError);
    }
  });

  it('الرسالة تحمل اسم الحقل والقيمة المعقّمة، والخطأ RangeError', () => {
    let error: unknown;
    try {
      assertMoneyMinor(20_000_000_000_000_000, 'tx.amount');
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(RangeError);
    const message = (error as Error).message;
    expect(message).toContain('money-invalid');
    expect(message).toContain('tx.amount');
    expect(message).toContain('20000000000000000');

    // القيمة النصية تظهر معقّمة وبطول محدود، بلا محارف تحكم ولا أسطر جديدة
    let textError: unknown;
    try {
      assertMoneyMinor(`a\nb\tc${'\u0007'}${'x'.repeat(200)}`, 'label');
    } catch (caught) {
      textError = caught;
    }
    const textMessage = (textError as Error).message;
    expect(textMessage).toContain('label');
    expect(textMessage).not.toContain('\n');
    expect(textMessage.length).toBeLessThan(120);

    // الاسم الافتراضي "amount" عند غياب الوسم
    expect(() => assertMoneyMinor(1.25)).toThrow(/money-invalid:amount:1\.25/);
    // وسم غير نصي يسقط إلى الافتراضي بلا رمي
    expect(() =>
      assertMoneyMinor(1.5, undefined as unknown as string)
    ).toThrow(/money-invalid:amount:/);
  });

  it('لا يغيّر سلوك الدوال المصدَّرة القائمة', () => {
    expect(parseAmount('12.5', 'USD')).toBe(1250);
    expect(parseAmount('١٢', 'SYP')).toBe(12);
    expect(parseAmount('abc', 'USD')).toBe(0);
    // الكاشف لا يرمي بل يقيّد عند السقف — سلوكه القديم كما هو
    expect(parseAmount('1e16', 'USD')).toBe(MAX_AMOUNT_MINOR);
    expect(numberToMinor(12.34, 'TRY')).toBe(1234);
  });
});

/* ==================================================================== */
/* ٣) ترويسة .mfz: سقف الدورات ومنع النزول من v2 إلى v1                */
/* ==================================================================== */

describe('٣) ثوابت وحارس الدورات', () => {
  it('MAX_KDF_ITERATIONS صريح، وMFZ_MAX_ROUNDS اسم قديم لنفس السقف', () => {
    expect(MAX_KDF_ITERATIONS).toBe(1_000_000);
    expect(MFZ_MAX_ROUNDS).toBe(MAX_KDF_ITERATIONS);
    expect(MFZ_V2_INVALID).toBe('mfz-v2-invalid');
    expect(MFZ_FORMAT_VERSION).toBe(2);
  });

  it('يرفض أي دورات خارج [1, MAX_KDF_ITERATIONS] بنوع خاطئ، ولا يقيّد', () => {
    for (const bad of [0, -1, 1_000_001, 2_000_000, 1.5, -0.5, '12000', null, true, [], {}]) {
      expect(parseMfzHeader(headerText({ rounds: bad }))).toBeNull();
      expect(isMfzText(headerText({ rounds: bad }))).toBe(false);
    }
    // الحقل الغائب تماماً ⇒ لا دورات معروفة ⇒ ملف تالف
    expect(parseMfzHeader(headerText({}))).toBeNull();
  });

  it('يقبل 1 و12000 و150000 و1_000_000 (v1 عبر rounds)', () => {
    for (const good of [1, 12_000, 150_000, 1_000_000]) {
      const header = parseMfzHeader(headerText({ rounds: good }));
      expect(header).not.toBeNull();
      expect(header?.formatVersion).toBe(1);
      expect(header?.rounds).toBe(good);
      expect(header?.kdfIterations).toBe(good);
    }
  });

  it('v2: kdfIterations إلزامي ويقبل القيم نفسها داخل المدى', () => {
    for (const good of [1, 12_000, 150_000, 1_000_000]) {
      const header = parseMfzHeader(
        headerText({ formatVersion: 2, rounds: good, kdfIterations: good })
      );
      expect(header?.formatVersion).toBe(2);
      expect(header?.kdfIterations).toBe(good);
    }
    for (const bad of [0, -1, 1_000_001, 2_000_000, 1.5, '150000']) {
      expect(
        parseMfzHeader(headerText({ formatVersion: 2, rounds: 150_000, kdfIterations: bad }))
      ).toBeNull();
    }
  });
});

describe('٣ب) v2 لا ينزل صامتاً إلى v1', () => {
  it('ترويسة v2 بلا kdfIterations تُرفض بـ mfz-v2-invalid ولا تُفكّ', async () => {
    const real = await encryptBackupToMfz(DB_JSON, '4831', META, new Date(), {
      iterations: TEST_MFZ_ROUNDS,
    });
    // الشاهد: الملف الأصلي سليم ويُفكّ
    expect((await decryptBackupFromMfz(real, '4831')).dbJson).toBe(DB_JSON);

    // نسخة "مُنزَّلة": حُذف حقل v2 وأُبقيت الدورات في rounds فقط. القارئ القديم
    // (الذي يعتبر v2 مجرد v1) كان سيفكّها بنجاح — هذا ما نمنعه الآن.
    const downgraded = JSON.parse(real) as Record<string, unknown>;
    expect(downgraded.formatVersion).toBe(2);
    delete downgraded.kdfIterations;
    const text = JSON.stringify(downgraded);

    expect(parseMfzHeader(text)).toBeNull();
    expect(isMfzText(text)).toBe(false);
    await expect(decryptBackupFromMfz(text, '4831')).rejects.toThrow('mfz-v2-invalid');
    // ونفس الخطأ يبقى مطابقاً لـmfz-corrupt (توافق رسائل قديمة)
    await expect(decryptBackupFromMfz(text, '4831')).rejects.toThrow('mfz-corrupt');
  });

  it('v2 بتعارض rounds وkdfIterations أو بنوع عبارة مجهول ⇒ mfz-v2-invalid', async () => {
    const mismatch = headerText({ formatVersion: 2, rounds: 12_000, kdfIterations: 150_000 });
    expect(parseMfzHeader(mismatch)).toBeNull();
    await expect(decryptBackupFromMfz(mismatch, '4831')).rejects.toThrow('mfz-v2-invalid');

    const badKind = headerText({
      formatVersion: 2,
      rounds: 150_000,
      kdfIterations: 150_000,
      passphraseKind: 'plain',
    });
    expect(parseMfzHeader(badKind)).toBeNull();
    await expect(decryptBackupFromMfz(badKind, '4831')).rejects.toThrow('mfz-v2-invalid');
  });

  it('MfzFormatError: رمز آلي ورسالة تحمل mfz-corrupt + mfz-v2-invalid', async () => {
    const text = headerText({ formatVersion: 2, rounds: 12_000 });
    let error: unknown;
    try {
      await decryptBackupFromMfz(text, '4831');
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(MfzFormatError);
    const formatError = error as MfzFormatError;
    expect(formatError.code).toBe(MFZ_V2_INVALID);
    expect(formatError.name).toBe('MfzFormatError');
    expect(formatError.message).toContain('mfz-corrupt');
    expect(formatError.message).toContain('mfz-v2-invalid');
    expect(formatError.message).toContain('missing-kdf-iterations');
  });

  it('نسخة صيغة أحدث من المدعومة لا تُخمَّن ولا تُقرأ كـv1', async () => {
    const future = headerText({
      formatVersion: 3,
      rounds: 150_000,
      kdfIterations: 150_000,
    });
    expect(parseMfzHeader(future)).toBeNull();
    await expect(decryptBackupFromMfz(future, '4831')).rejects.toThrow('mfz-corrupt');
    await expect(decryptBackupFromMfz(future, '4831')).rejects.not.toThrow(/mfz-v2-invalid/);
  });

  it('ترويسة v2 تالفة (ملح/IV/MAC/بيانات) ⇒ mfz-v2-invalid', async () => {
    const v2 = { formatVersion: 2, rounds: 150_000, kdfIterations: 150_000 };
    for (const patch of [
      { ...v2, salt: 'ab' },
      { ...v2, iv: 'zz' },
      { ...v2, mac: 'cd' },
      { ...v2, data: '' },
      { ...v2, data: 'zz' },
      { ...v2, data: 'abc' },
    ]) {
      const text = headerText(patch);
      expect(parseMfzHeader(text)).toBeNull();
      await expect(decryptBackupFromMfz(text, '4831')).rejects.toThrow('mfz-v2-invalid');
    }
  });
});

/* ==================================================================== */
/* ٤) HMAC قبل AES، والدورة الكاملة تعمل                               */
/* ==================================================================== */

describe('٤) ترتيب فكّ .mfz: التوقيع أولاً', () => {
  it('توقيع فاسد ⇒ mfz-wrong-pin وكائن AES لا يُنشأ إطلاقاً', async () => {
    const mfz = await encryptBackupToMfz(DB_JSON, '4831', META, new Date(), {
      iterations: TEST_MFZ_ROUNDS,
    });
    const obj = JSON.parse(mfz) as { mac: string };
    const tampered = JSON.stringify({
      ...(JSON.parse(mfz) as Record<string, unknown>),
      mac: flipHex(obj.mac),
    });

    const counter = installCtrCounter();
    try {
      await expect(decryptBackupFromMfz(tampered, '4831')).rejects.toThrow('mfz-wrong-pin');
      // صفر: مسار فكّ AES لم يُدخل أصلاً عند توقيع فاسد
      expect(counter.calls()).toBe(0);
      // والشاهد: بالرمز الصحيح يُنشأ كائن AES مرة واحدة — العدّاد يرى المسار
      expect((await decryptBackupFromMfz(mfz, '4831')).dbJson).toBe(DB_JSON);
      expect(counter.calls()).toBe(1);
    } finally {
      counter.restore();
    }
  });

  it('كلمة مرور خاطئة على ملف v2 سليم ⇒ mfz-wrong-pin (لا mfz-v2-invalid)', async () => {
    const mfz = await encryptBackupToMfz(DB_JSON, '4831', META, new Date(), {
      iterations: TEST_MFZ_ROUNDS,
    });
    await expect(decryptBackupFromMfz(mfz, '1111')).rejects.toThrow('mfz-wrong-pin');
    await expect(decryptBackupFromMfz(mfz, '')).rejects.toThrow('mfz-wrong-pin');
  });

  it('رحلة كاملة v2: تشفير ⇒ فك يعيد نفس النص، وترويسة كاملة', async () => {
    const mfz = await encryptBackupToMfz(DB_JSON, '4831', META, new Date(), {
      iterations: TEST_MFZ_ROUNDS,
    });
    const header = parseMfzHeader(mfz);
    expect(header?.format).toBe('mfz1');
    expect(header?.version).toBe(1);
    expect(header?.formatVersion).toBe(2);
    expect(header?.kdfIterations).toBe(TEST_MFZ_ROUNDS);
    expect(header?.rounds).toBe(TEST_MFZ_ROUNDS);
    expect(header?.passphraseKind).toBe('app-pin');
    expect(isMfzText(mfz)).toBe(true);

    const back = await decryptBackupFromMfz(mfz, '4831');
    expect(back.dbJson).toBe(DB_JSON);
    expect(back.header.profileId).toBe('p-1');
    expect(JSON.parse(back.dbJson).note).toContain('💰');
  });

  it('ملف v1 قديم (بلا formatVersion) يبقى يُفكّ كما هو', async () => {
    const legacy = await buildLegacyV1Mfz(DB_JSON, '4831', TEST_MFZ_ROUNDS);
    const header = parseMfzHeader(legacy);
    expect(header?.formatVersion).toBe(1);
    expect(header?.kdfIterations).toBe(TEST_MFZ_ROUNDS);
    expect(header?.rounds).toBe(TEST_MFZ_ROUNDS);
    expect(header?.passphraseKind).toBeUndefined();
    expect((await decryptBackupFromMfz(legacy, '4831')).dbJson).toBe(DB_JSON);
    await expect(decryptBackupFromMfz(legacy, '1111')).rejects.toThrow('mfz-wrong-pin');
  });

  it('المشفّر يرفض دورات غير صالحة ويرفض العبارة الضعيفة', async () => {
    for (const bad of [0, -1, MAX_KDF_ITERATIONS + 1, 1.5]) {
      await expect(
        encryptBackupToMfz(DB_JSON, '4831', META, new Date(), { iterations: bad })
      ).rejects.toThrow('mfz-bad-iterations');
    }
    await expect(
      encryptBackupToMfz(DB_JSON, 'abc1', META, new Date(), { iterations: TEST_MFZ_ROUNDS })
    ).rejects.toThrow('mfz-weak-passphrase');
  });
});
