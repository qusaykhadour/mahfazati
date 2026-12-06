import { __reset } from '../../__mocks__/async-storage';
import {
  buildCandidates,
  candidatesToTxs,
  fingerprintOf,
  guessColumnMap,
  parseCsv,
  type CsvColumnMap,
  type ImportContext,
} from '../csv-import';
import { txsToCsv } from '../export';
import { defaultDB } from '../storage';
import type { Account, Tx } from '../types';

function context(overrides?: Partial<ImportContext>): ImportContext {
  const db = defaultDB();
  return {
    accounts: db.accounts,
    categories: db.categories,
    settings: db.settings,
    txs: [],
    locale: 'ar',
    ...overrides,
  };
}

/** يبني مرشّحين من نص CSV مباشرة — للتخفيف عن الاختبارات */
function candidatesFrom(csvText: string, ctx: ImportContext) {
  const parsed = parseCsv(csvText);
  const map = guessColumnMap(parsed.header);
  return map ? buildCandidates(parsed, map, ctx) : [];
}

beforeEach(() => __reset());

describe('parseCsv — قراءة ملفات إكسل', () => {
  it('يفصل بفاصلة ويقصّ الفراغات حول الخلايا', () => {
    const parsed = parseCsv('date,amount\n 2026-03-15 , 1000 ');
    expect(parsed.delimiter).toBe(',');
    expect(parsed.header).toEqual(['date', 'amount']);
    expect(parsed.rows).toEqual([['2026-03-15', '1000']]);
  });

  it('يكتشف الفاصلة المنقوطة والتاب', () => {
    const semicolon = parseCsv('date;amount;note\n2026-03-15;1000;قهوة');
    expect(semicolon.delimiter).toBe(';');
    expect(semicolon.header).toEqual(['date', 'amount', 'note']);
    expect(semicolon.rows[0]).toEqual(['2026-03-15', '1000', 'قهوة']);

    const tab = parseCsv('date\tamount\n2026-03-15\t1000');
    expect(tab.delimiter).toBe('\t');
    expect(tab.rows[0]).toEqual(['2026-03-15', '1000']);
  });

  it('يتجاهل الفواصل داخل الاقتباس عند اكتشاف الفاصل', () => {
    const parsed = parseCsv('"التاريخ, اليوم";المبلغ\n2026-03-15;1000');
    expect(parsed.delimiter).toBe(';');
    expect(parsed.header).toEqual(['التاريخ, اليوم', 'المبلغ']);
  });

  it('يحافظ على الفاصل والأسطر الجديدة داخل الاقتباس', () => {
    const quoted = parseCsv('date,note\n2026-03-15,"سوق, خضرة"');
    expect(quoted.rows[0][1]).toBe('سوق, خضرة');

    const multiline = parseCsv('note\n"سطر أول\nسطر ثانٍ"');
    expect(multiline.rows).toHaveLength(1);
    expect(multiline.rows[0][0]).toBe('سطر أول\nسطر ثانٍ');
  });

  it('يفكّ هروب الاقتباس المزدوج ""', () => {
    const parsed = parseCsv('note\n"قال ""مرحبا"""');
    expect(parsed.rows[0][0]).toBe('قال "مرحبا"');
  });

  it('يزيل BOM في البداية ويتعامل مع CRLF', () => {
    const parsed = parseCsv('\uFEFFdate,amount\r\n2026-03-15,1000\r\n');
    expect(parsed.header).toEqual(['date', 'amount']);
    expect(parsed.rows).toEqual([['2026-03-15', '1000']]);
  });

  it('يهمل الأسطر الفارغة في النهاية والقيمة الفارغة كلياً', () => {
    expect(parseCsv('date,amount\n2026-03-15,1000\n\n\n').rows).toHaveLength(1);
    expect(parseCsv('')).toEqual({ header: [], rows: [], delimiter: ',' });
    expect(parseCsv('   \n  ')).toEqual({ header: [], rows: [], delimiter: ',' });
    expect(parseCsv('\uFEFF')).toEqual({ header: [], rows: [], delimiter: ',' });
  });

  it('سطر واحد فقط: عنوان بلا صفوف', () => {
    const parsed = parseCsv('date,amount');
    expect(parsed.header).toEqual(['date', 'amount']);
    expect(parsed.rows).toEqual([]);
  });

  it('عنوان كله مقتَبس: يتراجع لعدّ الفاصل خاماً', () => {
    const parsed = parseCsv('"date";"amount"\n"2026-03-15";"1000"');
    expect(parsed.delimiter).toBe(';');
    expect(parsed.header).toEqual(['date', 'amount']);
    expect(parsed.rows[0]).toEqual(['2026-03-15', '1000']);
  });
});

describe('guessColumnMap — تخمين الأعمدة', () => {
  it('عناوين إنجليزية كاملة', () => {
    const map = guessColumnMap(['Date', 'Amount', 'Kind', 'Currency', 'Account', 'Category', 'Note']);
    expect(map).toEqual({ date: 0, amount: 1, kind: 2, currency: 3, account: 4, category: 5, note: 6 });
  });

  it('عناوين عربية مع تشكيل وبترتيب مختلف', () => {
    const map = guessColumnMap(['المبلغ', 'التّاريخ', 'النوع', 'العملة', 'الحساب', 'التصنيف', 'ملاحظة']);
    expect(map).toEqual({ date: 1, amount: 0, kind: 2, currency: 3, account: 4, category: 5, note: 6 });
  });

  it('مرادفات إنجليزية بديلة', () => {
    const map = guessColumnMap([
      'Transaction Date',
      'Value',
      'Type',
      'Curr',
      'Account Name',
      'Category Name',
      'Description',
    ]);
    expect(map).toEqual({ date: 0, amount: 1, kind: 2, currency: 3, account: 4, category: 5, note: 6 });
  });

  it('يطابق جزئياً عناوين مثل «المبلغ بالليرة»', () => {
    const map = guessColumnMap(['التاريخ', 'المبلغ بالليرة', 'الملاحظات']);
    expect(map).toEqual({
      date: 0,
      amount: 1,
      kind: null,
      currency: null,
      account: null,
      category: null,
      note: 2,
    });
  });

  it('يعيد null إذا لم يجد عمود تاريخ', () => {
    expect(guessColumnMap(['foo', 'amount'])).toBeNull();
    expect(guessColumnMap(['foo', 'bar'])).toBeNull();
    expect(guessColumnMap([])).toBeNull();
  });
});

describe('fingerprintOf — بصمة التكرار', () => {
  it('يتجاهل الوقت داخل التاريخ ويطبّع الملاحظة', () => {
    const withTime = fingerprintOf({
      date: '2026-03-15T10:30:00.000Z',
      kind: 'expense',
      amount: 1000,
      currency: 'SYP',
      accountId: 'acc-cash',
      note: 'قهوة',
    });
    const plain = fingerprintOf({
      date: '2026-03-15',
      kind: 'expense',
      amount: 1000,
      currency: 'SYP',
      accountId: 'acc-cash',
      note: 'قَهْوَة',
    });
    const otherDay = fingerprintOf({
      date: '2026-03-16',
      kind: 'expense',
      amount: 1000,
      currency: 'SYP',
      accountId: 'acc-cash',
      note: 'قهوة',
    });
    expect(withTime).toBe(plain);
    expect(withTime).not.toBe(otherDay);
  });
});

describe('buildCandidates — تحويل الصفوف إلى مرشّحين', () => {
  it('صف كامل صالح: تاريخ ومبلغ وربط الحساب والتصنيف', () => {
    const parsed = parseCsv(
      ['date,kind,amount,currency,account,category,note', '2026-03-15,مصروف,25.50,USD,نقداً دولار,طعام,غداء'].join(
        '\n',
      ),
    );
    const map = guessColumnMap(parsed.header);
    expect(map).toEqual({ date: 0, amount: 2, kind: 1, currency: 3, account: 4, category: 5, note: 6 });

    const [candidate] = buildCandidates(parsed, map!, context());
    expect(candidate.row).toBe(1);
    expect(candidate.ok).toBe(true);
    expect(candidate.date).toBe('2026-03-15T00:00:00.000Z');
    expect(candidate.kind).toBe('expense');
    expect(candidate.amountMinor).toBe(2550); // ٢٥٫٥ دولار = ٢٥٥٠ سنت
    expect(candidate.currency).toBe('USD');
    expect(candidate.accountId).toBe('acc-cash-usd');
    expect(candidate.categoryId).toBe('cat-food');
    expect(candidate.note).toBe('غداء');
    expect(candidate.duplicate).toBe(false);
    expect(typeof candidate.fingerprint).toBe('string');
  });

  it('يقبل صيغ التواريخ المدعومة ويرفض المستحيل', () => {
    const candidates = candidatesFrom(
      [
        'date,amount',
        '2026-03-15,100',
        '2026/03/16,100',
        '15/03/2026,100',
        '15-03-2026,100',
        '03/15/2026,100',
        '2026-02-30,100',
      ].join('\n'),
      context(),
    );
    expect(candidates[0].date).toBe('2026-03-15T00:00:00.000Z');
    expect(candidates[1].date).toBe('2026-03-16T00:00:00.000Z');
    expect(candidates[2].date).toBe('2026-03-15T00:00:00.000Z');
    expect(candidates[3].date).toBe('2026-03-15T00:00:00.000Z');
    expect(candidates[4].date).toBe('2026-03-15T00:00:00.000Z');
    // ٣٠ شباط مستحيل
    expect(candidates[5].ok).toBe(false);
    expect(candidates[5].reason).toBe('تاريخ غير صالح أو غير مدعوم');
    expect(candidates[5].fingerprint).toEqual(expect.any(String));
  });

  it('يقرأ الأرقام العربية والفارسية في التاريخ والمبلغ', () => {
    const [candidate] = candidatesFrom(['date,amount', '٢٠٢٦-٠٣-١٥,١٢٣٤'].join('\n'), context());
    expect(candidate.ok).toBe(true);
    expect(candidate.date).toBe('2026-03-15T00:00:00.000Z');
    expect(candidate.amountMinor).toBe(1234);

    const [persian] = candidatesFrom(['date,amount', '۲۰۲۶-۰۳-۱۶,۵۰۰'].join('\n'), context());
    expect(persian.date).toBe('2026-03-16T00:00:00.000Z');
    expect(persian.amountMinor).toBe(500);
  });

  it('الإشارة: سالب ⇒ مصروف، و+ ⇒ دخل، وقوس محاسبي ⇒ مصروف', () => {
    const candidates = candidatesFrom(
      ['date,amount', '2026-03-15,-500', '2026-03-16,+250', '2026-03-17,(300)'].join('\n'),
      context(),
    );
    expect(candidates[0].kind).toBe('expense');
    expect(candidates[0].amountMinor).toBe(500);
    expect(candidates[1].kind).toBe('income');
    expect(candidates[1].amountMinor).toBe(250);
    expect(candidates[2].kind).toBe('expense');
    expect(candidates[2].amountMinor).toBe(300);
  });

  it('يرفض المبلغ الصفري أو غير الصالح', () => {
    const candidates = candidatesFrom(
      ['date,amount', '2026-03-15,0', '2026-03-16,abc', '2026-03-17,'].join('\n'),
      context(),
    );
    expect(candidates[0].ok).toBe(false);
    expect(candidates[0].reason).toBe('المبلغ غير صالح أو صفر');
    expect(candidates[1].ok).toBe(false);
    expect(candidates[1].reason).toBe('المبلغ غير صالح أو صفر');
    expect(candidates[2].ok).toBe(false);
    expect(candidates[2].reason).toBe('المبلغ مفقود');
  });

  it('عمود النوع: عربي وإنجليزي، والقيمة الغريبة ترجع للمصروف', () => {
    const candidates = candidatesFrom(
      [
        'date,kind,amount',
        '2026-03-15,دخل,1000',
        '2026-03-16,مصروف,1000',
        '2026-03-17,تحويل,1000',
        '2026-03-18,credit,1000',
        '2026-03-19,debit,1000',
        '2026-03-20,شيء غريب,1000',
      ].join('\n'),
      context(),
    );
    expect(candidates.map((candidate) => candidate.kind)).toEqual([
      'income',
      'expense',
      'transfer',
      'income',
      'expense',
      'expense',
    ]);
  });

  it('يعمل بلا عمود نوع اعتماداً على إشارة المبلغ', () => {
    const candidates = candidatesFrom(['date,amount', '2026-03-15,1000'].join('\n'), context());
    expect(candidates[0].kind).toBe('expense');
  });

  it('يقرأ العملة بالرمز أو بالاسم العربي أو الإنجليزي وإلا الأساس', () => {
    const ctx = context();
    expect(ctx.settings.baseCurrency).toBe('SYP');
    const currencies = candidatesFrom(
      [
        'date,amount,currency',
        '2026-03-15,100,USD',
        '2026-03-16,100,دولار',
        '2026-03-17,100,ليرة سورية',
        '2026-03-18,100,$',
        '2026-03-19,100,Syrian Pound',
        '2026-03-20,100,',
        '2026-03-21,100,XPTO',
      ].join('\n'),
      ctx,
    ).map((candidate) => candidate.currency);
    expect(currencies).toEqual(['USD', 'USD', 'SYP', 'USD', 'SYP', 'SYP', 'SYP']);
  });

  it('يربط الحساب بالاسم أو بالمعرّف ويرجع لأول حساب نشط', () => {
    const accounts: Account[] = [
      { id: 'a1', name: 'الصندوق', kind: 'cash', currency: 'SYP', opening: 0 },
      { id: 'a2', name: 'البنك', kind: 'bank', currency: 'SYP', opening: 0, archived: true },
    ];
    const candidates = candidatesFrom(
      [
        'date,amount,account',
        '2026-03-15,1000,البنك',
        '2026-03-16,1000,a1',
        '2026-03-17,1000,غير معروف',
        '2026-03-18,1000,',
      ].join('\n'),
      context({ accounts }),
    );
    expect(candidates.map((candidate) => candidate.accountId)).toEqual(['a2', 'a1', 'a1', 'a1']);
    expect(candidates.every((candidate) => candidate.ok)).toBe(true);
  });

  it('يرفض الصف إذا لم يوجد أي حساب نشط', () => {
    const accounts: Account[] = [
      { id: 'a2', name: 'البنك', kind: 'bank', currency: 'SYP', opening: 0, archived: true },
    ];
    const [candidate] = candidatesFrom(['date,amount,account', '2026-03-15,1000,'].join('\n'), context({ accounts }));
    expect(candidate.ok).toBe(false);
    expect(candidate.reason).toBe('لا يوجد حساب مطابق ولا حساب نشط للاستيراد');
  });

  it('يربط التصنيف بنفس النوع فقط ويرجع بلا تصنيف بدل الرفض', () => {
    const candidates = candidatesFrom(
      [
        'date,kind,amount,category',
        '2026-03-15,مصروف,1000,طعام',
        '2026-03-16,دخل,1000,أخرى',
        '2026-03-17,مصروف,1000,أخرى',
        '2026-03-18,مصروف,1000,غير موجود',
        '2026-03-19,تحويل,1000,طعام',
      ].join('\n'),
      context(),
    );
    expect(candidates[0].categoryId).toBe('cat-food');
    // «أخرى» للدخل مختلفة عن «أخرى» للمصروف
    expect(candidates[1].categoryId).toBe('cat-other-in');
    expect(candidates[2].categoryId).toBe('cat-other');
    expect(candidates[3].ok).toBe(true);
    expect('categoryId' in candidates[3]).toBe(false);
    // التحويل مرفوض صراحةً: لا حساب مقابل في الملف ولا تصنيف له
    expect(candidates[4].ok).toBe(false);
    expect(candidates[4].kind).toBe('transfer');
    expect('categoryId' in candidates[4]).toBe(false);
  });

  it('يكشف المكرّر مقابل حركة موجودة', () => {
    const existing: Tx = {
      id: 'ex',
      kind: 'expense',
      amount: 1000,
      currency: 'SYP',
      accountId: 'acc-cash',
      date: '2026-03-15T00:00:00.000Z',
      note: 'قهوة',
    };
    const candidates = candidatesFrom(
      ['date,amount,note', '2026-03-15,1000,قهوة', '2026-03-16,1000,قهوة'].join('\n'),
      context({ txs: [existing] }),
    );
    expect(candidates[0].duplicate).toBe(true);
    expect(candidates[1].duplicate).toBe(false);
  });

  it('يكشف المكرّر داخل الملف نفسه (حتى مع تشكيل مختلف)', () => {
    const candidates = candidatesFrom(
      ['date,amount,note', '2026-03-15,1000,قهوة', '2026-03-15,1000,قَهْوَة', '2026-03-15,1000,شاي'].join('\n'),
      context(),
    );
    expect(candidates.map((candidate) => candidate.duplicate)).toEqual([false, true, false]);
  });

  it('يتخطى الأسطر الفارغة تماماً ويرقّم حسب السطر بعد العنوان', () => {
    const candidates = candidatesFrom(
      ['date,amount', '', '2026-03-15,1000', '   ', '2026-03-16,2000'].join('\n'),
      context(),
    );
    expect(candidates.map((candidate) => candidate.row)).toEqual([2, 4]);
  });

  it('يقرأ ملفاً صدّره التطبيق نفسه (دورة كاملة)', () => {
    const db = defaultDB();
    db.txs = [
      {
        id: 't1',
        kind: 'expense',
        amount: 250000,
        currency: 'SYP',
        accountId: 'acc-cash',
        categoryId: 'cat-food',
        note: 'سوق, خضرة',
        date: '2026-11-08',
      },
    ];
    const csvText = txsToCsv(db, db.txs);
    const parsed = parseCsv(csvText);
    expect(parsed.delimiter).toBe(',');
    const map = guessColumnMap(parsed.header)!;
    const candidates = buildCandidates(parsed, map, context({ txs: [] }));

    expect(candidates).toHaveLength(1);
    expect(candidates[0].ok).toBe(true);
    expect(candidates[0].date).toBe('2026-11-08T00:00:00.000Z');
    expect(candidates[0].amountMinor).toBe(250000);
    expect(candidates[0].note).toBe('سوق, خضرة');
    expect(candidates[0].categoryId).toBe('cat-food');
    expect(candidatesToTxs(candidates)).toHaveLength(1);
  });
});

describe('candidatesToTxs — حركات جاهزة للحفظ', () => {
  it('يمرّر المقبول غير المكرّر فقط وبلا معرّف', () => {
    const candidates = candidatesFrom(
      ['date,amount,note', '2026-03-15,1000,قهوة', '2026-03-16,abc,فاسد'].join('\n'),
      context(),
    );
    const txs = candidatesToTxs(candidates);
    expect(txs).toHaveLength(1);
    expect(txs[0]).toEqual({
      kind: 'expense',
      amount: 1000,
      currency: 'SYP',
      accountId: 'acc-cash',
      date: '2026-03-15T00:00:00.000Z',
      note: 'قهوة',
    });
    expect('id' in txs[0]).toBe(false);
  });

  it('يستثني المكرّر ويحافظ على ترتيب الملف', () => {
    const existing: Tx = {
      id: 'ex',
      kind: 'expense',
      amount: 1000,
      currency: 'SYP',
      accountId: 'acc-cash',
      date: '2026-03-15',
    };
    const candidates = candidatesFrom(
      ['date,amount,note', '2026-03-15,1000,', '2026-03-16,2000,أول', '2026-03-17,3000,ثاني'].join('\n'),
      context({ txs: [existing] }),
    );
    const txs = candidatesToTxs(candidates);
    expect(txs.map((tx) => tx.note)).toEqual(['أول', 'ثاني']);
    expect(txs.map((tx) => tx.amount)).toEqual([2000, 3000]);
  });

  it('مصفوفة فارغة ⇒ مصفوفة فارغة', () => {
    expect(candidatesToTxs([])).toEqual([]);
  });
});

describe('buildCandidates — مدخلات فاسدة لا ترمي استثناء', () => {
  it('نص فارغ أو لا عناوين مفهومة', () => {
    const ctx = context();
    expect(() => parseCsv('')).not.toThrow();
    expect(buildCandidates(parseCsv(''), { date: 0 }, ctx)).toEqual([]);
    const parsed = parseCsv('ليست,عنواناً\r\nfoo,bar');
    expect(guessColumnMap(parsed.header)).toBeNull();
    expect(() => buildCandidates(parsed, null as unknown as CsvColumnMap, ctx)).not.toThrow();
    expect(buildCandidates(parsed, null as unknown as CsvColumnMap, ctx)).toEqual([]);
  });

  it('صفوف أقصر من العنوان تُرفض بلا انفجار', () => {
    const parsed = parseCsv('date,amount,note\n2026-03-15');
    const [candidate] = buildCandidates(parsed, { date: 0, amount: 1, note: 2 }, context());
    expect(candidate.ok).toBe(false);
    expect(candidate.reason).toBe('المبلغ مفقود');
    expect(candidate.row).toBe(1);
  });

  it('صف بلا خلايا وأعمدة خارج النطاق', () => {
    const ctx = context();
    expect(buildCandidates({ header: ['date'], rows: [[]], delimiter: ',' }, { date: 0 }, ctx)).toEqual([]);
    const missingColumn = buildCandidates(
      { header: ['date'], rows: [['2026-03-15']], delimiter: ',' },
      { date: 7 },
      ctx,
    );
    expect(missingColumn[0].ok).toBe(false);
    expect(missingColumn[0].reason).toBe('التاريخ مفقود');
  });
});
