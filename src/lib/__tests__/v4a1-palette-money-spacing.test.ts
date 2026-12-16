/**
 * 🔷 v4.0.0 / Phase 4A-1 — عقود لوحة الألوان البنكية وتنسيق العملة والتباعد العربي.
 *
 * هذا الملف بوابة انحدار (regression gate) لكل ما أُصلح في 4A-1:
 *  ١) زر الإضافة الموحّد: الزمردي الملكي في الوضعين + تباينه (WCAG AA).
 *  ٢) `moneyText`: صيغة عرض واحدة للمبلغ، اتجاه صحيح، رمز مرة واحدة، إخفاء بلا رمز.
 *  ٣) `formatMoney`: عقد البيانات/التصدير لم يتغيّر (CSV/PDF).
 *  ٤) كتالوغ الترجمة: تطابق المفاتيح، لا BOM، لا مسافات مكرّرة، ولا التصاق
 *     بين الرقم والكلمة العربية في العدّادات.
 *  ٥) الشاشات: كل زر إضافة يستعمل المكوّن الموحّد، والأرصدة محايدة اللون.
 */
jest.mock('react-native', () => ({
  PixelRatio: { getFontScale: jest.fn(() => 1) },
  Platform: { OS: 'android', select: (options: Record<string, unknown>) => options.android ?? options.default },
}));

import fs from 'fs';
import path from 'path';
import { AA, colors, contrastRatio, lightColors } from '../../theme/design-tokens';
import { themeOf } from '../theme';
import {
  formatMoney,
  moneyParts,
  moneyText,
  setMoneyLocale,
} from '../money';
import type { Currency } from '../types';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** حدود العزل التي يستهلكها `moneyText` (LRI…PDI) */
const LRI = '\u2066';
const PDI = '\u2069';
/** المحتوى المنطقي بين العزلين */
const inner = (text: string): string =>
  text.startsWith(LRI) && text.endsWith(PDI) ? text.slice(1, -1) : text;

beforeEach(() => {
  setMoneyLocale('ar');
});

// ────────────────────────────────────────────────────────────
// ١) لوحة الألوان: زر الإضافة الموحّد
// ────────────────────────────────────────────────────────────

describe('زر الإضافة الموحّد — Deep Teal / Royal Sapphire', () => {
  it('الرموز موجودة في المخططين ومنسوخة في الثيم', () => {
    for (const scheme of [colors, lightColors] as unknown as Record<string, string>[]) {
      expect(typeof scheme.addSurface).toBe('string');
      expect(typeof scheme.onAddSurface).toBe('string');
      expect(typeof scheme.addBorder).toBe('string');
    }
    expect({
      light: [themeOf('light').addSurface, themeOf('light').onAddSurface, themeOf('light').addBorder],
      dark: [themeOf('dark').addSurface, themeOf('dark').onAddSurface, themeOf('dark').addBorder],
    }).toEqual({
      light: [lightColors.addSurface, lightColors.onAddSurface, lightColors.addBorder],
      dark: [colors.addSurface, colors.onAddSurface, colors.addBorder],
    });
  });

  it('تباين نص الزر يحقق حد 3:1 لعنصر التحكّم في الوضعين (الهوية المعتمدة)', () => {
    const lightRatio = contrastRatio(lightColors.onAddSurface, lightColors.addSurface);
    const darkRatio = contrastRatio(colors.onAddSurface, colors.addSurface);
    expect(lightRatio).toBeGreaterThanOrEqual(AA['non-text']);
    expect(darkRatio).toBeGreaterThanOrEqual(AA['non-text']);
    expect(Number(lightRatio.toFixed(2))).toBe(3.74);
    expect(Number(darkRatio.toFixed(2))).toBe(3.68);
  });

  it('إطار الزر يمرّ 3:1 على سطحه (حدّ عنصر تحكّم)', () => {
    expect(contrastRatio(lightColors.addBorder, lightColors.addSurface)).toBeGreaterThanOrEqual(
      AA['non-text']
    );
    expect(lightColors.addBorder).toBe('#CCFBF1');
    expect(colors.addBorder).toBe('#DBEAFE');
    expect(contrastRatio(colors.addBorder, colors.addSurface)).toBeGreaterThanOrEqual(AA['non-text']);
  });

  it('سطح الزر فيروزي في الفاتح وياقوتي في الداكن (ليس ذهباً ولا أسود)', () => {
    // v3.9.3: أساسي الداكن أزرق Sapphire، والزر يأخذ نفس العائلة
    expect(themeOf('dark').primary).toBe(colors.primary);
    expect(themeOf('dark').primary).toBe('#3B82F6');
    expect(themeOf('dark').addSurface).toBe('#3B82F6');
    expect(themeOf('dark').addSurface).not.toBe(colors.gold);
    expect(themeOf('light').addSurface).toBe(lightColors.primary);
    expect(themeOf('light').addSurface).toBe('#0D9488');
    expect(themeOf('light').addSurface).not.toBe(lightColors.gold);
  });
});

// ────────────────────────────────────────────────────────────
// ٢) moneyText — اتجاه العملة ورمز واحد
// ────────────────────────────────────────────────────────────

describe('moneyText — صيغة العرض الاتجاهية', () => {
  it('عربي/ليرة: الرقم أولاً ثم مسافة صريحة ثم الرمز («0 ل.س» لا «ل.س 0»)', () => {
    const text = moneyText(0, 'SYP');
    // الكتلة كاملة معزولة LTR فلا يعيد bidi ترتيبها داخل سطر عربي
    expect([text.startsWith(LRI), text.endsWith(PDI)]).toEqual([true, true]);
    // 🔷 4A-4: الترتيب البصري مكتوب في النصّ نفسه — لا اعتماد على قلب bidi
    expect(inner(text)).toBe('0 ل.س');
    expect(moneyText(125000, 'SYP')).toBe(`${LRI}125,000 ل.س${PDI}`);
  });

  it('عربي/دولار: الرمز قبل الرقم بلا مسافة («$0.00») ومع «≈» تبقى ملتصقة', () => {
    expect(inner(moneyText(0, 'USD'))).toBe('$0.00');
    expect(inner(moneyText(0, 'USD', { prefix: '≈ ' }))).toBe('≈ $0.00');
    expect(inner(moneyText(125000, 'USD'))).toBe('$1,250.00');
  });

  it('إنجليزي: كود العملة بعد الرقم بمسافة («0.00 SYP»)', () => {
    expect(inner(moneyText(0, 'SYP', { locale: 'en' }))).toBe('0 SYP');
    expect(inner(moneyText(125000, 'USD', { locale: 'en' }))).toBe('$1,250.00');
    expect(inner(moneyText(0, 'TRY', { locale: 'en' }))).toBe('0.00 TRY');
  });

  it('الرمز يظهر مرة واحدة فقط في كل حبّة (لا «ل.س ل.س 0»)', () => {
    const cases: [number, Currency][] = [
      [0, 'SYP'],
      [125000, 'SYP'],
      [0, 'USD'],
      [999, 'EUR'],
      [123456, 'TRY'],
      [5, 'CNY'],
    ];
    for (const [minor, currency] of cases) {
      const text = moneyText(minor, currency);
      const symbol = moneyParts(minor, currency).symbol;
      const occurrences = text.split(symbol).length - 1;
      expect({ currency, occurrences }).toEqual({ currency, occurrences: 1 });
    }
  });

  it('وضع الإخفاء لا يحمل رمز عملة ولا رقماً', () => {
    expect(moneyText(125000, 'SYP', { hidden: true })).toBe('••••');
    expect(moneyText(125000, 'USD', { hidden: true })).toBe('••••');
  });

  it('إشارة الحركة تُلصق بالرقم داخل العزل (+ دخل / − مصروف)', () => {
    expect(inner(moneyText(125000, 'SYP', { forceSign: '+' }))).toBe('+125,000 ل.س');
    expect(inner(moneyText(125000, 'SYP', { forceSign: '-' }))).toBe('-125,000 ل.س');
    expect(inner(moneyText(125000, 'USD', { forceSign: '-' }))).toBe('-$1,250.00');
    expect(inner(moneyText(125000, 'USD', { forceSign: '+' }))).toBe('+$1,250.00');
  });

  it('القيمة السالبة تُبقي إشارتها ولا تتضاعف', () => {
    expect(inner(moneyText(-125000, 'SYP'))).toBe('-125,000 ل.س');
    expect(inner(moneyText(-125000, 'USD'))).toBe('-$1,250.00');
    expect(inner(moneyText(-125000, 'USD', { forceSign: '-' }))).toBe('-$1,250.00');
  });

  it('لا سباق لغة: الوسيط locale يتجاوز المتغيّر العام', () => {
    setMoneyLocale('ar');
    expect(inner(moneyText(0, 'SYP', { locale: 'en' }))).toBe('0 SYP');
    setMoneyLocale('en');
    expect(inner(moneyText(0, 'SYP'))).toBe('0 SYP');
    expect(inner(moneyText(0, 'SYP', { locale: 'ar' }))).toBe('0 ل.س');
  });
});

// ────────────────────────────────────────────────────────────
// ٣) formatMoney — عقد البيانات/التصدير لم يتغيّر
// ────────────────────────────────────────────────────────────

describe('formatMoney — العقد الخام لملفات CSV/PDF', () => {
  it('النصّ الخام بلا محارف عزل (لا تتسرّب إلى ملف منسّق)', () => {
    const raw = formatMoney(125000, 'USD');
    expect(raw).toBe('1,250.00 $');
    expect(raw.includes(LRI)).toBe(false);
    expect(raw.includes(PDI)).toBe(false);
    expect(formatMoney(0, 'SYP')).toBe('0 ل.س');
    expect(formatMoney(500, 'USD', { sign: true })).toBe('+5.00 $');
    expect(formatMoney(1500, 'SYP', { hidden: true })).toBe('••••');
  });

  it('moneyParts هو الأساس الوحيد: body + symbol يطابقان formatMoney', () => {
    const parts = moneyParts(125000, 'USD');
    expect(`${parts.body} ${parts.symbol}`).toBe(formatMoney(125000, 'USD'));
  });
});

// ────────────────────────────────────────────────────────────
// ٤) كتالوغ الترجمة — تطابق ونظافة وتباعد
// ────────────────────────────────────────────────────────────

describe('كتالوغ ar.json / en.json', () => {
  const dir = path.join(ROOT, 'src', 'lib', 'i18n');
  const arRaw = read('src/lib/i18n/ar.json');
  const enRaw = read('src/lib/i18n/en.json');
  const ar = JSON.parse(arRaw) as Record<string, string>;
  const en = JSON.parse(enRaw) as Record<string, string>;

  it('المفاتيح متطابقة 100% بلا زيادة ولا نقصان', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ar).sort());
  });

  it('ملفان بلا UTF-8 BOM وبلا محارف استبدال', () => {
    for (const raw of [arRaw, enRaw]) {
      expect([raw.charCodeAt(0), raw.includes('\uFFFD')]).toEqual([0x7b, false]); // '{'
    }
  });

  it('لا مسافات مزدوجة ولا أطراف ولا محارف غير مرئية (ZWJ/BOM داخلي)', () => {
    const offenders: string[] = [];
    for (const [locale, catalog] of [['ar', ar], ['en', en]] as const) {
      for (const [key, value] of Object.entries(catalog)) {
        if (/ {2,}/.test(value) && !/\{/.test(value)) offenders.push(`${locale}:${key} double-space`);
        if (value !== value.trim()) offenders.push(`${locale}:${key} trimmed`);
        if (/[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(value)) {
          offenders.push(`${locale}:${key} invisible-mark`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('العدّادات: لا التصاق بين {n} والكلمة العربية (0 حساب · 1 مساحة · 0 هدف · 0 حركة)', () => {
    const counterKeys = Object.keys(ar).filter((key) => /\{n\}/.test(ar[key]));
    expect(counterKeys.length).toBeGreaterThan(15);
    // لا حرف/رقم مباشرة قبل {n} ولا بعده: المسافة (أو ترقيم) فاصل إلزامي
    const glued = counterKeys.filter(
      (key) => /[\u0600-\u06FF0-9A-Za-z]\{n\}|\{n\}[\u0600-\u06FF0-9A-Za-z]/.test(ar[key])
    );
    expect(glued).toEqual([]);
    // العدّادات الصريحة: {n} أولاً ثم مسافة ثم الكلمة
    expect(ar['accounts.count']).toBe('{n} حساب');
    expect(ar['accounts.txs']).toBe('{n} حركة');
    expect(ar['home.accountsCount']).toBe('{n} حساب');
    expect(ar['savings.count']).toBe('{n} هدف');
    // وعدّاد داخل جملة: مسافة قبله وبعده
    expect(ar['debts.inDays']).toBe('بعد {n} يوم');
    expect(ar['tx.loadedCount']).toBe('عرض {n} من {total}');
  });

  it('لا التصاق بين حرف عربي ورقم/حرف لاتيني في أي نصّ', () => {
    /**
     * «حرف عربي» هنا = الحروف فقط (0621–063A، 0641–064A، 0671–06D3)،
     * لا الترقيم العربي (U+060C الفاصلة، U+061B الفاصلة المنقوطة، U+061F علامة
     * الاستفهام) — الترقيم فاصل مشروع بجانب الأرقام والكلمات اللاتينية.
     */
    const AR_LETTER = '\\u0621-\\u063A\\u0641-\\u064A\\u0671-\\u06D3';
    const glued = new RegExp(`[${AR_LETTER}][0-9A-Za-z]|[0-9A-Za-z][${AR_LETTER}]`);
    const bad: string[] = [];
    for (const [key, value] of Object.entries(ar)) {
      if (glued.test(value)) bad.push(key);
    }
    expect(bad).toEqual([]);
  });

  it('لا كلمة عربية ملتصقة بجارتها (كلمات طويلة بلا مسافات)', () => {
    // أي تسلسل عربي أطول من ١٤ حرفاً بلا مسافة = التصاق مرجَّح (أطول كلمة عربية شائعة ~١٢)
    const glued = Object.entries(ar).filter(([, value]) => /[\u0600-\u06FF]{15,}/.test(value));
    expect(glued.map(([key]) => key)).toEqual([]);
  });
});

// ────────────────────────────────────────────────────────────
// ٥) الشاشات — مصدر واحد لزر الإضافة والأرقام المحايدة
// ────────────────────────────────────────────────────────────

describe('الشاشات تستهلك المصدر الموحّد', () => {
  it('كل شاشة فيها زر إضافة تستعمل المكوّن الموحّد', () => {
    /**
     * 🔷 v4.0.0 / Phase 4A-4: شاشة الحسابات صارت فيها **إضافة واحدة** فقط —
     * زر `＋ إضافة حساب` الزمردي السفلي (قرار «اكتفِ بزر واحد نظيف»)، وأُزيل
     * زر `+` الدائري من الترويسة. الشاشتان الأخريان على `AddButton` كما هما.
     */
    expect(read('src/app/accounts.tsx').includes('<AddButton')).toBe(false);
    expect(read('src/app/accounts.tsx').includes('variant="emerald"')).toBe(true);
    for (const file of ['src/app/debts.tsx', 'src/app/savings.tsx']) {
      const source = read(file);
      expect({ file, hasAddButton: source.includes('<AddButton') }).toEqual({
        file,
        hasAddButton: true,
      });
    }
    for (const file of ['src/app/accounts.tsx', 'src/app/debts.tsx', 'src/app/savings.tsx']) {
      // زر "+" الدائري القديم بمتغيّر الثيم (أسود/ذهبي حسب الوضع) اختفى
      expect({ file, legacyPlus: />\+<\/Text>/.test(read(file)) }).toEqual({ file, legacyPlus: false });
    }
  });

  it('أزرار الإضافة السفلية صارت زمردية موحّدة (لا soft)', () => {
    // 🔷 v4.0.0 / Phase 4A-2: زر الإضافة السفلي لشاشة المدخرات انتقل إلى المكوّن
    // المشترك `SavingsSection` (صار قسم «المدخرات والأهداف» داخل الحسابات أيضاً)،
    // فنتحقّق من المكوّن المشترك نفسه — لا من الشاشة الاحتياطية `/savings`.
    for (const file of ['src/app/accounts.tsx', 'src/app/debts.tsx', 'src/components/SavingsSection.tsx']) {
      const source = read(file);
      expect({ file, emerald: source.includes('variant="emerald"') }).toEqual({ file, emerald: true });
    }
  });

  it('الأرصدة والإجماليات محايدة: لا أخضر/أحمر على رصيد حساب أو إجمالي شهر', () => {
    const accounts = read('src/app/accounts.tsx');
    expect(accounts.includes('balance < 0 ? theme.expense : theme.text')).toBe(false);
    const home = read('src/app/index.tsx');
    // بطاقة ملخّص الشهر: الأرقام بلون النصّ المحايد لا بلون الدخل/المصروف
    expect(home.includes("color: theme.income, fontWeight: '900', fontSize: 15")).toBe(false);
    expect(home.includes("color: theme.expense, fontWeight: '900', fontSize: 15")).toBe(false);
  });

  it('لا مربعات زرقاء فاقعة: لا لون #0EA5E9 في أي شاشة أو مكوّن', () => {
    const walk = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const abs = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === '__tests__') continue;
          out.push(...walk(abs));
        } else if (/\.tsx?$/.test(entry.name)) out.push(abs);
      }
      return out;
    };
    const files = walk(path.join(ROOT, 'src'));
    const offenders = files.filter((file) => fs.readFileSync(file, 'utf8').includes('#0EA5E9'));
    expect(offenders.map((file) => path.relative(ROOT, file))).toEqual([]);
  });
});
