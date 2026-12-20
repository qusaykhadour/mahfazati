import { pbkdf2Sync } from 'node:crypto';
/**
 * اختبارات WS-A — مغلّف مفاتيح SQLite بعاملين + آلة حالة الترقية S0..S3
 *
 * يغطي صراحةً:
 *  ١) تكافؤ `Pbkdf2Engine` مع `pbkdf2Reference` بايت-ببايت + onProgress/التنازل.
 *  ٢) قياس زمني فعلي (يُطبع في console.log) لاختيار الدورات الافتراضية.
 *  ٣) تطبيع الأرقام العربية-الهندية/الفارسية + NFC + رفض PIN < 6 جديداً
 *     + قبول القديم 4 أرقام مع دعوة ترقية.
 *  ٤) ذهاب-إياب التغليف: DBK حرفياً + فساد HMAC/AAD ⇒ رفض.
 *  ٥) آلة الحالة: قفل النسخ الاحتياطي، التعافي الذاتي، حقن الأعطال.
 *  ٦) تغيير/إزالة PIN.
 *  ٧) isolation بين المساحات.
 *  ٨) درزات keySource/unlockController + هجرة 0041.
 */

import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';

import { __resetFlagsForTests, __setFlagsForTests, flags } from '../../core/flags';
import {
  ENVELOPE_KDF_ROUNDS_DEFAULT,
  __resetPbkdf2EngineForTests,
  getPbkdf2Engine,
  pbkdf2ReferenceEngine,
  setPbkdf2EngineForTests,
} from '../../core/seams/pbkdf2Engine';
import {
  hmacSha256Reference,
  pbkdf2Reference,
} from '../../core/crypto-reference/pbkdf2';
import { sha256Reference } from '../../core/crypto-reference/sha256';
import {
  __resetAtomicSnapshotWriterForTests,
  setAtomicSnapshotWriterForTests,
} from '../../core/seams/atomicSnapshotWriter';
import { __resetKeySourceForTests, getKeySource } from '../../core/seams/keySource';
import {
  __resetUnlockControllerForTests,
  getUnlockController,
} from '../../core/seams/unlockController';
import { __resetForTests as __resetEpochForTests, bump as bumpEpoch, current as currentEpoch } from '../../core/epoch';
import {
  SPACE_KEY_ID_DEFAULT,
  loadSpaceCryptoKeys,
  spaceCryptoKeyNames,
} from '../../db/sqlite-crypto';
import { migration_0041_key_envelope } from '../../db/migrations/0041_key_envelope';
import { MigrationContext, AtomicSnapshotWriter } from '../../core/contracts';
import {
  __setPinKdfRoundsForTests,
  setPin,
} from '../../lib/pin-crypto';
import {
  NEW_PIN_MIN_LENGTH,
  isDigitsOnly,
  isLegacyShortPin,
  normalizeDigits,
  normalizePin,
  shouldOfferPinUpgrade,
  validateNewPin,
} from '../../security/pin/normalizePin';
import {
  EnvelopeError,
  cacheUnlockedKeys,
  clearUnlockedKeyCache,
  deriveEnvelopeKeyMaterial,
  getCachedUnlockedKeys,
  hkdfSha256,
  openCanary,
  openEnvelopeKeys,
  sealCanary,
  sealSpaceKeys,
  timingSafeEqualHex,
} from '../../security/envelope/keyEnvelope';
import {
  EnvelopeStateRow,
  changePinMigration,
  commitMigration,
  createMemoryEnvelopeStateStore,
  createSqliteEnvelopeStateStore,
  markPinUpgradeOffered,
  removePinMigration,
  rollbackToLegacy,
  selfHealOnBoot,
  stageMigration,
  unlockEnvelopeSession,
  verifyMigration,
} from '../../security/migration/envelopeMigration';

/* ==================== أدوات ==================== */

const secureStoreMock = SecureStore as unknown as { __reset: () => void };

function randomHex(bytes: number): string {
  const out = new Uint8Array(bytes);
  for (let i = 0; i < bytes; i++) out[i] = Math.floor(Math.random() * 256);
  let s = '';
  for (const b of out) s += b.toString(16).padStart(2, '0');
  return s;
}

/** hex ⇒ بايتات — الأوراكل المرجعي يستقبل النص كـ UTF-8 فيجب تمرير البايتات */
function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

async function seedLegacyKeys(
  spaceId: string,
  encHex: string,
  macHex: string,
  keyId: string = SPACE_KEY_ID_DEFAULT
): Promise<void> {
  const names = spaceCryptoKeyNames(spaceId);
  await SecureStore.setItemAsync(names.enc, encHex);
  await SecureStore.setItemAsync(names.mac, macHex);
  await SecureStore.setItemAsync(names.keyId, keyId);
}

async function legacyKeysExist(spaceId: string): Promise<boolean> {
  const names = spaceCryptoKeyNames(spaceId);
  const enc = await SecureStore.getItemAsync(names.enc);
  const mac = await SecureStore.getItemAsync(names.mac);
  return enc !== null && mac !== null;
}

function fakeWriter(backupOk: boolean): AtomicSnapshotWriter {
  return {
    async createVerifiedSnapshot() {
      return {
        ok: backupOk,
        spaceId: '',
        reason: 'test' as const,
        createdAt: Date.now() as never,
        sizeBytes: 0,
      };
    },
    async hasVerifiedBackupForAllSpaces() {
      return backupOk;
    },
  };
}

/** دورات صغيرة لكل اختبارات المغلّف (القياس الفعلي في مجموعة القياس فقط) */
const TEST_ROUNDS = 8;

beforeEach(() => {
  __resetFlagsForTests();
  __resetPbkdf2EngineForTests();
  __resetKeySourceForTests();
  __resetUnlockControllerForTests();
  __resetAtomicSnapshotWriterForTests();
  __resetEpochForTests();
  __setPinKdfRoundsForTests(4);
  clearUnlockedKeyCache();
  secureStoreMock.__reset();
});

/* ==================== ١) محرك PBKDF2 ==================== */

describe('Pbkdf2Engine — تكافؤ بايت-ببايت مع الأوراكل المرجعي', () => {
  test('يتطابق مع pbkdf2Reference عند دورات 1/2/10/64 وdkLen 32/48/80', async () => {
    const engine = getPbkdf2Engine();
    const passwords = [randomHex(32), randomHex(16), '00'.repeat(32)];
    const salts = [randomHex(16), randomHex(32), 'ab'.repeat(8)];
    for (const rounds of [1, 2, 10, 64]) {
      for (const dkLen of [32, 48, 80]) {
        const pw = passwords[rounds % passwords.length];
        const salt = salts[dkLen % salts.length];
        const fast = await engine(pw, salt, rounds, dkLen);
        const oracle = await pbkdf2Reference(hexToBytes(pw), hexToBytes(salt), rounds, dkLen);
        expect(fast).toBe(oracle);
        expect(fast).toMatch(/^[0-9a-f]+$/);
        expect(fast.length).toBe(dkLen * 2);
      }
    }
  });

  test('مفاتيح HMAC أطول من 64 بايت تُجزَّأ SHA-256 (RFC 2104) كما في الأوراكل', async () => {
    const engine = getPbkdf2Engine();
    const longPassword = randomHex(160); // 80 بايت ⇒ يجب التجزئة SHA-256
    const salt = randomHex(16);
    expect(await engine(longPassword, salt, 3, 32)).toBe(
      await pbkdf2Reference(hexToBytes(longPassword), hexToBytes(salt), 3, 32)
    );
    const salt2 = randomHex(32);
    expect(await engine(longPassword, salt2, 1, 32)).toBe(
      await pbkdf2Reference(hexToBytes(longPassword), hexToBytes(salt2), 1, 32)
    );
  });

  test('دورة واحدة = HMAC(pw, salt||be32(1)) مطابق لأوراكل HMAC المرجعي', async () => {
    const pwHex = randomHex(32);
    const saltHex = randomHex(16);
    const out = await getPbkdf2Engine()(pwHex, saltHex, 1, 32);
    // الأوراكل المرجعي: U_1 = HMAC(P, salt || INT_32_BE(1))
    const saltBytes = new Uint8Array(saltHex.length / 2);
    for (let i = 0; i < saltBytes.length; i++) saltBytes[i] = parseInt(saltHex.substr(i * 2, 2), 16);
    const msg = new Uint8Array(saltBytes.length + 4);
    msg.set(saltBytes);
    msg[msg.length - 4] = 0;
    msg[msg.length - 3] = 0;
    msg[msg.length - 2] = 0;
    msg[msg.length - 1] = 1;
    const pwBytes = new Uint8Array(pwHex.length / 2);
    for (let i = 0; i < pwBytes.length; i++) pwBytes[i] = parseInt(pwHex.substr(i * 2, 2), 16);
    expect(out).toBe(await hmacSha256Reference(pwBytes, msg));
    //Sha256 الفراغ ثابت معروف (FIPS 180-4) — يثبت أن الأوراكل نفسه سليم
    expect(await sha256Reference('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    );
  });

  test('يرفض دورات < 1 وdkLen < 1 وhex غير صالح', async () => {
    const engine = getPbkdf2Engine();
    await expect(engine(randomHex(32), randomHex(16), 0, 32)).rejects.toThrow();
    await expect(engine(randomHex(32), randomHex(16), 5, 0)).rejects.toThrow();
    await expect(engine('zz', randomHex(16), 5, 32)).rejects.toThrow();
  });

  test('onProgress يصعد monotonically من 0 إلى 1 والتنازل حدث فعلياً', async () => {
    const fractions: number[] = [];
    // 4000 دورة مع yieldInterval الافتراضي 2000 ⇒ تقريران: 0.5 و1
    await getPbkdf2Engine()(randomHex(32), randomHex(16), 4000, 32, {
      onProgress: (f) => fractions.push(f),
    });
    expect(fractions.length).toBeGreaterThanOrEqual(2);
    for (const f of fractions) {
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(1);
    }
    for (let i = 1; i < fractions.length; i++) {
      expect(fractions[i]).toBeGreaterThanOrEqual(fractions[i - 1]);
    }
    expect(fractions[fractions.length - 1]).toBe(1);
    // القيمة الوسطى 0.5 لا تُرسل إلا بعد await على macrotask ⇒ إثبات التنازل
    expect(fractions).toContain(0.5);
  });

  test('yieldInterval مخصص يحترم (100 دورة/تنازل)', async () => {
    const fractions: number[] = [];
    await getPbkdf2Engine()(randomHex(32), randomHex(16), 250, 32, {
      onProgress: (f) => fractions.push(f),
      yieldInterval: 100,
    });
    expect(fractions.length).toBeGreaterThanOrEqual(2);
    expect(fractions[fractions.length - 1]).toBe(1);
  });

  test('المحرك المرجعي البديل (pbkdf2ReferenceEngine) يعمل عبر الدرز', async () => {
    setPbkdf2EngineForTests(pbkdf2ReferenceEngine);
    expect(getPbkdf2Engine()).toBe(pbkdf2ReferenceEngine);
    const out = await getPbkdf2Engine()(randomHex(32), randomHex(16), 2, 32);
    expect(out).toMatch(/^[0-9a-f]{64}$/);
    __resetPbkdf2EngineForTests();
  });
});

describe('Pbkdf2Engine — قياس زمني فعلي (يُطبع لأغراض التقرير)', () => {
  test('زمن الاشتقاق عند rounds = 1k/10k/60k/100k', async () => {
    const engine = getPbkdf2Engine();
    const pw = randomHex(32);
    const salt = randomHex(16);
    const results: Array<[number, number]> = [];
    for (const rounds of [1_000, 10_000, 30_000, 60_000, 100_000]) {
      const cpuStart = process.cpuUsage();
      const start = performance.now();
      await engine(pw, salt, rounds, 32);
      const elapsed = performance.now() - start;
      const cpu = process.cpuUsage(cpuStart);
      const cpuElapsed = (cpu.user + cpu.system) / 1000;
      results.push([rounds, cpuElapsed]);
      console.log(
        `[ws-a-bench] pbkdf2Standard rounds=${rounds} => wall ${elapsed.toFixed(1)}ms, ` +
          `cpu ${cpuElapsed.toFixed(1)}ms (${((cpuElapsed / rounds) * 1000).toFixed(2)}µs/round)`
      );
    }
    // سقف غير مشدّد (يحمي من انحراف بطيء فقط) — الأرقام الحقيقية أعلاه هي المرجع.
    // v3.9.1: رُفع سقف 100k من 5000ms إلى 8000ms لأن القياس داخل **الحزمة الكاملة**
    // (مجرّبات متوازية على جهاز واحد) تجاوز 5400ms مرة واحدة ثم عاد 4700ms معزولاً.
    // v3.9.2: داخل الحزمة الكاملة (8 عمّال على 4 أنوية) بلغ الزمن الجداري لـ30k
    // 1531.7ms ثم 1937.8ms، بينما أعطى الاختبار المعزول 263.3ms. لذلك تُفرض السقوف
    // على زمن CPU لعملية العامل (user+system) لا على الزمن الجداري المتأثر بالجدولة؛
    // الزمن الجداري يبقى مطبوعاً للمرجعية، وعدد الدورات الافتراضي لم يتغيّر.
    // هذا سقف أداء للجهاز لا ضمانة أمنية: عدد الدورات نفسه (30k افتراضياً) لم يتغيّر.
    const byRounds = new Map(results);
    expect((byRounds.get(30_000) ?? Infinity)).toBeLessThan(5000);
    expect((byRounds.get(60_000) ?? Infinity)).toBeLessThan(3000);
    expect((byRounds.get(100_000) ?? Infinity)).toBeLessThan(8000);
    // الافتراضي المختار من القياسات المتكررة: 30k ⇒ < 600ms بثبات
    expect(ENVELOPE_KDF_ROUNDS_DEFAULT).toBe(30_000);
  }, 30_000);
});

/* ==================== ٢) تطبيع الأرقام ==================== */

describe('normalizePin — دوال نقية', () => {
  test('أرقام عربية-هندية U+0660..U+0669 ⇒ ASCII', () => {
    expect(normalizeDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
    expect(normalizePin('١٢٣٤٥٦')).toBe('123456');
  });

  test('أرقام فارسية U+06F0..U+06F9 ⇒ ASCII', () => {
    expect(normalizeDigits('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789');
    expect(normalizePin('۱۲۳۴۵۶')).toBe('123456');
  });

  test('خلط مكتبات الأرقام واللاتينية', () => {
    expect(normalizePin('١2۳4')).toBe('1234');
  });

  test('تطبيع NFC', () => {
    // e + acute مركّبة ⇒ شكل واحد بعد NFC
    const decomposed = 'e\u0301';
    const composed = '\u00e9';
    expect(normalizePin(decomposed)).toBe(composed);
    expect(normalizePin('12\u066034')).toBe('12034');
  });

  test('المدخلات غير السلاسل ⇒ سلسلة فارغة بلا رمي', () => {
    expect(normalizePin(undefined as unknown as string)).toBe('');
    expect(normalizeDigits('')).toBe('');
  });

  test('validateNewPin: رفض < 6 وأرقام فقط، قبول 6+', () => {
    expect(validateNewPin('12345')).toEqual({ ok: false, reason: 'too-short' });
    expect(validateNewPin('١٢٣٤٥')).toEqual({ ok: false, reason: 'too-short' }); // 5 بعد التطبيع
    expect(validateNewPin('')).toEqual({ ok: false, reason: 'empty' });
    expect(validateNewPin('12a456')).toEqual({ ok: false, reason: 'not-digits' });
    expect(validateNewPin('123456')).toEqual({ ok: true, reason: null });
    expect(validateNewPin('٦٥٤٣٢١')).toEqual({ ok: true, reason: null }); // 6 أرقام عربية
    expect(validateNewPin('1234567890123')).toEqual({ ok: false, reason: 'too-long' });
    expect(NEW_PIN_MIN_LENGTH).toBe(6);
  });

  test('الرمز القديم 4 أرقام مقبول مع دعوة ترقية', () => {
    expect(isLegacyShortPin('1234')).toBe(true);
    expect(isLegacyShortPin('١٢٣٤')).toBe(true);
    expect(isLegacyShortPin('12345')).toBe(true);
    expect(isLegacyShortPin('123456')).toBe(false);
    expect(isLegacyShortPin('1234567')).toBe(false);
    expect(isLegacyShortPin('abcd')).toBe(false);
    expect(shouldOfferPinUpgrade('١٢٣٤')).toBe(true);
    expect(shouldOfferPinUpgrade('123456')).toBe(false);
    expect(isDigitsOnly(normalizePin('۹۸۷۶۵۴'))).toBe(true);
  });
});

/* ==================== ٣) HKDF والتغليف ==================== */

describe('keyEnvelope — HKDF وتغليف/فك ذهاب-إياب', () => {
  const SPACE = 'space-a';
  const PIN = '123456';

  test('hkdfSha256 حتمي وطول صحيح', async () => {
    const ikm = new TextEncoder().encode('ikm-material');
    const salt = new TextEncoder().encode('salt-value');
    const a = await hkdfSha256(ikm, salt, 'info', 64);
    const b = await hkdfSha256(ikm, salt, 'info', 64);
    expect(a.length).toBe(64);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    const c = await hkdfSha256(ikm, salt, 'other-info', 64);
    expect(Buffer.from(a).equals(Buffer.from(c))).toBe(false);
  });

  test('الاشتقاق حتمي ومربوط بالمساحة', async () => {
    const salt = randomHex(16);
    const m1 = await deriveEnvelopeKeyMaterial(SPACE, PIN, salt, TEST_ROUNDS);
    const m2 = await deriveEnvelopeKeyMaterial(SPACE, PIN, salt, TEST_ROUNDS);
    expect(Buffer.from(m1.encKey).equals(Buffer.from(m2.encKey))).toBe(true);
    expect(Buffer.from(m1.macKey).equals(Buffer.from(m2.macKey))).toBe(true);
    const other = await deriveEnvelopeKeyMaterial('space-b', PIN, salt, TEST_ROUNDS);
    expect(Buffer.from(m1.encKey).equals(Buffer.from(other.encKey))).toBe(false);
    expect(m1.encKey.length).toBe(32);
    expect(m1.macKey.length).toBe(32);
  });

  test('رمز بأرقام عربية يُطبَّع ويعطي نفس مادة رمز ASCII', async () => {
    const salt = randomHex(16);
    const ascii = await deriveEnvelopeKeyMaterial(SPACE, '123456', salt, TEST_ROUNDS);
    const arabic = await deriveEnvelopeKeyMaterial(SPACE, '١٢٣٤٥٦', salt, TEST_ROUNDS);
    expect(Buffer.from(ascii.encKey).equals(Buffer.from(arabic.encKey))).toBe(true);
  });

  test('ذهاب-إياب: DBK بعد الفك = بايتات encHex/macHex الأصلية حرفياً', async () => {
    const encHex = randomHex(32);
    const macHex = randomHex(32);
    await seedLegacyKeys(SPACE, encHex, macHex);
    const store = createMemoryEnvelopeStateStore();

    const row = await stageMigration(store, SPACE, PIN, { rounds: TEST_ROUNDS });
    expect(row.state).toBe('S1_STAGED');
    // المفاتيح القديمة سليمة تماماً بعد التجهيز
    expect(await legacyKeysExist(SPACE)).toBe(true);

    const verified = await verifyMigration(store, SPACE, PIN);
    expect(verified.state).toBe('S2_VERIFIED');

    const material = await deriveEnvelopeKeyMaterial(SPACE, PIN, row.saltPin, row.rounds);
    const opened = await openEnvelopeKeys(row.envelope, SPACE, material);
    expect(opened.encHex).toBe(encHex);
    expect(opened.macHex).toBe(macHex);

    // المغلّف يطابق عقد EnvelopeV1
    expect(row.envelope?.v).toBe(1);
    expect(row.envelope?.alg).toBe('AES-256-CTR-HMAC-SHA256');
    expect(row.envelope?.kid).toBe(SPACE_KEY_ID_DEFAULT);
    expect(row.envelope?.purpose).toBe('encrypt');
  });

  test('فساد HMAC (عبث بـ ct أو mac) ⇒ رفض قبل أي فك', async () => {
    const encHex = randomHex(32);
    const macHex = randomHex(32);
    await seedLegacyKeys(SPACE, encHex, macHex);
    const store = createMemoryEnvelopeStateStore();
    const row = await stageMigration(store, SPACE, PIN, { rounds: TEST_ROUNDS });
    const material = await deriveEnvelopeKeyMaterial(SPACE, PIN, row.saltPin, row.rounds);

    const tampered = { ...row.envelope!, ct: flipHex(row.envelope!.ct) };
    await expect(openEnvelopeKeys(tampered, SPACE, material)).rejects.toMatchObject({
      code: 'envelope-mac-failed',
    });
    const tamperedMac = { ...row.envelope!, mac: flipHex(row.envelope!.mac) };
    await expect(openEnvelopeKeys(tamperedMac, SPACE, material)).rejects.toMatchObject({
      code: 'envelope-mac-failed',
    });
  });

  test('AAD خاطئ: spaceId مختلف أو keyId مختلف ⇒ رفض', async () => {
    const encHex = randomHex(32);
    const macHex = randomHex(32);
    await seedLegacyKeys(SPACE, encHex, macHex);
    const store = createMemoryEnvelopeStateStore();
    const row = await stageMigration(store, SPACE, PIN, { rounds: TEST_ROUNDS });

    const materialSelf = await deriveEnvelopeKeyMaterial(SPACE, PIN, row.saltPin, row.rounds);
    const materialOther = await deriveEnvelopeKeyMaterial('space-b', PIN, row.saltPin, row.rounds);

    // فك بمادة مساحة أخرى ⇒ MAC يفشل (KEK مربوط بالمساحة عبر HKDF info)
    await expect(
      openEnvelopeKeys(row.envelope, SPACE, materialOther)
    ).rejects.toMatchObject({ code: 'envelope-mac-failed' });
    // فك باسم مساحة آخر ⇒ AAD مختلف ⇒ MAC يفشل
    await expect(
      openEnvelopeKeys(row.envelope, 'space-b', materialSelf)
    ).rejects.toMatchObject({ code: 'envelope-mac-failed' });
    // kid متوقع مختلف ⇒ رفض صريح aad-mismatch
    await expect(
      openEnvelopeKeys(row.envelope, SPACE, materialSelf, 'other-key-id')
    ).rejects.toMatchObject({ code: 'envelope-aad-mismatch' });
  });

  test('رمز خاطئ ⇒ نفس رفض MAC (بلا تمييز يسرّب معلومة)', async () => {
    await seedLegacyKeys(SPACE, randomHex(32), randomHex(32));
    const store = createMemoryEnvelopeStateStore();
    const row = await stageMigration(store, SPACE, PIN, { rounds: TEST_ROUNDS });
    await expect(verifyMigration(store, SPACE, '654321')).rejects.toBeInstanceOf(EnvelopeError);
    // الحالة لم تتغير
    const after = await store.get(SPACE);
    expect(after?.state).toBe('S1_STAGED');
  });

  test('canary: فك ناجح بالمطابقة، وتالف ⇒ رفض', async () => {
    await seedLegacyKeys(SPACE, randomHex(32), randomHex(32));
    const store = createMemoryEnvelopeStateStore();
    const row = await stageMigration(store, SPACE, PIN, { rounds: TEST_ROUNDS });
    const material = await deriveEnvelopeKeyMaterial(SPACE, PIN, row.saltPin, row.rounds);
    await expect(openCanary(material, SPACE, row.canary)).resolves.toBeUndefined();

    const broken = { ...row.canary!, ct: flipHex(row.canary!.ct) };
    await expect(openCanary(material, SPACE, broken)).rejects.toMatchObject({
      code: 'envelope-canary-failed',
    });
    await expect(openCanary(material, SPACE, null)).rejects.toMatchObject({
      code: 'envelope-canary-failed',
    });
  });

  test('isolation: مساحة A لا تُفك بمفاتيح/مادة مساحة B', async () => {
    const encA = randomHex(32);
    const macA = randomHex(32);
    const encB = randomHex(32);
    const macB = randomHex(32);
    await seedLegacyKeys('space-a', encA, macA);
    await seedLegacyKeys('space-b', encB, macB);
    const store = createMemoryEnvelopeStateStore();
    const rowA = await stageMigration(store, 'space-a', PIN, { rounds: TEST_ROUNDS });
    await stageMigration(store, 'space-b', PIN, { rounds: TEST_ROUNDS });

    const matA = await deriveEnvelopeKeyMaterial('space-a', PIN, rowA.saltPin, rowA.rounds);
    // مادة A لا تفتح مغلّف B، والعكس
    const rowB = await store.get('space-b');
    await expect(
      openEnvelopeKeys(rowB!.envelope, 'space-b', matA)
    ).rejects.toMatchObject({ code: 'envelope-mac-failed' });
    const matB = await deriveEnvelopeKeyMaterial('space-b', PIN, rowB!.saltPin, rowB!.rounds);
    // مادة B لا تفتح مغلّف A (وليس العكس) — KEK مختلف لكل مساحة
    await expect(
      openEnvelopeKeys(rowA.envelope, 'space-a', matB)
    ).rejects.toMatchObject({ code: 'envelope-mac-failed' });
    const openedA = await openEnvelopeKeys(rowA.envelope, 'space-a', matA);
    expect(openedA.encHex).toBe(encA);
    expect(openedA.encHex).not.toBe(encB);
    // كاش الجلسة لا يتسرب بين المساحات
    await unlockEnvelopeSession(store, 'space-a', PIN);
    expect(getCachedUnlockedKeys('space-a')).not.toBeNull();
    expect(getCachedUnlockedKeys('space-b')).toBeNull();
  });

  test('timingSafeEqualHex محلي: يتطابق differs عن المرجعي في السلوك', () => {
    expect(timingSafeEqualHex('abcd', 'abcd')).toBe(true);
    expect(timingSafeEqualHex('abcd', 'abce')).toBe(false);
    expect(timingSafeEqualHex('abcd', 'abc')).toBe(false);
    expect(timingSafeEqualHex('ABCD', 'abcd')).toBe(true);
  });
});

function flipHex(hex: string): string {
  const i = Math.floor(hex.length / 2);
  const flipped = hex[i] === 'a' ? 'b' : 'a';
  return hex.slice(0, i) + flipped + hex.slice(i + 1);
}

/* ==================== ٤) آلة الحالة S0..S3 ==================== */

describe('envelopeMigration — آلة الحالة وقفل النسخ والتعافي الذاتي', () => {
  const SPACE = 'space-a';

  async function stageAndVerify(pin = '123456'): Promise<{
    store: ReturnType<typeof createMemoryEnvelopeStateStore>;
    encHex: string;
    macHex: string;
  }> {
    const encHex = randomHex(32);
    const macHex = randomHex(32);
    await seedLegacyKeys(SPACE, encHex, macHex);
    const store = createMemoryEnvelopeStateStore();
    await stageMigration(store, SPACE, pin, { rounds: TEST_ROUNDS });
    await verifyMigration(store, SPACE, pin);
    return { store, encHex, macHex };
  }

  test('السلسلة الكاملة: S0→S1→S2→S3 مع حذف المفاتيح القديمة فقط في النهاية', async () => {
    setAtomicSnapshotWriterForTests(fakeWriter(true));
    const { store, encHex, macHex } = await stageAndVerify();

    // بعد S1: المفاتيح القديمة باقية (اختبرناهما أعلاه) — بعد S2 ما زالتا
    expect(await legacyKeysExist(SPACE)).toBe(true);

    const committed = await commitMigration(store, SPACE, { activeSpaceIds: [SPACE] });
    expect(committed.state).toBe('S3_COMMITTED');
    // الحذف بعد S2 فقط
    expect(await legacyKeysExist(SPACE)).toBe(false);
    const names = spaceCryptoKeyNames(SPACE);
    expect(await SecureStore.getItemAsync(names.keyId)).toBeNull();
    expect(encHex).toMatch(/^[0-9a-f]{64}$/);
    expect(macHex).toMatch(/^[0-9a-f]{64}$/);
  });

  test('a failed final commit leaves the verified row and original keys intact', async () => {
    setAtomicSnapshotWriterForTests(fakeWriter(true));
    const { store } = await stageAndVerify();
    const put = jest.spyOn(store, 'put').mockRejectedValueOnce(Error('interrupted'));
    await expect(commitMigration(store, SPACE)).rejects.toThrow('interrupted');
    put.mockRestore();
    expect((await store.get(SPACE))?.state).toBe('S2_VERIFIED');
    expect(await legacyKeysExist(SPACE)).toBe(true);
  });

  test('a stale commit readback aborts before any cleanup', async () => {
    setAtomicSnapshotWriterForTests(fakeWriter(true));
    const { store } = await stageAndVerify();
    const before = await store.get(SPACE);
    const get = jest.spyOn(store, 'get').mockResolvedValueOnce(before).mockResolvedValueOnce(before);
    await expect(commitMigration(store, SPACE)).rejects.toMatchObject({ code: 'keys-unavailable' });
    get.mockRestore();
    expect(await legacyKeysExist(SPACE)).toBe(true);
  });

  test('cleanup runs after confirmed S3 and interruption leaves the envelope usable', async () => {
    setAtomicSnapshotWriterForTests(fakeWriter(true));
    const { store } = await stageAndVerify();
    let atDelete: string | undefined;
    const remove = jest.spyOn(SecureStore, 'deleteItemAsync').mockImplementationOnce(async () => {
      atDelete = (await store.get(SPACE))?.state;
      throw Error('busy');
    });
    try {
      expect(await commitMigration(store, SPACE)).toMatchObject({ state: 'S3_COMMITTED', cleanupPending: true });
      expect(atDelete).toBe('S3_COMMITTED');
      expect(await selfHealOnBoot(store, SPACE)).toBe('S3_COMMITTED');
      await expect(unlockEnvelopeSession(store, SPACE, '123456')).resolves.toHaveProperty('keyId');
    } finally { remove.mockRestore(); }
  });

  test('قفل إلزامي: hasVerifiedBackupForAllSpaces=false ⇒ رفض الانتقال إلى S3', async () => {
    setAtomicSnapshotWriterForTests(fakeWriter(false));
    const { store } = await stageAndVerify();
    await expect(
      commitMigration(store, SPACE, { activeSpaceIds: [SPACE] })
    ).rejects.toMatchObject({ code: 'keys-unavailable' });
    // الحالة لم تتدهور والمفاتيح القديمة ما زالت تعمل
    const row = await store.get(SPACE);
    expect(row?.state).toBe('S2_VERIFIED');
    expect(await legacyKeysExist(SPACE)).toBe(true);
  });

  test('commit من S1 مباشرة ⇒ رفض (يجب المرور بـ S2)', async () => {
    setAtomicSnapshotWriterForTests(fakeWriter(true));
    await seedLegacyKeys(SPACE, randomHex(32), randomHex(32));
    const store = createMemoryEnvelopeStateStore();
    await stageMigration(store, SPACE, '123456', { rounds: TEST_ROUNDS });
    await expect(commitMigration(store, SPACE)).rejects.toBeInstanceOf(EnvelopeError);
    expect((await store.get(SPACE))?.state).toBe('S1_STAGED');
  });

  test('فشل كتابة المغلّف ⇒ لا صف ⇒ بقي S0 (لا حالة نصف مكتوبة)', async () => {
    await seedLegacyKeys(SPACE, randomHex(32), randomHex(32));
    const store = createMemoryEnvelopeStateStore();
    const exploding = {
      ...store,
      async put() {
        throw new Error('write-failed');
      },
    };
    await expect(
      stageMigration(exploding, SPACE, '123456', { rounds: TEST_ROUNDS })
    ).rejects.toThrow('write-failed');
    expect(await store.get(SPACE)).toBeNull();
    expect(await legacyKeysExist(SPACE)).toBe(true);
  });

  test('التعافي الذاتي: مغلّف تالف بنيوياً عند boot بحالة S1 ⇒ S0', async () => {
    await seedLegacyKeys(SPACE, randomHex(32), randomHex(32));
    const store = createMemoryEnvelopeStateStore();
    const row = await stageMigration(store, SPACE, '123456', { rounds: TEST_ROUNDS });
    // انقطاع/عبث بين الكتابة والتحقق: ct غير سداسي
    const corrupted: EnvelopeStateRow = {
      ...row,
      envelope: { ...row.envelope!, ct: 'zz-not-hex' as never },
    };
    await store.put(corrupted);
    const healed = await selfHealOnBoot(store, SPACE);
    expect(healed).toBe('S0_LEGACY');
    const after = await store.get(SPACE);
    expect(after?.state).toBe('S0_LEGACY');
    expect(after?.envelope).toBeNull();
    // المفاتيح القديمة لم تُفقد
    expect(await legacyKeysExist(SPACE)).toBe(true);
  });

  test('التعافي الذاتي: التراجع يتطلب وجود المفاتيح القديمة', async () => {
    const { store } = await stageAndVerify();
    const row = (await store.get(SPACE))!;
    await store.put({ ...row, canary: null });
    expect(await selfHealOnBoot(store, SPACE)).toBe('S0_LEGACY');

    // حالة ثانية: S2 سليمة البنية لكن المفاتيح القديمة اختفت (تناقض)
    const { store: store2 } = await stageAndVerify();
    const names = spaceCryptoKeyNames(SPACE);
    await SecureStore.deleteItemAsync(names.enc);
    await SecureStore.deleteItemAsync(names.mac);
    await expect(selfHealOnBoot(store2, SPACE)).rejects.toThrow('legacy-keys-unavailable');
    expect((await store2.get(SPACE))?.state).toBe('S2_VERIFIED');
  });

  test('التعافي الذاتي: S1 سليمة (انقطاع العملية قبل التحقق) ⇒ تبقى S1 قابلة للاستئناف', async () => {
    await seedLegacyKeys(SPACE, randomHex(32), randomHex(32));
    const store = createMemoryEnvelopeStateStore();
    await stageMigration(store, SPACE, '123456', { rounds: TEST_ROUNDS });
    expect(await selfHealOnBoot(store, SPACE)).toBe('S1_STAGED');
    // الاستئناف يعمل بعد الإقلاع
    expect((await verifyMigration(store, SPACE, '123456')).state).toBe('S2_VERIFIED');
  });

  test('rollbackToLegacy يفرغ المغلّف ويمسح كاش الجلسة', async () => {
    const { store } = await stageAndVerify();
    const row = (await store.get(SPACE))!;
    cacheUnlockedKeys(SPACE, { keyId: row.envelope!.kid, enc: new Uint8Array(32), mac: new Uint8Array(32) });
    expect(await rollbackToLegacy(store, row)).toBe('S0_LEGACY');
    expect(getCachedUnlockedKeys(SPACE)).toBeNull();
  });

  test('markPinUpgradeOffered: تسجيل مرة واحدة فقط', async () => {
    const { store } = await stageAndVerify();
    await markPinUpgradeOffered(store, SPACE);
    const row = (await store.get(SPACE))!;
    expect(row.pinUpgradeOffered).toBe(true);
    // بلا رمي عند التكرار
    await markPinUpgradeOffered(store, SPACE);
  });
});

/* ==================== ٥) تغيير/إزالة PIN ==================== */

describe('envelopeMigration — تغيير وإزالة PIN', () => {
  const SPACE = 'space-a';

  test('تغيير PIN: re-wrap ذرّي — نفس بايتات DBK، والرمز القديم يعطل الفتح', async () => {
    const encHex = randomHex(32);
    const macHex = randomHex(32);
    await seedLegacyKeys(SPACE, encHex, macHex);
    const store = createMemoryEnvelopeStateStore();
    await stageMigration(store, SPACE, '123456', { rounds: TEST_ROUNDS });

    const updated = await changePinMigration(store, SPACE, '123456', '654321', {
      rounds: TEST_ROUNDS,
    });
    expect(updated.saltPin).toHaveLength(32);

    // الفك بالرمز الجديد يعطي نفس البايتات الأصلية حرفياً
    const matNew = await deriveEnvelopeKeyMaterial(SPACE, '654321', updated.saltPin, updated.rounds);
    const opened = await openEnvelopeKeys(updated.envelope, SPACE, matNew);
    expect(opened.encHex).toBe(encHex);
    expect(opened.macHex).toBe(macHex);

    // الرمز القديم لم يعد يفتح (MAC يفشل)
    const matOld = await deriveEnvelopeKeyMaterial(SPACE, '123456', updated.saltPin, updated.rounds);
    await expect(
      openEnvelopeKeys(updated.envelope, SPACE, matOld)
    ).rejects.toMatchObject({ code: 'envelope-mac-failed' });
    // الرمز الجديد 6 أرقام ⇒ دعوة الترقية لم تعد لازمة
    expect(updated.pinUpgradeOffered).toBe(true);
  });

  test('تغيير PIN برمز جديد < 6 ⇒ رفض صريح', async () => {
    await seedLegacyKeys(SPACE, randomHex(32), randomHex(32));
    const store = createMemoryEnvelopeStateStore();
    await stageMigration(store, SPACE, '123456', { rounds: TEST_ROUNDS });
    await expect(
      changePinMigration(store, SPACE, '123456', '123', { rounds: TEST_ROUNDS })
    ).rejects.toBeInstanceOf(EnvelopeError);
    // الصف الأصلي سليم
    expect((await store.get(SPACE))?.state).toBe('S1_STAGED');
  });

  test('تغيير PIN برمز خاطئ قديم ⇒ رفض بلا استبدال', async () => {
    await seedLegacyKeys(SPACE, randomHex(32), randomHex(32));
    const store = createMemoryEnvelopeStateStore();
    const before = await stageMigration(store, SPACE, '123456', { rounds: TEST_ROUNDS });
    await expect(
      changePinMigration(store, SPACE, '999999', '654321', { rounds: TEST_ROUNDS })
    ).rejects.toBeInstanceOf(EnvelopeError);
    const after = await store.get(SPACE);
    expect(after?.saltPin).toBe(before.saltPin);
  });

  test('إزالة PIN من S3: رجوع S0 مع إعادة المفاتيح القديمة تعمل', async () => {
    setAtomicSnapshotWriterForTests(fakeWriter(true));
    const encHex = randomHex(32);
    const macHex = randomHex(32);
    await seedLegacyKeys(SPACE, encHex, macHex);
    const store = createMemoryEnvelopeStateStore();
    await stageMigration(store, SPACE, '123456', { rounds: TEST_ROUNDS });
    await verifyMigration(store, SPACE, '123456');
    await commitMigration(store, SPACE);
    expect(await legacyKeysExist(SPACE)).toBe(false);

    const state = await removePinMigration(store, SPACE, '123456');
    expect(state).toBe('S0_LEGACY');
    // المفاتيح القديمة أعيدت بايتاتها الحرفية وتعمل
    const keys = await loadSpaceCryptoKeys(SPACE);
    expect(Buffer.from(keys.enc).toString('hex')).toBe(encHex);
    expect(Buffer.from(keys.mac).toString('hex')).toBe(macHex);
    expect((await store.get(SPACE))?.envelope).toBeNull();
  });

  test('إزالة PIN برمز خاطئ ⇒ رفض والحالة كما هي', async () => {
    await seedLegacyKeys(SPACE, randomHex(32), randomHex(32));
    const store = createMemoryEnvelopeStateStore();
    await stageMigration(store, SPACE, '123456', { rounds: TEST_ROUNDS });
    await expect(removePinMigration(store, SPACE, '000000')).rejects.toBeInstanceOf(EnvelopeError);
    expect((await store.get(SPACE))?.state).toBe('S1_STAGED');
  });
});

/* ==================== ٦) الدرزات ==================== */

describe('keySource — العلم يبدّل المسار', () => {
  const SPACE = 'space-a';

  test('العلم مطفأ (افتراضي): السلوك القديم حرفياً', async () => {
    const encHex = randomHex(32);
    await seedLegacyKeys(SPACE, encHex, randomHex(32));
    const source = getKeySource();
    const material = await source.getActiveKeyMaterial(SPACE);
    expect(Buffer.from(material.enc).toString('hex')).toBe(encHex);
    expect(material.epoch).toBe(0);
    expect(source.getKeyEpoch()).toBe(0);
  });

  test('العلم مفعّل + جلسة مفتوحة: المادة من المغلّف مع إيبوك الجلسة', async () => {
    __setFlagsForTests({ keyEnvelopeV1: true });
    const encHex = randomHex(32);
    const macHex = randomHex(32);
    await seedLegacyKeys(SPACE, encHex, macHex);
    const store = createMemoryEnvelopeStateStore();
    await stageMigration(store, SPACE, '123456', { rounds: TEST_ROUNDS });
    await unlockEnvelopeSession(store, SPACE, '123456');

    bumpEpoch('test');
    const source = getKeySource();
    const material = await source.getActiveKeyMaterial(SPACE);
    expect(Buffer.from(material.enc).toString('hex')).toBe(encHex);
    expect(Buffer.from(material.mac).toString('hex')).toBe(macHex);
    expect(material.epoch).toBe(currentEpoch());
    expect(source.getKeyEpoch()).toBe(currentEpoch());
  });

  test('العلم مفعّل بلا جلسة: سقوط آمن إلى المسار القديم', async () => {
    __setFlagsForTests({ keyEnvelopeV1: true });
    const encHex = randomHex(32);
    await seedLegacyKeys(SPACE, encHex, randomHex(32));
    const material = await getKeySource().getActiveKeyMaterial(SPACE);
    expect(Buffer.from(material.enc).toString('hex')).toBe(encHex);
    expect(flags.keyEnvelopeV1).toBe(true);
  });
});

describe('unlockController — تطبيع PIN قبل verifyPin', () => {
  // Retain the real work factor when legacy records are upgraded inside Jest.
  beforeEach(() => {
    setPbkdf2EngineForTests(async (password, salt, rounds, size) =>
      pbkdf2Sync(Buffer.from(password, 'hex'), Buffer.from(salt, 'hex'), rounds, size, 'sha256').toString('hex')
    );
  });
  afterEach(() => __resetPbkdf2EngineForTests());

  test('رمز ASCII وقبوله، ثم الأرقام العربية والفارسية لنفس الرمز', async () => {
    await setPin('123456');
    const unlock = getUnlockController();
    expect(await unlock('123456')).toEqual({ ok: true, epoch: 0 });
    expect(await unlock('١٢٣٤٥٦')).toEqual({ ok: true, epoch: 0 });
    expect(await unlock('۱۲۳۴۵۶')).toEqual({ ok: true, epoch: 0 });
    expect(await unlock('000000')).toEqual({ ok: false, reason: 'wrong-pin' });
  });

  test('الرمز القديم 4 أرقام يبقى عاملاً (بلا تمييز)', async () => {
    await setPin('1234');
    const unlock = getUnlockController();
    expect(await unlock('1234')).toEqual({ ok: true, epoch: 0 });
    expect(await unlock('١٢٣٤')).toEqual({ ok: true, epoch: 0 });
  });

  test('درز محقون يتقدم على المنطق الافتراضي', async () => {
    const { setUnlockControllerForTests } = await import('../../core/seams/unlockController');
    setUnlockControllerForTests(async () => ({ ok: false, reason: 'cancelled' }));
    expect(await getUnlockController()('anything')).toEqual({
      ok: false,
      reason: 'cancelled',
    });
  });
});

/* ==================== ٧) هجرة 0041 ==================== */

describe('migration_0041_key_envelope', () => {
  test('up ينشئ جدول key_envelope_state بقيود الحالات، وdown يحذفه', async () => {
    const executed: string[] = [];
    const handle = {
      async execAsync(sql: string) {
        executed.push(sql);
      },
      async runAsync() {
        return { lastInsertRowId: 0, changes: 0 };
      },
      async getAllAsync() {
        return [];
      },
      async getFirstAsync() {
        return null;
      },
    };
    const ctx = { db: handle } as unknown as MigrationContext;
    await migration_0041_key_envelope.up(ctx);
    expect(executed.join('\n')).toContain('CREATE TABLE IF NOT EXISTS key_envelope_state');
    expect(executed.join('\n')).toContain("'S0_LEGACY', 'S1_STAGED', 'S2_VERIFIED', 'S3_COMMITTED'");
    expect(migration_0041_key_envelope.runOrder).toBe(41);
    await migration_0041_key_envelope.down!(ctx);
    expect(executed.join('\n')).toContain('DROP TABLE IF EXISTS key_envelope_state;');
  });

  test('مخزن SQLite: ذهاب-إياب للصفوف عبر createSqliteEnvelopeStateStore', async () => {
    // مقبض صغير في الذاكرة يدعم لهجة استعلامات المخزن فقط
    const rows = new Map<string, Record<string, unknown>>();
    const handle = {
      async execAsync() {},
      async runAsync(sql: string, params?: Array<string | number | null>) {
        if (sql.startsWith('INSERT OR REPLACE')) {
          const values = params as unknown as string[];
          rows.set(values[0], {
            space_id: values[0],
            state: values[1],
            env_json: values[2],
            canary_json: values[3],
            salt_pin: values[4],
            rounds: values[5],
            pin_upgrade_offered: values[6],
            updated_at_ms: values[7],
          });
        } else if (sql.startsWith('DELETE')) {
          rows.delete(params![0] as string);
        }
        return { lastInsertRowId: 0, changes: 1 };
      },
      async getAllAsync(sql: string) {
        expect(sql).toContain('FROM key_envelope_state');
        return Array.from(rows.values());
      },
      async getFirstAsync(sql: string, params?: Array<string | number | null>) {
        expect(sql).toContain('WHERE space_id = ?');
        return rows.get(params![0] as string) ?? null;
      },
    };
    const store = createSqliteEnvelopeStateStore(handle as never);
    const row: EnvelopeStateRow = {
      spaceId: 'space-x',
      state: 'S1_STAGED',
      envelope: {
        v: 1,
        alg: 'AES-256-CTR-HMAC-SHA256',
        kid: 'space-key-v1',
        iv: randomHex(16) as never,
        ct: randomHex(32) as never,
        mac: randomHex(32) as never,
        createdAt: 123 as never,
        purpose: 'encrypt',
      },
      canary: { iv: randomHex(16), ct: randomHex(32), mac: randomHex(32) },
      saltPin: randomHex(16),
      rounds: 8,
      pinUpgradeOffered: false,
      updatedAtMs: 456,
    };
    await store.put(row);
    const back = await store.get('space-x');
    expect(back?.state).toBe('S1_STAGED');
    expect(back?.envelope?.kid).toBe('space-key-v1');
    expect(back?.saltPin).toBe(row.saltPin);
    expect((await store.list()).length).toBe(1);
    const { recoverPinRotation } = await import('../../security/migration/envelopeMigration');
    const candidate = { ...row, saltPin: randomHex(16) };
    const rotation = { phase: 'S2_VERIFIED' as const, from: randomHex(16), to: randomHex(16), candidate };
    await store.put({ ...row, rotation });
    const reopened = createSqliteEnvelopeStateStore(handle as never);
    expect((await reopened.get(row.spaceId))?.rotation).toEqual(rotation);
    await recoverPinRotation(reopened, async () => rotation.to);
    expect(await reopened.get(row.spaceId)).toEqual(candidate);
    await store.delete('space-x');
    expect(await store.get('space-x')).toBeNull();
  });
});
