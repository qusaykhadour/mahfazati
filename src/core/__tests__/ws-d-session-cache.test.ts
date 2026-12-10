/**
 * اختبارات WS-D — المُطبِّع العربي، الفهرس المعكوس، كاش الجلسة المقيد
 * بالحقبة، درز cacheReader، وهجرة 0042.
 *
 * يغطي صراحةً:
 *  ١) جدول تطبيع عربي شامل (56 حالة): تشكيل، تطويل، ألف/ياء/تاء مربوطة/همزات،
 *     أرقام عربية-هندية وفارسية، فواصل عشرية، مسافات، حالة لاتينية، مختلطة.
 *  ٢) سباق epoch: قراءة تبدأ بحقبية قديمة ثم تتغيّر ⇒ الكتابة تُرفض والكاش نظيف.
 *  ٣) مسارات الإبطال المتزامن: تغيّر الحقبة، تبديل المساحة، write-through.
 *  ٤) سقف LRU: 5000 سجلاً (~8MB) + طرد الأقدم + عدم تضخيم الذاكرة.
 *  ٥) prefix search + تحديث/حذف id بلا تسريب.
 *  ٦) هجرة 0042 up/down عبر مقبض مسجّل ومقبض FakeSqlite.
 */

import { __resetFlagsForTests, __setFlagsForTests } from '../../core/flags';
import {
  __resetCacheReaderForTests,
  getCacheReader,
  setCacheReaderForTests,
} from '../../core/seams/cacheReader';
import * as epochModule from '../../core/epoch';
import { CachedRecord, MigrationContext, NormalizedQuery } from '../../core/contracts';
import {
  buildSearchBlob,
  normalizeForSearch,
  tokenize,
  tokenizeNormalized,
  toAsciiDigit,
} from '../../search/arabicNormalizer';
import { InvertedIndex } from '../../search/invertedIndex';
import {
  getSessionRecordCache,
  getActiveSpaceId,
  invalidateSpaceCache,
  switchActiveSpace,
  SessionCacheInput,
  SessionRecordCache,
  SessionRecordCacheOptions,
  __resetSessionRecordCachesForTests,
} from '../../cache/sessionRecordCache';
import { migration_0042_session_cache } from '../../db/migrations/0042_session_cache';
import { createFakeSqlite } from '../../db/__tests__/fake-sqlite';

/* ==================== أدوات ==================== */

const SPACE = 'space-a';
const NOW = 1000;

/** حقبة وهمية قابلة للرفع يدوياً لمحاكاة القفل */
let fakeEpoch = 0;
const getFakeEpoch = (): number => fakeEpoch;

function makeRecord(
  id: string,
  opts: {
    table?: string;
    blob?: string;
    expiresAt?: number;
    decrypted?: unknown;
  } = {}
): SessionCacheInput {
  return {
    id,
    spaceId: SPACE,
    table: opts.table ?? 'transactions',
    data: new Uint8Array([1, 2, 3]),
    rowMac: 'ab'.repeat(32) as never,
    createdAt: NOW as never,
    decrypted: opts.decrypted ?? { amount: 100, note: 'حركات' },
    expiresAt: (opts.expiresAt ?? 60_000) as never,
    searchBlob: opts.blob,
  };
}

function newCache(
  spaceId: string = SPACE,
  options: SessionRecordCacheOptions = {}
): SessionRecordCache {
  return new SessionRecordCache(spaceId, {
    getEpoch: getFakeEpoch,
    now: () => NOW,
    ...options,
  });
}

beforeEach(() => {
  __resetFlagsForTests();
  __resetCacheReaderForTests();
  __resetSessionRecordCachesForTests();
  epochModule.__resetForTests();
  fakeEpoch = 0;
});

afterEach(() => {
  __resetFlagsForTests();
  __resetCacheReaderForTests();
  __resetSessionRecordCachesForTests();
  epochModule.__resetForTests();
  fakeEpoch = 0;
});

/* ==================== ١) جدول التطبيع العربي ==================== */

/**
 * 56 حالة (input ⇒ expected). المدخلات المشكّلة/ذات الرموز الخاصة مبنية
 * بـ escapes لضمان الدقة؛ المتوقعة سلاسل مطبَّعة نقية.
 */
const NORMALIZATION_CASES: ReadonlyArray<readonly [string, string, string]> = [
  // — إزالة التشكيل U+064B–U+0652 + U+0670 —
  ['\u064E', '', 'فتحة مجردة'],
  ['\u064F', '', 'ضمة مجردة'],
  ['\u0650', '', 'كسرة مجردة'],
  ['\u064B', '', 'تنوين فتح'],
  ['\u064C', '', 'تنوين ضم'],
  ['\u064D', '', 'تنوين كسر'],
  ['\u0651', '', 'شددة مجردة'],
  ['\u0652', '', 'سكون مجرد'],
  ['\u0670', '', 'ألف فوقية مجردة'],
  ['\u064B\u064C\u064D\u064E\u064F\u0650\u0651\u0652\u0670', '', 'كل العلامات معاً'],
  ['ك\u0650ت\u064Eا\u064B', 'كتا', 'كلمة المشكّلة'],
  ['م\u064Fح\u064Eم\u064Eد\u064C', 'محمد', 'محمد مشكّلة'],
  ['ب\u0652س\u0652م\u0652ا\u0652ل\u0652ل\u0652ه\u0652', 'بسمالله', 'بسكوت على كل حرف'],
  // — التطويل U+0640 —
  ['ع\u0640رب\u0640ي', 'عربي', 'تطويل داخل كلمة'],
  ['\u0640\u0640\u0640', '', 'تطويل فقط'],
  // — توحيد الألف أ إ آ ٱ → ا —
  ['\u0623\u062D\u0645\u062F', 'احمد', 'أحمد'],
  ['\u0625\u0633\u0644\u0627\u0645', 'اسلام', 'إسلام'],
  ['\u0622\u062B\u0627\u0631', 'اثار', 'آثار'],
  ['\u0671\u0644\u0623\u0645\u064A\u0631', 'الامير', 'ٱلأمير'],
  ['\u0627\u0644\u0623\u0633\u0628\u0627\u0639', 'الاسباع', 'الأسباع'],
  // — الياء ى → ي —
  ['\u0645\u0648\u0633\u0649', 'موسي', 'موسى'],
  ['\u0639\u0644\u0649', 'علي', 'على'],
  ['\u0644\u0649', 'لي', 'لى'],
  // — التاء المربوطة ة → ه —
  ['\u0641\u0627\u0637\u0645\u0629', 'فاطمه', 'فاطمة'],
  ['\u0645\u062F\u0631\u0633\u0629', 'مدرسه', 'مدرسة'],
  ['\u062C\u0627\u0645\u0639\u0629', 'جامعه', 'جامعة'],
  // — الهمزات ؤ → و، ئ → ي —
  ['\u0645\u0624\u0645\u0646', 'مومن', 'مؤمن'],
  ['\u0627\u0633\u062A\u0626\u0630\u0627\u0646', 'استيذان', 'استئذان'],
  ['\u0633\u0624\u0627\u0644', 'سوال', 'سؤال'],
  ['\u0645\u0624\u0645\u0646\u0629', 'مومنه', 'مؤمنة (همزة + تاء مربوطة)'],
  // — الأرقام العربية-الهندية والفارسية —
  ['\u0661\u0662\u0663', '123', 'أرقام عربية-هندية'],
  ['\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669', '0123456789', 'كل العربية-الهندية'],
  ['\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9', '0123456789', 'كل الفارسية'],
  ['0123456789', '0123456789', 'ASCII بلا تغيير'],
  ['\u06612\u066345\u0666', '123456', 'خلط مكتبات أرقام'],
  ['\u0660', '0', 'صفر هندي'],
  ['سعر \u0661\u0665\u0660', 'سعر 150', 'رقم داخل نص'],
  // — الفواصل العشرية (القاعدة الموثّقة) —
  ['\u0663\u066B\u0661\u0664', '3.14', 'فاصلة عشر عربية ⇒ .'],
  ['\u0661\u066C\u0660\u0660\u0660', '1000', 'فاصل الآلاف العربي ⇒ حذف'],
  ['\u0661\u0660\u0660\u066B\u0665', '100.5', 'آلاف + عشر معاً'],
  ['3,14', '3,14', 'فاصلة ASCII تبقى'],
  ['نعم\u060C وتاريخ', 'نعم, وتاريخ', 'فاصلة عربية للجمل ⇒ ,'],
  ['\u0661\u066C\u0662\u0663\u0664\u066B\u0665', '1234.5', 'مركّب كامل'],
  // — المسافات —
  ['  a   b  ', 'a b', 'طي المسافات المتكررة'],
  ['\ta\n\nb\u00A0c', 'a b c', 'tab/سطور/مسافة غير قابلة للكسر'],
  ['', '', 'سلسلة فارغة'],
  ['   ', '', 'مسافات فقط'],
  // — الحالة اللاتينية —
  ['Hello WORLD', 'hello world', 'lowercase لاتيني'],
  ['MixedCase Text', 'mixedcase text', 'حالة مختلطة'],
  ['arabicCAT123', 'arabiccat123', 'لاتيني ملصق بعربي'],
  ['CAFÉ 42', 'café 42', 'لاتينية بلمحات'],
  // — حالات مختلطة —
  ['م\u064Fح\u064Eم\u064Eد \u0661\u0662\u0663 ر.س', 'محمد 123 ر.س', 'تشكيل + أرقام + عملة'],
  ['  م\u064Fحم\u0652د   \u0623\u062D\u0645\u062F  ', 'محمد احمد', 'مسافات + تشكيل + ألف'],
  ['Phone: \u0669\u0663\u0660\u0665 \u0662\u0661\u0662', 'phone: 9305 212', 'هاتف لاتيني + أرقام'],
  ['فاطم\u0629 TEST', 'فاطمه test', 'تاء مربوطة + لاتيني'],
  ['\u0622\u064A\u0629\u064F \u0671\u0644\u0644\u0647', 'ايه الله', 'آية + ٱلله (ة⇒ه)'],
];

describe('normalizeForSearch — جدول التطبيع الشامل', () => {
  test('الجدول يحوي 50+ حالة فعلاً', () => {
    expect(NORMALIZATION_CASES.length).toBeGreaterThanOrEqual(50);
  });

  NORMALIZATION_CASES.forEach(([input, expected, label], index) => {
    test(`حالة ${index + 1}: ${label}`, () => {
      expect(normalizeForSearch(input)).toBe(expected);
    });
  });

  test('حتمية: نفس المدخل يعطي نفس المخرج عبر النداءات', () => {
    for (const [input, expected] of NORMALIZATION_CASES) {
      expect(normalizeForSearch(input)).toBe(expected);
      expect(normalizeForSearch(input)).toBe(expected);
    }
  });

  test('idempotency: تطبيع المخرج لا يغيّره', () => {
    const samples = [
      'ك\u0650ت\u064Eا\u064B \u0661\u0662\u0663',
      'Hello WORLD',
      'م\u0624\u0645\u0646 \u0665',
    ];
    for (const sample of samples) {
      const once = normalizeForSearch(sample);
      expect(normalizeForSearch(once)).toBe(once);
    }
  });

  test('مدخل غير سلسلة ⇒ سلسلة فارغة بلا رمي', () => {
    expect(normalizeForSearch(undefined as unknown as string)).toBe('');
    expect(normalizeForSearch(null as unknown as string)).toBe('');
  });

  test('toAsciiDigit: تحويل فردي للعربية-الهندية والفارسية', () => {
    expect(toAsciiDigit('\u0665')).toBe('5');
    expect(toAsciiDigit('\u06F5')).toBe('5');
    expect(toAsciiDigit('a')).toBe('a');
  });
});

describe('tokenize / buildSearchBlob', () => {
  test('tokenize يطبّع ثم يقسّم على الحروف/الأرقام', () => {
    expect(tokenize('م\u064Fح\u064Eم\u064Eد \u0661\u0662\u0663!')).toEqual(['محمد', '123']);
    expect(tokenize('a-b,c')).toEqual(['a', 'b', 'c']);
    expect(tokenize('')).toEqual([]);
    expect(tokenize('!!!')).toEqual([]);
  });

  test('tokenizeNormalized على نص مطبّع مسبقاً يعطي نفس نتائج tokenize', () => {
    const raw = 'ع\u0640رب\u0640ي ١٢٣';
    expect(tokenizeNormalized(normalizeForSearch(raw))).toEqual(tokenize(raw));
  });

  test('buildSearchBlob يجمع حقولاً مطبّقة ويتجاهل الفارغ/غير السلسلة', () => {
    expect(buildSearchBlob(' KITAB ', null, '\u0661\u0662\u0663', undefined)).toBe('kitab 123');
    expect(buildSearchBlob()).toBe('');
  });
});

/* ==================== ٢) الفهرس المعكوس ==================== */

describe('InvertedIndex — إضافة/بحث بادئة/حذف', () => {
  test('بحث بادئة صحيح ومرتّب حتمياً', () => {
    const index = new InvertedIndex();
    index.add('d2', 'كتب قديمة');
    index.add('d1', 'كتاب مفيد');
    index.add('d3', 'كتاب جديد');
    expect(index.searchPrefix('كت')).toEqual(['d1', 'd2', 'd3']);
    expect(index.searchPrefix('كتاب')).toEqual(['d1', 'd3']);
    expect(index.searchPrefix('جدي')).toEqual(['d3']);
    expect(index.searchPrefix('')).toEqual([]);
    expect(index.searchPrefix('لاشيء')).toEqual([]);
    expect(index.entryCount).toBe(3);
  });

  test('limit يقصّ النتائج بعد الترتيب', () => {
    const index = new InvertedIndex();
    for (let i = 0; i < 5; i++) index.add(`id${i}`, 'كتاب');
    const limited = index.searchPrefix('كت', 2);
    expect(limited).toEqual(['id0', 'id1']);
  });

  test('remove يزيل كل آثار id ولا يسرّب مفاتيح فارغة', () => {
    const index = new InvertedIndex();
    index.add('d1', 'كتاب مفيد');
    index.add('d2', 'كتب قديمة');
    expect(index.remove('d2')).toBe(true);
    expect(index.remove('d2')).toBe(false); // لا أثر ثاني
    expect(index.searchPrefix('كت')).toEqual(['d1']);
    expect(index.has('d2')).toBe(false);
    index.remove('d1');
    expect(index.tokenCount).toBe(0); // لا تسريب ذاكرة
    expect(index.entryCount).toBe(0);
  });

  test('update يستبدل التوكنز القديمة بالجديدة', () => {
    const index = new InvertedIndex();
    index.add('d1', 'مدين');
    expect(index.searchPrefix('مدي')).toEqual(['d1']);
    index.update('d1', 'ودائع');
    expect(index.searchPrefix('مدي')).toEqual([]);
    expect(index.searchPrefix('ود')).toEqual(['d1']);
  });

  test('add على id موجود يستبدل ولا يكرر', () => {
    const index = new InvertedIndex();
    index.add('d1', 'كتاب');
    index.add('d1', 'كتاب');
    expect(index.entryCount).toBe(1);
    expect(index.searchPrefix('كت')).toEqual(['d1']);
  });

  test('clear يفرغ كل شيء مزامنةً', () => {
    const index = new InvertedIndex();
    index.add('d1', 'كتاب');
    index.clear();
    expect(index.entryCount).toBe(0);
    expect(index.tokenCount).toBe(0);
    expect(index.searchPrefix('كت')).toEqual([]);
  });
});

/* ==================== ٣) كاش الجلسة: حقبة + إبطال + LRU ==================== */

describe('SessionRecordCache — حارس سباق UnlockEpoch', () => {
  test('قراءة تبدأ بحقبية قديمة ثم يتغيّر epoch ⇒ الكتابة تُرفض والكاش نظيف', () => {
    const cache = newCache();
    const ticket = cache.beginRead(); // epoch = 0
    expect(ticket).toBe(0);
    fakeEpoch = 1; // قفل أثناء "فك التشفير"
    const ok = cache.commit(makeRecord('r1', { blob: 'مومن' }), ticket);
    expect(ok).toBe(false);
    expect(cache.size()).toBe(0);
    expect(cache.get('r1')).toBeNull();
    expect(cache.searchByPrefix('موم')).toEqual([]); // لا أثر في الفهرس
  });

  test('تذكرة مطابقة للحقبة ⇒ الكتابة تنجح', () => {
    const cache = newCache();
    const ticket = cache.beginRead();
    expect(cache.commit(makeRecord('r1'), ticket)).toBe(true);
    expect(cache.size()).toBe(1);
  });

  test('تغيّر الحقبة يُبطِل الكاش مزامنةً (guardEpoch بلا await)', () => {
    const cache = newCache();
    cache.commit(makeRecord('r1'), cache.beginRead());
    cache.commit(makeRecord('r2'), cache.beginRead());
    expect(cache.size()).toBe(2);
    fakeEpoch = 7; // قفل/خلفية
    expect(cache.guardEpoch()).toBe(true); // استدعاء متزامن مباشر
    expect(cache.size()).toBe(0); // أُبطِل فوراً — بلا أي await
    expect(cache.guardEpoch()).toBe(false); // لا تكرار
  });

  test('أي عملية تكتشف تغيّر الحقبة وتبطّل مزامنةً', () => {
    const cache = newCache();
    cache.commit(makeRecord('r1'), cache.beginRead());
    fakeEpoch = 3;
    expect(cache.get('r1')).toBeNull(); // get استُدعي متزامناً ⇒ بطّل
    expect(cache.size()).toBe(0);
  });

  test('مصدر الحقبة الافتراضي من core/epoch يعمل عبر bump', () => {
    const cache = new SessionRecordCache(SPACE, { now: () => NOW });
    const ticket = cache.beginRead();
    epochModule.bump('test');
    expect(cache.commit(makeRecord('r1'), ticket)).toBe(false);
    expect(cache.size()).toBe(0);
  });
});

describe('SessionRecordCache — الإبطال المتزامن وwrite-through', () => {
  test('write-through: بعد "نجاح الكتابة في SQLite" يحدّث الكاش مزامنةً', () => {
    const cache = newCache();
    // محاكاة: المستدعي كتب في SQLite أولاً بنجاح، ثم حدّث الكاش مزامنةً
    const ticket = cache.beginRead();
    expect(cache.commit(makeRecord('r1', { decrypted: { amount: 50 } }), ticket)).toBe(true);
    const got = cache.get('r1'); // بلا await
    expect(got).not.toBeNull();
    expect(got!.decrypted).toEqual({ amount: 50 });
    expect(got!.searchBlob).toBeTruthy();
  });

  test('invalidateRecord يزيل السجل وآثاره في الفهرس مزامنةً', () => {
    const cache = newCache();
    // الفهرس يفترض blob مطبّعاً مسبقاً (كما عند تعبئة الكاش الحقيقية)
    cache.commit(makeRecord('r1', { blob: 'مومن' }), cache.beginRead());
    cache.commit(makeRecord('r2', { blob: 'مومن آخر' }), cache.beginRead());
    expect(cache.invalidateRecord('r1')).toBe(true);
    expect(cache.invalidateRecord('r1')).toBe(false);
    expect(cache.size()).toBe(1);
    expect(cache.searchByPrefix('موم')).toEqual(['r2']);
  });

  test('invalidateTable يزيل كل سجلات الجدول مزامنةً', () => {
    const cache = newCache();
    cache.commit(makeRecord('r1', { table: 'accounts' }), cache.beginRead());
    cache.commit(makeRecord('r2', { table: 'accounts' }), cache.beginRead());
    cache.commit(makeRecord('r3', { table: 'categories' }), cache.beginRead());
    expect(cache.invalidateTable('accounts')).toBe(2);
    expect(cache.size()).toBe(1);
  });

  test('تبديل المساحة (switchActiveSpace) يبطّل نسخة المساحة السابقة مزامنةً', () => {
    const a = switchActiveSpace(SPACE, { getEpoch: getFakeEpoch, now: () => NOW });
    a.commit(makeRecord('r1'), a.beginRead());
    expect(a.size()).toBe(1);
    const b = switchActiveSpace('space-b', { getEpoch: getFakeEpoch, now: () => NOW });
    expect(a.size()).toBe(0); // الإبطال حدث بلا أي await
    expect(getActiveSpaceId()).toBe('space-b');
    // النسخة السابقة أُزيلت من singleton — إنشاء جديد لا نفس المرجع
    expect(getSessionRecordCache(SPACE)).not.toBe(a);
    expect(b.size()).toBe(0);
  });

  test('invalidateSpaceCache يمسح نسخة مساحة معيّنة مزامنةً', () => {
    const cache = getSessionRecordCache(SPACE, { getEpoch: getFakeEpoch, now: () => NOW });
    cache.commit(makeRecord('r1'), cache.beginRead());
    invalidateSpaceCache(SPACE);
    expect(cache.size()).toBe(0);
  });

  test('getSessionRecordCache كسول ويعيد نفس النسخة', () => {
    const first = getSessionRecordCache(SPACE, { getEpoch: getFakeEpoch });
    const second = getSessionRecordCache(SPACE);
    expect(second).toBe(first);
  });
});

describe('SessionRecordCache — TTL وسقف LRU', () => {
  test('سجل منتهي الصلاحية ⇒ miss ويُطهير عند القراءة', () => {
    const cache = newCache();
    cache.commit(makeRecord('r-old', { expiresAt: 500 }), cache.beginRead()); // NOW=1000
    expect(cache.get('r-old')).toBeNull();
    expect(cache.size()).toBe(0);
    expect(cache.searchByPrefix('حركات')).toEqual([]);
  });

  test('سقف 5000 سجلاً افتراضي: العنصر الأقدم يُطرد ولا تضخّم الذاكرة', () => {
    const cache = newCache(SPACE, { getEpoch: getFakeEpoch, now: () => NOW });
    for (let i = 0; i <= 5000; i++) {
      cache.commit(makeRecord(`r${i}`, { decrypted: { n: i } }), cache.beginRead());
    }
    expect(cache.size()).toBe(5000); // لم تتجاوز السقف
    expect(cache.get('r0')).toBeNull(); // الأقدم طُرد
    expect(cache.get('r5000')).not.toBeNull(); // الأحدث بقي
    expect(cache.get('r1')).not.toBeNull();
  });

  test('طرد LRU يحترم اللمس: الأحدث لمسةً يبقى والأقدم يُطرد', () => {
    const cache = newCache(SPACE, { getEpoch: getFakeEpoch, now: () => NOW, maxEntries: 3 });
    cache.commit(makeRecord('a'), cache.beginRead());
    cache.commit(makeRecord('b'), cache.beginRead());
    cache.commit(makeRecord('c'), cache.beginRead());
    cache.get('a'); // لمس a ⇒ صار الأحدث
    cache.commit(makeRecord('d'), cache.beginRead());
    expect(cache.size()).toBe(3);
    expect(cache.get('b')).toBeNull(); // الأقدم بعد اللمس
    expect(cache.get('a')).not.toBeNull();
    expect(cache.get('c')).not.toBeNull();
    expect(cache.get('d')).not.toBeNull();
  });

  test('سقف الحجم التقريبي (~8MB) يطرد الأقدم عند تجاوز البايتات', () => {
    const bigBlob = 'x'.repeat(500);
    const cache = newCache(SPACE, {
      getEpoch: getFakeEpoch,
      now: () => NOW,
      maxBytes: 3000,
    });
    cache.commit(makeRecord('e1', { blob: bigBlob }), cache.beginRead());
    expect(cache.size()).toBe(1);
    cache.commit(makeRecord('e2', { blob: bigBlob }), cache.beginRead());
    expect(cache.size()).toBe(2);
    cache.commit(makeRecord('e3', { blob: bigBlob }), cache.beginRead());
    // السجلات الثلاثة تتجاوز 3000 بايتاً تقديرياً ⇒ الأقدم طُرد
    expect(cache.size()).toBe(2);
    expect(cache.get('e1')).toBeNull();
    expect(cache.get('e2')).not.toBeNull();
    expect(cache.get('e3')).not.toBeNull();
  });

  test('commit يحسب searchBlob تلقائياً عند غيابه (مرة واحدة عند التعبئة)', () => {
    const cache = newCache();
    cache.commit(
      makeRecord('r1', { decrypted: { note: 'مدرسة capitals' } }),
      cache.beginRead()
    );
    const entry = cache.get('r1');
    expect(entry!.searchBlob).toContain('مدرسه');
    expect(cache.searchByPrefix('مدرسه')).toEqual(['r1']);
  });
});

/* ==================== ٤) درز cacheReader ==================== */

function sampleQuery(spaceId: string = SPACE): NormalizedQuery {
  return {
    sql: 'SELECT * FROM transactions WHERE amount > ?',
    params: [10],
    tables: ['transactions'],
    spaceId,
  };
}

describe('seams/cacheReader — الافتراضي والآمن والمحقون', () => {
  test('العلم مطفأ صراحةً (WS-G فعّله افتراضياً): مرور دون كاش — get ⇒ null وset/invalidate لا عملية', async () => {
    __setFlagsForTests({ sessionCacheV1: false });
    const reader = getCacheReader();
    expect(await reader.get(sampleQuery())).toBeNull();
    await expect(reader.set(sampleQuery(), makeRecord('r1') as CachedRecord)).resolves.toBeUndefined();
    await expect(reader.invalidate(SPACE)).resolves.toBeUndefined();
    // الكاش الحقيقي لم يُلمس
    expect(getSessionRecordCache(SPACE).size()).toBe(0);
  });

  test('الدرز المحقون يتقدم على التنفيذ الحقيقي حتى مع تفعيل العلم', async () => {
    __setFlagsForTests({ sessionCacheV1: true });
    const calls: string[] = [];
    setCacheReaderForTests({
      async get() {
        calls.push('get');
        return null;
      },
      async set() {
        calls.push('set');
      },
      async invalidate() {
        calls.push('invalidate');
      },
    });
    const reader = getCacheReader();
    await reader.get(sampleQuery());
    await reader.set(sampleQuery(), makeRecord('r1') as CachedRecord);
    await reader.invalidate(SPACE);
    expect(calls).toEqual(['get', 'set', 'invalidate']);
    __resetCacheReaderForTests();
    expect(getSessionRecordCache(SPACE).size()).toBe(0);
  });

  test('العلم مفعّل: set ثم get يعيد السجل؛ invalidate يمسح مزامنةً', async () => {
    __setFlagsForTests({ sessionCacheV1: true });
    const reader = getCacheReader();
    // expiresAt مستقبلي: الدرز ينشئ الكاش بساعة Date.now الحقيقية
    const record = {
      ...makeRecord('r1', { blob: 'مؤمن', expiresAt: Date.now() + 600_000 }),
      searchBlob: undefined,
    };
    await reader.set(sampleQuery(), record as CachedRecord);
    const back = await reader.get(sampleQuery());
    expect(back).not.toBeNull();
    expect(back!.id).toBe('r1');
    expect(back!.decrypted).toEqual(record.decrypted);
    // الحقول الداخلية للكاش لا تُسرّب عبر عقد CacheReader
    expect((back as Record<string, unknown>).searchBlob).toBeUndefined();
    expect((back as Record<string, unknown>).epoch).toBeUndefined();
    await reader.invalidate(SPACE);
    expect(getSessionRecordCache(SPACE).size()).toBe(0);
    expect(await reader.get(sampleQuery())).toBeNull();
  });
});

/* ==================== ٥) هجرة 0042 ==================== */

describe('migration_0042_session_cache', () => {
  test('الهجرة تحمل الاسم/الترتيب المطلوبين', () => {
    expect(migration_0042_session_cache.id).toBe('swarm-0042-session-cache');
    expect(migration_0042_session_cache.runOrder).toBe(42);
  });

  test('up ينشئ session_cache_meta بأعمدتها، وdown يحذف الجدول', async () => {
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
    await migration_0042_session_cache.up(ctx);
    const upSql = executed.join('\n');
    expect(upSql).toContain('CREATE TABLE IF NOT EXISTS session_cache_meta');
    expect(upSql).toContain('space_id TEXT PRIMARY KEY NOT NULL');
    expect(upSql).toContain('cached_at_ms INTEGER NOT NULL DEFAULT 0');
    expect(upSql).toContain('entry_count INTEGER NOT NULL DEFAULT 0');
    expect(upSql).toContain('epoch INTEGER NOT NULL DEFAULT 0');
    await migration_0042_session_cache.down!(ctx);
    expect(executed.join('\n')).toContain('DROP TABLE IF EXISTS session_cache_meta;');
  });

  test('up/down لا ترميان على مقبض FakeSqlite حقيقي اللهجة', async () => {
    const fake = createFakeSqlite();
    const ctx = { db: fake } as unknown as MigrationContext;
    await migration_0042_session_cache.up(ctx);
    expect(fake.statements.some((s) => s.includes('session_cache_meta'))).toBe(true);
    await migration_0042_session_cache.down!(ctx);
    expect(fake.statements.some((s) => s.startsWith('DROP TABLE'))).toBe(true);
  });
});
