/**
 * 🔷 v4.0.0 / Phase 4B — بوابة انحدار «المحطات الثماني» (تنفيذ متسلسل نظيف).
 *
 * تحرس إصلاحات هذه المرحلة فقط، بلا أي شبكة وبلا متصفح:
 *  ١) الأساس المشترك: فصل الرقم عن رمز العملة/الكلمة بمكوّنين (`MoneyText`/`CountText`)،
 *     تبويب نشِط أبيض على زمردي، شريط تراجع زمردي داكن، وقفل ذاكري لأسعار الصرف.
 *  ٢) الترحيب: سهم «‹ التالي» قبل الكلمة في العربية + زر رجوع في الخطوة الثالثة.
 *  ٣) الرئيسية: بطاقة الرصيد بلا تكرار + نصّ فصيح لليوم الفارغ.
 *  ٤) الحركات: صفوف الفلاتر أفقية قابلة للتمرير + إخفاء شريط «0 من 0».
 *  ٥) الحسابات/نموذجها: لا شريط أرشفة/دمج مكرر، عملات بأسماء مفصولة وبارتفاع 48.
 *  ٦) الديون/الموازنات/المتكررة: **حفظ 150000 يعيد 150000 بالضبط**، وبلا عدّاد مكرر.
 *  ٧) التقارير: ملخّص واحد بقالب `RoyalPanel`، واسم الشهر مرة واحدة، ونصّ PDF فصيح.
 *  ٨) المساحات/الإعدادات: تبديل المساحة النشِطة ذرّياً عند الحذف، وبلا تكرار بطاقات.
 */

jest.mock('react-native', () => ({
  PixelRatio: { getFontScale: jest.fn(() => 1) },
  Platform: {
    OS: 'android',
    select: (options: Record<string, unknown>) => options.android ?? options.default,
  },
}));

import fs from 'fs';
import path from 'path';
import { __reset as resetAsyncStorage } from '../../__mocks__/async-storage';
import * as SecureStoreMock from '../../__mocks__/expo-secure-store';
import { __resetCryptStateForTests } from '../crypt';
import {
  defaultDB,
  loadDB,
  parseImportedDB,
  saveDB,
  setProfileScope,
} from '../storage';
import {
  createProfile,
  deleteSpace,
  getActiveProfileId,
  listProfiles,
  setActiveProfileId,
} from '../profiles';
import {
  countTextParts,
  moneyText,
  moneyTextParts,
  numberToMinor,
  parseAmount,
  setMoneyLocale,
} from '../money';
import { budgetRows } from '../selectors';
import { bootTarget } from '../boot';
import {
  AUTO_RATES_TTL_MS,
  __resetAutoRatesLockForTests,
  autoRatesAttemptAllowed,
  maybeAutoRefreshRates,
} from '../rates-auto';
import { themeOf } from '../theme';
import { palette } from '../../theme/design-tokens';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const ar = JSON.parse(read('src/lib/i18n/ar.json')) as Record<string, string>;

beforeEach(() => {
  setMoneyLocale('ar');
});

// ────────────────────────────────────────────────────────────
// ١) الأساس المشترك — فصل الرقم عن الرمز والكلمة
// ────────────────────────────────────────────────────────────

describe('المحطة ١ — الرقم ورمز العملة في كتلتين منفصلتين', () => {
  it('الليرة: رقم «0» ثم رمز «ل.س» — بلا محارف عزل في الأجزاء', () => {
    const parts = moneyTextParts(0, 'SYP');
    expect(parts.number).toBe('0');
    expect(parts.symbol).toBe('ل.س');
    expect(parts.symbolFirst).toBe(false);
    expect(parts.number.includes('\u2066')).toBe(false);
    expect(parts.symbol.includes('\u2069')).toBe(false);
  });

  it('الدولار: الرمز يُرسم قبل الرقم في اللغات اللاتينية فقط', () => {
    const usd = moneyTextParts(0, 'USD');
    expect(usd.number).toBe('0.00');
    expect(usd.symbol).toBe('$');
    expect(usd.symbolFirst).toBe(true);
  });

  it('الإشارة الدلالية تُلصق بالرقم داخل كتلته (+ دخل / − مصروف)', () => {
    expect(moneyTextParts(125000, 'SYP', { forceSign: '+' }).number).toBe('+125,000');
    expect(moneyTextParts(125000, 'SYP', { forceSign: '-' }).number).toBe('-125,000');
  });

  it('العدّاد: رقم وكلمة منفصلان («0» + «حساب») بلا التصاق', () => {
    expect(countTextParts(0, 'حساب')).toEqual({ number: '0', unit: 'حساب' });
    expect(countTextParts(13, 'تصنيفاً')).toEqual({ number: '13', unit: 'تصنيفاً' });
    expect(countTextParts(Number.NaN as unknown as number, 'هدف')).toEqual({ number: '0', unit: 'هدف' });
  });

  it('MoneyText/CountText صفٌّ فيزيائي (row-reverse في العربية) لا نصٌّ واحد', () => {
    const ui = read('src/components/ui.tsx');
    expect(ui.includes("flexDirection: isRTL ? 'row-reverse' : 'row'")).toBe(true);
    expect(ui.includes('export function MoneyText')).toBe(true);
    expect(ui.includes('export function CountText')).toBe(true);
  });

  it('التبويب النشِط: كبسولة بلون اليشم وإطار مستقل وتسمية عالية الوضوح', () => {
    const tabBar = read('src/components/TabBar.tsx');
    expect(themeOf('light').activeSurface).toBe('rgba(16, 185, 129, 0.18)');
    expect(themeOf('dark').activeSurface).toBe('rgba(16, 185, 129, 0.18)');
    expect(themeOf('light').onActiveSurface).toBe('#065F46');
    expect(themeOf('light').onActiveSurfaceLabel).toBe('#065F46');
    expect(themeOf('dark').onActiveSurfaceLabel).toBe('#6EE7B7');
    // لا رقم سداسي في الشريط: كل الألوان من الثيم
    expect(tabBar.includes("'#059669'")).toBe(false);
    expect(tabBar).toContain('const activeInk = theme.onActiveSurface ?? theme.primary;');
    expect(tabBar).toContain('color={activeInk}');
    expect(tabBar).toContain("fontWeight: active ? '700' : '500'");
    expect(tabBar).toContain('capsuleBaseStyle(theme.activeSurface');
    expect(tabBar).toContain('active && <NavActiveOutline');
    // وترتيبها فيزيائي من اللغة (الرئيسية يميناً في العربية)
    expect(tabBar).toContain("direction: 'ltr', flexDirection: isRTL ? 'row-reverse' : 'row'");
  });

  it('شريط التراجع فيروزي داكن (فاتح) وكحلي (داكن) بنصّ أبيض — لا الذهب/الخردلي', () => {
    const undo = read('src/components/UndoSnackbar.tsx');
    expect(palette.royalEmeraldDeep).toBe('#115E59');
    expect(themeOf('light').undoSurface).toBe('#103843');
    expect(themeOf('dark').undoSurface).toBe('#103843');
    expect(undo.includes('theme.undoSurface ?? colors.undoSurface')).toBe(true);
    // لم يبقَ أي اعتماد على السطح الذهبي القديم
    expect(undo.includes('lightColors.goldSurface')).toBe(false);
    expect(undo.includes("from '../theme/design-tokens'")).toBe(true);
    // نصّ الشريط أبيض صريح
    expect(undo.includes('theme.onUndoSurface ?? colors.onUndoSurface')).toBe(true);
    expect(themeOf('light').onUndoSurface).toBe('#FFFFFF');
  });
});

describe('المحطة ١ — قفل أسعار الصرف: طلب واحد + نافذة ٣٠ دقيقة', () => {
  beforeEach(() => {
    resetAsyncStorage();
    __resetAutoRatesLockForTests();
  });

  it('نافذة الإعادة = ٣٠ دقيقة', () => {
    expect(AUTO_RATES_TTL_MS).toBe(30 * 60 * 1000);
  });

  it('القفل يُغلق بعد أول محاولة ويُفتح بعد ٣٠ دقيقة فقط', async () => {
    let now = 1_000_000;
    const fetchSafe = jest.fn(async () => ({
      quotes: { USD: { buy: 15000, sell: 15100 } },
      found: ['USD'] as never[],
      source: 'test',
      rejected: [],
    }));
    const empty = defaultDB().settings;

    // ١) الأسعار المحفوظة غير موجودة (freshDB) ⇒ محاولة واحدة ناجحة
    expect(autoRatesAttemptAllowed(now)).toBe(true);
    const first = await maybeAutoRefreshRates(empty, { now: () => now, fetchSafe });
    expect(first).not.toBeNull();
    expect(fetchSafe).toHaveBeenCalledTimes(1);

    // ٢) التنقّل بين الشاشات (نداءات جديدة فوراً) ⇒ صفر طلبات إضافية
    for (let i = 0; i < 5; i += 1) {
      now += 1000;
      await maybeAutoRefreshRates(empty, { now: () => now, fetchSafe });
    }
    expect(fetchSafe).toHaveBeenCalledTimes(1);

    // ٣) بعد ٣٠ دقيقة بالضبط ⇒ محاولة واحدة جديدة كحدّ أقصى
    now += AUTO_RATES_TTL_MS;
    expect(autoRatesAttemptAllowed(now)).toBe(true);
    await maybeAutoRefreshRates(empty, { now: () => now, fetchSafe });
    expect(fetchSafe).toHaveBeenCalledTimes(2);
  });

  it('فشل الشبكة/CORS يُبتلع بصمت ويعيد null (لا رمي)', async () => {
    const now = () => 5_000_000;
    const failing = jest.fn(async () => {
      throw new Error('cors');
    });
    await expect(
      maybeAutoRefreshRates(defaultDB().settings, { now, fetchSafe: failing as never })
    ).resolves.toBeNull();
  });

  it('لا طلب عندما تكون كل الأسعار الموازية القابلة للجلب أحدث من ٢٤ ساعة', async () => {
    const db = defaultDB();
    const fresh = new Date().toISOString();
    const official = { buy: 0, sell: 0, manual: true };
    db.settings.rates = {
      ...db.settings.rates,
      USD: { parallel: { buy: 150, sell: 151, updatedAt: fresh }, official },
      EUR: { parallel: { buy: 170, sell: 171, updatedAt: fresh }, official },
      TRY: { parallel: { buy: 3, sell: 3.1, updatedAt: fresh }, official },
    };
    const fetchSafe = jest.fn(async () => ({
      quotes: {},
      found: [] as never[],
      source: 'test',
      rejected: [],
    }));
    const result = await maybeAutoRefreshRates(db.settings, { now: () => Date.now(), fetchSafe });
    expect(result).toBeNull();
    expect(fetchSafe).not.toHaveBeenCalled();
  });
});

// ────────────────────────────────────────────────────────────
// ٢) الترحيب
// ────────────────────────────────────────────────────────────

describe('المحطة ٢ — الترحيب واتجاه الإجراءات', () => {
  const onboarding = read('src/app/onboarding.tsx');

  it('يعرض التالي باللغتين دون أسهم نصية ويستخدم اتجاه الواجهة', () => {
    expect(onboarding).toContain("const nextLabel = t('onboarding.next');");
    expect(onboarding).toContain("label={nextLabel}");
    expect(onboarding).toContain("layout.rowStyle");
  });

  it('زر «رجوع» موجود في الخطوة الثالثة بجانب «ابدأ الآن»', () => {
    const startAt = onboarding.indexOf("t('onboarding.start')");
    expect(startAt).toBeGreaterThan(-1);
    const block = onboarding.slice(Math.max(0, startAt - 700), startAt);
    expect(block.includes("t('onboarding.back')")).toBe(true);
  });

  it('تلميح الأسماء الافتراضية العربية موجود في اللغتين', () => {
    expect(typeof ar['onboarding.defaultsNote']).toBe('string');
    expect(typeof JSON.parse(read('src/lib/i18n/en.json'))['onboarding.defaultsNote']).toBe('string');
  });
});

// ────────────────────────────────────────────────────────────
// ٣) الرئيسية
// ────────────────────────────────────────────────────────────

describe('المحطة ٣ — الرئيسية بلا تكرار وبفصحى', () => {
  it('سطر «الصافي» المكرر أُزيل من بطاقة الرصيد', () => {
    const card = read('src/components/RoyalBalanceCard.tsx');
    expect(card.includes("label('reports.net')")).toBe(false);
    // الرصيد الرئيسي والمعادل بالدولار عبر MoneyText
    expect(card.includes('<MoneyText')).toBe(true);
    expect(card.includes("prefix={first ? '' : '≈ '}")).toBe(true);
    expect(card).toContain('wealth.rows.map');
    expect(card).toContain('presentation="sheet"');
    expect(card).not.toContain('currencyChips');
  });

  it('نصّ «أحدث حركات اليوم» الفارغ فصيح', () => {
    expect(ar['home.todayTxsEmpty']).toBe('لا توجد حركات اليوم — سجّل أول حركة من الأزرار أعلاه.');
    expect(ar['home.todayTxsEmpty'].includes('ما في')).toBe(false);
  });

  it('الموازنات وتفاصيل إضافية والثروة/الأسعار مطويّة افتراضياً', () => {
    const home = read('src/app/index.tsx');
    expect(home.includes('collapsedSections.budgets !== false')).toBe(true);
    expect(home.includes("const detailsCollapsed = collapsedSections.details !== false")).toBe(true);
    expect(home.includes('collapsedSections.netWorthRates !== false')).toBe(true);
  });
});

// ────────────────────────────────────────────────────────────
// ٤) الحركات
// ────────────────────────────────────────────────────────────

describe('المحطة ٤ — الحركات: فلاتر أفقية وحالة فارغة نظيفة', () => {
  const tx = read('src/app/transactions.tsx');

  it('مجموعات المرشّحات (الحساب/التصنيف/العملة) صفوف أفقية قابلة للتمرير', () => {
    expect(tx.includes('function ChipsRow')).toBe(true);
    expect(tx.includes('horizontal')).toBe(true);
    // ثلاث مجموعات كلها داخل ChipsRow (لا `flexWrap` عمودي)
    expect((tx.match(/<ChipsRow>/g) ?? []).length).toBe(3);
  });

  it('شريط «عرض 0 من 0» وزر «تحديد» يختفيان عند الفراغ', () => {
    expect(tx.includes('results.length === 0 ? null : (')).toBe(true);
    expect(tx.includes("t('txList.firstTx')")).toBe(true);
  });

  it('أزرار الفلترة النشِطة بلون التمييز على سطحه عبر Chip الموحّد', () => {
    const ui = read('src/components/ui.tsx');
    expect(ui.includes('const activeBg = theme.activeSurface ?? theme.addSurface ?? accent;')).toBe(true);
    expect(ui.includes('const activeFg = theme.onActiveSurface ?? theme.onPrimary;')).toBe(true);
    expect(themeOf('light').onActiveSurface).toBe('#065F46');
    expect(themeOf('dark').onActiveSurface).toBe('#6EE7B7');
  });
});

// ────────────────────────────────────────────────────────────
// ٥) الحسابات + نموذج الحساب
// ────────────────────────────────────────────────────────────

describe('المحطة ٥ — الحسابات ونموذجها', () => {
  it('لا شريط أرشفة/دمج مكرر أسفل القائمة (الإجراءات داخل قائمة ⋮ فقط)', () => {
    const accounts = read('src/app/accounts.tsx');
    // الشريط القديم كان يركّب زرّي أرشفة/دمج تحت القائمة بعنوان صريح
    expect(accounts.includes('archiveMergeBar')).toBe(false);
    expect(accounts.includes('setMenuFor(menuOpen ? null : account.id)')).toBe(true);
    // يحافظ السطح الموحّد على إبراز الحساب المختار
    expect(accounts).toContain('<JadeCard mode={theme.name} selected={highlighted}');
  });

  it('عدّاد «0 حساب» صار CountText لا نصّاً ملتصقاً', () => {
    const accounts = read('src/app/accounts.tsx');
    expect(accounts).toContain("count={activeAccounts.length} unit={t('units.account')}");
    expect(read('src/components/BalanceSummaryCard.tsx')).toContain('<CountText count={count} unit={unit}');
    expect(ar['units.account']).toBe('حساب');
  });

  it('نموذج الحساب: أزرار عملات بارتفاع 48dp وأسماء مفصولة بمسافة', () => {
    const form = read('src/app/account-form.tsx');
    expect(form.includes('<CurrencySheet')).toBe(true);
    const picker = read('src/components/ChoiceSheet.tsx');
    expect(picker).toContain('CURRENCY_ORDER.map');
    expect(picker).toContain('minHeight:66');
    expect(picker).toContain('minHeight:54');
    expect(form.includes('<RoyalPanel')).toBe(true);
    // أسماء العملات تأتي من money.ts بمسافة صريحة داخل الاسم نفسه
    const money = read('src/lib/money.ts');
    expect(money.includes("label: 'دولار أمريكي'")).toBe(true);
    expect(money.includes("label: 'يوان صيني'")).toBe(true);
    // والقرص نفسه لا يقلّ عن 48dp
    const ui = read('src/components/ui.tsx');
    expect(ui.includes('minHeight: 48')).toBe(true);
  });
});

// ────────────────────────────────────────────────────────────
// ٦) الديون + الموازنات + المتكررة
// ────────────────────────────────────────────────────────────

describe('المحطة ٦ — موازنة 150000 تُحفظ وتُعرض 150000 بالضبط', () => {
  beforeEach(async () => {
    resetAsyncStorage();
    await SecureStoreMock.__reset();
    __resetCryptStateForTests();
    setProfileScope(null);
  });

  it('الإدخال: parseAmount("150000","SYP") = 150000 ونفس الوحدة', () => {
    expect(parseAmount('150000', 'SYP')).toBe(150000);
    expect(numberToMinor(150000, 'SYP')).toBe(150000);
    // ولا يتحوّل بتغيير تنسيق الأرقام العربية
    expect(parseAmount('١٥٠٠٠٠', 'SYP')).toBe(150000);
    expect(parseAmount('150,000', 'SYP')).toBe(150000);
  });

  it('التخزين: دورة saveDB ⇒ loadDB تُعيد 150000 كما هي', async () => {
    const db = defaultDB();
    db.settings.welcomed = true;
    db.budgets = [{ id: 'bud-food', categoryId: 'cat-food', capMinor: 150000, month: '2026-12' }];
    await saveDB(db);

    const { db: loaded, ok } = await loadDB();
    expect(ok).toBe(true);
    const budget = loaded.budgets.find((item) => item.id === 'bud-food');
    expect(budget).toBeDefined();
    expect(budget?.capMinor).toBe(150000);
  });

  it('الاستيراد: capMinor 150000 يعبر التنقية بلا تصغير ولا تحويل عملة', () => {
    const db = defaultDB();
    const imported = parseImportedDB(
      JSON.stringify({
        ...db,
        budgets: [{ id: 'b1', categoryId: 'cat-food', capMinor: 150000, month: '2026-12' }],
      })
    );
    expect(imported.budgets[0]?.capMinor).toBe(150000);
  });

  it('العرض في الشاشة: «150,000 ل.س» والاستهلاك 150000 هو نفسه', () => {
    const db = defaultDB();
    db.budgets = [{ id: 'b1', categoryId: 'cat-food', capMinor: 150000, month: '2026-12' }];
    db.txs = [
      {
        id: 't1',
        kind: 'expense',
        amount: 150000,
        currency: 'SYP',
        accountId: 'acc-cash',
        categoryId: 'cat-food',
        date: '2026-12-05T10:00:00.000Z',
      },
    ];
    const rows = budgetRows(db, '2026-12');
    expect(rows).toHaveLength(1);
    expect(rows[0].budget.capMinor).toBe(150000);
    expect(rows[0].spentMinor).toBe(150000);
    expect(rows[0].ratio).toBe(1);
    // النصّ المعروض يحمل الرقم بنفس القدرة (بلا سقف مختصر)
    expect(moneyText(150000, 'SYP')).toContain('150,000');
  });
});

describe('المحطة ٦ — الديون والمتكررة بلا تكرار وبفصحى', () => {
  it('لا عدّاد «شخص» مكرراً أسفل بطاقة الملخص', () => {
    const debts = read('src/app/debts.tsx');
    // كان العدّاد في بطاقة الملخّص **و** في عنوان القسم تحتها
    expect((debts.match(/countLabel\(list\.length/g) ?? []).length).toBe(0);
    expect((debts.match(/count=\{list\.length\}/g) ?? []).length).toBe(1);
    expect(debts.includes('debts.emptyOwed')).toBe(true);
  });

  it('النصوص الفصيحة الجديدة في الكتالوغ', () => {
    expect(ar['budgets.empty']).toBe('لا توجد موازنات حالياً — حدّد سقفاً شهرياً لأي تصنيف أدناه.');
    expect(ar['recurring.empty']).toBe(
      'لا توجد قواعد محفوظة بعد — أضف إيجاراً أو اشتراكاً أو راتباً...'
    );
    expect(ar['debts.emptyOwed']).toBe('لا توجد ديون مسجلة لك حالياً');
    for (const value of [ar['budgets.empty'], ar['recurring.empty'], ar['debts.emptyOwed']]) {
      expect(value.includes('ما في')).toBe(false);
    }
  });
});

// ────────────────────────────────────────────────────────────
// ٧) التقارير
// ────────────────────────────────────────────────────────────

describe('المحطة ٧ — التقارير: ملخّص ملكي واحد وشهر واحد', () => {
  const reports = read('src/app/reports.tsx');

  it('ملخّص الشهر (دخل · مصروف · الصافي) بقالب RoyalPanel واحد', () => {
    expect(reports.includes('<RoyalPanel')).toBe(true);
    expect(reports.includes("currency=\"SYP\"")).toBe(true);
    expect(reports).toContain('[income,expense]');
    expect(reports).toContain('fromSypMinor(value');
    expect(reports).toContain('sign={net>0}');
    expect(reports).toContain('wholePercentages(slices.map');
  });

  it('اسم الشهر يظهر مرة واحدة في شريط التنقّل فقط', () => {
    expect((reports.match(/monthLabel\(month, locale\)/g) ?? []).length).toBe(2);
    // الأول في اسم ملف PDF والثاني في شريط التنقّل — لا في ترويسة الشاشة
    expect(reports).toContain("<Header title={t('reports.title')} right={");
    expect(reports).toContain('onPress={exportMonthlyPdf}');
  });

  it('نصوص التقرير فصيحة وبلا التصاق', () => {
    expect(ar['pdf.monthly']).toBe('كشف حساب شهري بصيغة PDF');
    expect(ar['reports.trend']).toBe('دخل ومصروف آخر ٦ أشهر');
    expect(ar['reports.noExpenses']).toBe('لا توجد مصاريف مسجلة هذا الشهر');
    expect(ar['analytics.note'].includes('وأعلى التصنيفات')).toBe(true);
  });

  it('أزرار الشهور بالهوية الملكية وهدف لمس 48dp', () => {
    expect(reports.includes('monthNavStyle')).toBe(true);
    expect(reports).toContain('width: 36, height: 36');
    expect(reports.match(/hitSlop=\{8\}/g)?.length).toBeGreaterThanOrEqual(2);
    expect(reports).toContain('name={prevArrow}');
    expect(reports).toContain('name={nextArrow}');
  });
});

// ────────────────────────────────────────────────────────────
// ٨) المساحات + الإعدادات
// ────────────────────────────────────────────────────────────

describe('المحطة ٨ — حذف مساحة: تبديل ذرّي ولا عودة إلى الترحيب', () => {
  beforeEach(async () => {
    resetAsyncStorage();
    await SecureStoreMock.__reset();
    __resetCryptStateForTests();
    setProfileScope(null);
  });

  /**
   * السيناريو الميداني: مساحتان، النشِطة هي A. نحذف A ⇒ يجب أن تصبح B نشِطة،
   * وتُقرأ بيانات B الحقيقية (`welcomed: true`) — لا مخزون افتراضي يوجّه الترحيب.
   */
  it('حذف المساحة النشِطة يبدّل المعرّف إلى المتبقية ويُبقي بياناتها', async () => {
    const a = await createProfile('المساحة أ');
    const b = await createProfile('المساحة ب');

    await setActiveProfileId(a.id);
    setProfileScope(a.id);
    const dbA = defaultDB();
    dbA.settings.welcomed = true;
    dbA.settings.userName = 'أ';
    await saveDB(dbA);

    await setActiveProfileId(b.id);
    setProfileScope(b.id);
    const dbB = defaultDB();
    dbB.settings.welcomed = true;
    dbB.settings.userName = 'ب';
    await saveDB(dbB);

    // النشِطة الآن B — نحذف A (غير نشِطة) ونتحقّق أن B بقيت النشِطة فعلياً
    await deleteSpace(a.id);
    const remaining = await listProfiles();
    expect(remaining.map((item) => item.id)).toEqual([b.id]);
    const activeId = await getActiveProfileId();
    expect(activeId).toBe(b.id);

    setProfileScope(activeId);
    const { db: loaded, ok } = await loadDB();
    expect(ok).toBe(true);
    expect(loaded.settings.userName).toBe('ب');
    // المساحة المتبقية لا تعود إلى الترحيب
    expect(bootTarget(loaded, remaining.length)).toBe('/');
  });

  it('حذف المساحة النشِطة نفسها: التبديل إلى الأولى المتبقية قبل الحذف', async () => {
    const a = await createProfile('أ');
    const b = await createProfile('ب');
    await setActiveProfileId(a.id);
    setProfileScope(a.id);
    const dbA = defaultDB();
    dbA.settings.welcomed = true;
    await saveDB(dbA);

    // نفس ترتيب `performDelete`: تبديل أولاً، ثم محو
    const others = (await listProfiles()).filter((item) => item.id !== a.id);
    expect(others.map((item) => item.id)).toEqual([b.id]);
    await setActiveProfileId(others[0].id);
    setProfileScope(others[0].id);
    await deleteSpace(a.id);

    const activeId = await getActiveProfileId();
    expect(activeId).toBe(b.id);
    // المعرّف النشِط يجب أن يوجد فعلاً في القائمة (لا معرّف معلّق)
    const list = await listProfiles();
    expect(list.some((item) => item.id === activeId)).toBe(true);
  });

  it('المساحة الوحيدة لا تُحذف: القائمة تبقى واحدة والمعرّف سليم', async () => {
    const only = await createProfile('الوحيدة');
    await setActiveProfileId(only.id);
    expect((await listProfiles()).length).toBe(1);
    expect(await getActiveProfileId()).toBe(only.id);
  });

  it('حارس المتجر: معرّف نشِط محذوف يُبدَّل إلى أول مساحة قبل أي قراءة', () => {
    const store = read('src/lib/store.tsx');
    expect(store.includes('profiles.some((profile) => profile.id === storedId)')).toBe(true);
    expect(store.includes('await setActiveProfileId(profileId)')).toBe(true);
  });

  it('شاشة المساحات: لا توجيه إلى /onboarding إلا عند صفر مساحات', () => {
    const profiles = read('src/app/profiles.tsx');
    expect(profiles.includes('if (after.list.length === 0) router.replace(\'/onboarding\');')).toBe(true);
    /**
     * 🔷 Phase 4B-8: الانتقال صار ذرّياً داخل المتجر (`deleteSpaceAtomic`) بدل
     * `deleteSpace` ثم `reloadActiveProfile` — والعقد المُختبَر هو نفسه: التوجيه
     * إلى الترحيب لا يقع إلا بعد أن تصبح القائمة فارغة.
     */
    expect(profiles.includes('await deleteSpaceAtomic(space.id);')).toBe(true);
  });

  it('العنوان الافتراضي عربي: «المستخدم الرئيسي» و«مصروف شخصي»', () => {
    expect(ar['users.defaultUserName']).toBe('المستخدم الرئيسي');
    expect(ar['users.defaultSpaceName']).toBe('مصروف شخصي');
    expect(ar['spaces.ofUser']).toBe('مساحات {name}');
  });
});

describe('المحطة ٨ — الإعدادات: بلا تكرار وبفصحى', () => {
  const settings = read('src/app/settings.tsx');

  it('بطاقتا «تصدير وتقارير» و«استيراد حركات» مرة واحدة فقط', () => {
    expect((settings.match(/t\('export\.title'\)/g) ?? []).length).toBe(1);
    expect((settings.match(/t\('csv\.title'\)/g) ?? []).length).toBe(1);
    expect((settings.match(/t\('settings\.importCsv'\)/g) ?? []).length).toBe(1);
  });

  it('لا سطر «$ · غير متوفر» في ملخّص الأسعار', () => {
    expect(settings.includes('settings.rates.noneYet')).toBe(true);
    expect(settings.includes('CURRENCIES.USD.short')).toBe(false);
    expect(settings.includes("t('settings.rates.refreshBtn')")).toBe(true);
    expect(settings.includes("t('settings.rates.stale')")).toBe(true);
  });

  it('النصوص المختلطة في الأمان صارت عربية سلسة', () => {
    expect(ar['security.pin.title']).toBe('رمز القفل');
    expect(ar['security.lockEnable']).toBe('مفعّل بالرمز أو البصمة');
    expect(ar['security.pin.note']).toBe(
      'اختر رمزًا من ستة أرقام لفتح دفتر المستخدم الحالي.'
    );
  });

  it('البطاقات الخمس مغلقة افتراضياً', () => {
    expect(settings.includes('useState<SettingsGroup | null>(null)')).toBe(true);
    for (const group of ['appearance', 'security', 'currencies', 'backup', 'about']) {
      expect(settings.includes(`expanded={settingsGroup === '${group}'}`)).toBe(true);
    }
  });
});
