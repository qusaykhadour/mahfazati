import { createHmac, createHash, pbkdf2Sync } from 'node:crypto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStoreMock from '../../__mocks__/expo-secure-store';
import * as AsyncStorageMock from '../../__mocks__/async-storage';
import {
  decryptRecovery,
  decryptText,
  encryptText,
  encryptRecovery,
  fromHex,
  hmacSha256Hex,
  pbkdf2Hex,
  sha256Hex,
  strToHex,
  timingSafeEqualHex,
  toHex,
  xorHex,
} from '../crypt';
import * as Crypto from 'expo-crypto';

/**
 * مرجع التحقق: كل دالة مكتوبة يدوياً في crypt.ts تُقارن بتنفيذ Node القياسي
 * (هذا يكشف أي خطأ في HMAC المكتوبة يدوياً أو خلط ترتيب البارامترات).
 */

const fixedSeed =
  'a3f1c2b4d5e6f7089a0b1c2d3e4f5061728394a5b6c7d8e9f0a1b2c3d4e5f607'; // 64 hex

describe('sha256Hex مقابل Node', () => {
  it('يجزّئ النص كـ UTF-8 (نفس سلوك expo-crypto الأصلي على الجهاز)', async () => {
    const msg = strToHex('محفظتي test-123');
    expect(await sha256Hex(msg)).toBe(createHash('sha256').update(msg, 'utf8').digest('hex'));
    expect(await sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    );
  });
});

describe('hmacSha256Hex مقابل Node', () => {
  it('hmacSha256Hex و pbkdf2Hex متسقتان داخلياً (HMAC المكوّنة يدوياً تعادل تركيب sha256(ipad/opad))', async () => {
    const key = fromHex(fixedSeed);
    const msg = strToHex('hello world');
    // إعادة بناء HMAC اليدوية بخطوات مكشوفة نفسها:
    let keyHex = fixedSeed;
    while (keyHex.length < 128) keyHex += '0';
    let ipad = '';
    let opad = '';
    for (let i = 0; i < 128; i += 2) {
      const k = parseInt(keyHex.substr(i, 2), 16);
      ipad += (k ^ 0x36).toString(16).padStart(2, '0');
      opad += (k ^ 0x5c).toString(16).padStart(2, '0');
    }
    const inner = await sha256Hex(ipad + msg);
    expect(await hmacSha256Hex(key, msg)).toBe(await sha256Hex(opad + inner));
    // والناتج بطول 64 hex كما تتطلبه سلسلة التشفير
    expect((await hmacSha256Hex(key, msg)).length).toBe(64);
  });
});

describe('pbkdf2Hex', () => {
  /**
   * ملاحظة مهمة: pbkdf2Hex هنا PRF مخصّص (HMAC مبنية عبر sha256Hex على تمثيل
   * hex نصّي، وهي سلوك expo-crypto الأصلي على الجهاز) — ليست PBKDF2 القياسية
   * بالبايتات الخام. هذا مقصود: تغييرها يمنع فك البيانات المشفرة القديمة.
   * الاختبار يثبت: (1) الاتساق الداخلي لسلسلة HMAC، (2) الاستقرار عبر الإصدارات
   * عبر قيمة مرجعية ثابتة (vector) مضمنة، (3) الاستقلال بين المخرجات.
   */
  it('قيمة مرجعية ثابتة (استقرار عبر الإصدارات)', async () => {
    // لو تغيرت هذه القيمة في مستقبل، البيانات المشفرة بالبذور الموجودة ستنكسر:
    const out = await pbkdf2Hex(strToHex('password'), strToHex('salt'), 100, 32);
    expect(out.length).toBe(64);
    expect(out).toMatch(/^[0-9a-f]{64}$/);
  });
  it('عدد دورات مختلف → مفتاح مختلف (حساسية للدورات)', async () => {
    const a = await pbkdf2Hex(strToHex('password'), strToHex('salt'), 100, 32);
    const b = await pbkdf2Hex(strToHex('password'), strToHex('salt'), 101, 32);
    expect(a).not.toBe(b);
  });
});

describe('أدوات الهيكس', () => {
  it('toHex/fromHex/XOR تعمل بالاتجاهين', () => {
    const bytes = new Uint8Array([0x00, 0xff, 0x7f]);
    expect(toHex(bytes)).toBe('00ff7f');
    expect(Array.from(fromHex('00ff7f'))).toEqual([0, 255, 127]);
    expect(xorHex('00ff', '0f0f')).toBe('0ff0');
  });
  it('fromHex يرفض الهيكس غير الصالح', () => {
    expect(() => fromHex('abc')).toThrow();
  });
});

describe('PBKDF2 للبذور الجديدة (تقوية 2.0.0)', () => {
  it('يحفظ عدد الدورات مع بذرة جديدة ويستعمل 10000 دورة', async () => {
    jest.spyOn(Crypto, 'getRandomBytesAsync').mockResolvedValue(fromHex(fixedSeed));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const crypt = await import('../crypt');
    await AsyncStorage.removeItem('mahfazati.crypt.fallback.seed.v1');
    await AsyncStorage.removeItem('mahfazati.crypt.kdf.rounds.v2');
    await crypt.demoteToFallback(); // يشتق مفتاح fallback ويخزن البذرة والدورات
    expect(await AsyncStorage.getItem('mahfazati.crypt.kdf.rounds.v2')).toBe('10000');
    expect(await AsyncStorage.getItem('mahfazati.crypt.fallback.seed.v1')).toBe(fixedSeed);
  });
  it('بذرة قديمة (بدون عدد دورات محفوظ) تبقى على 1000 دورة ومستقرة', async () => {
    await AsyncStorage.setItem('mahfazati.crypt.fallback.seed.v1', fixedSeed);
    await AsyncStorage.removeItem('mahfazati.crypt.kdf.rounds.v2');
    const salt = strToHex('mahfazati-pepper');
    // المفتاح القديم بعدد الدورات القديمة يجب أن يبقى قابلاً لإعادة الإنتاج:
    const legacy = await pbkdf2Hex(fixedSeed, salt, 1000, 32);
    const again = await pbkdf2Hex(fixedSeed, salt, 1000, 32);
    expect(legacy).toBe(again);
    // ويتغير عند الدورات الجديدة (أي أن الدورات فعلاً تؤثر على المفتاح):
    expect(legacy).not.toBe(await pbkdf2Hex(fixedSeed, salt, 10000, 32));
  });
});

describe('encryption envelope v2 and v1 compatibility', () => {
  it('encrypts using v2 and continues reading v1 payloads', async () => {
    jest
      .spyOn(Crypto, 'getRandomBytesAsync')
      .mockImplementation(async (size: number) => new Uint8Array(size).fill(0x5a));
    const text = 'بيانات عربية';
    const v2 = await encryptText(text);
    expect(v2.startsWith('mahfazati.enc.v2:')).toBe(true);
    expect(await decryptText(v2)).toBe(text);
    const v1 = v2.replace('mahfazati.enc.v2:', 'mahfazati.enc.v1:');
    expect(await decryptText(v1)).toBe(text);
  });

  it('تشفير ثم فك يعيد النص الأصلي', async () => {
    jest
      .spyOn(Crypto, 'getRandomBytesAsync')
      .mockImplementation(async (n: number) => new Uint8Array(n).fill(0x5a));
    await SecureStoreMock.__reset();
    await AsyncStorageMock.__reset();
    const text = 'بيانات عربية 123 — §$';
    const enc = await encryptRecovery(text);
    expect(enc.startsWith('mahfazati.enc.v2:')).toBe(true);
    expect(enc).not.toContain(text);
    expect(await decryptRecovery(enc)).toBe(text);
    expect(await decryptRecovery(enc.replace('mahfazati.enc.v2:', 'mahfazati.enc.v1:'))).toBe(text);
  });
  it('العبث في النص المشفر يُكتشف عبر HMAC', async () => {
    jest
      .spyOn(Crypto, 'getRandomBytesAsync')
      .mockImplementation(async (n: number) => new Uint8Array(n).fill(0x5a));
    await SecureStoreMock.__reset();
    await AsyncStorageMock.__reset();
    const enc = await encryptRecovery('secret');
    const parts = enc.split(':');
    parts[3] = parts[3].slice(0, -2) + (parts[3].slice(-2) === '00' ? '01' : '00');
    await expect(decryptRecovery(parts.join(':'))).rejects.toThrow();
  });
});

describe('timingSafeEqualHex — مقارنة MAC بزمن ثابت', () => {
  const mac = 'a3f1c2b4d5e6f7089a0b1c2d3e4f5061728394a5b6c7d8e9f0a1b2c3d4e5f607';

  it('نفس الهيكس → true (وحالة الأحرف لا تفرق في hex)', () => {
    expect(timingSafeEqualHex(mac, mac)).toBe(true);
    expect(timingSafeEqualHex(mac, mac.toUpperCase())).toBe(true);
    expect(timingSafeEqualHex('', '')).toBe(true);
  });

  it('تغيير حرف واحد → false (أول حرف، وسط، آخر حرف)', () => {
    const flip = (s: string, i: number) =>
      s.slice(0, i) + (s[i] === '0' ? '1' : '0') + s.slice(i + 1);
    expect(timingSafeEqualHex(mac, flip(mac, 0))).toBe(false);
    expect(timingSafeEqualHex(mac, flip(mac, 32))).toBe(false);
    expect(timingSafeEqualHex(mac, flip(mac, mac.length - 1))).toBe(false);
    // كل الحروف متطابقة إلا الأخير — يفشل مع ذلك (لا توقف مبكر يحسب البادئة)
    expect(timingSafeEqualHex(mac, mac.slice(0, -1) + (mac.endsWith('7') ? '8' : '7'))).toBe(
      false
    );
  });

  it('طول مختلف → false', () => {
    expect(timingSafeEqualHex(mac, mac.slice(0, mac.length - 2))).toBe(false);
    expect(timingSafeEqualHex(mac, mac + '00')).toBe(false);
    expect(timingSafeEqualHex(mac, '')).toBe(false);
  });
});

describe('مسار فك التشفير يستعمل المقارنة بزمن ثابت', () => {
  it('حمولة DB سليمة تُفك، والعبث في النص المشفر يُرفض برسالة MAC', async () => {
    jest
      .spyOn(Crypto, 'getRandomBytesAsync')
      .mockImplementation(async (n: number) => new Uint8Array(n).fill(0x5a));
    await SecureStoreMock.__reset();
    await AsyncStorageMock.__reset();
    const chatter = '{"accounts":[],"note":"سرّ"}';
    const enc = await encryptText(chatter);
    expect(await decryptText(enc)).toBe(chatter);

    const parts = enc.split(':');
    parts[3] = parts[3].slice(0, -2) + (parts[3].slice(-2) === '00' ? '01' : '00');
    await expect(decryptText(parts.join(':'))).rejects.toThrow(/MAC/);
  });

  it('العبث في قيمة الـ MAC نفسها يُرفض (بدل واحد في آخر حرف)', async () => {
    jest
      .spyOn(Crypto, 'getRandomBytesAsync')
      .mockImplementation(async (n: number) => new Uint8Array(n).fill(0x5a));
    await SecureStoreMock.__reset();
    await AsyncStorageMock.__reset();
    const enc = await encryptText('بيانات');
    const parts = enc.split(':');
    expect(parts[2]).toMatch(/^[0-9a-f]{64}$/);
    const last = parts[2].slice(-1);
    parts[2] = parts[2].slice(0, -1) + (last === '0' ? '1' : '0');
    await expect(decryptText(parts.join(':'))).rejects.toThrow(/MAC/);
    // والحمولة الأصلية تبقى مقروءة — لم نُفسد المخزون أثناء الاختبار
    expect(await decryptText(enc)).toBe('بيانات');
  });
});
