/**
 * 🔷 v4.0.0 / Phase 4A-4 — بوابة انحدار «دستور التصميم الموحّد + RTL».
 *
 * تحرس بنود المرحلة السبعة:
 *  ١) الهوية اللونية المعتمدة في ٤٫٥٫٠ وتباين الأسطح بعد مزج الشفافية.
 *  ٢) ترتيب العملة «الرقم أولاً ثم مسافة صريحة ثم الرمز» + عدّاد عربي موحّد.
 *  ٣) قالب البطاقات الملكية الموحّد (حساب/ديون/مدخرات) وقائمة `⋮`.
 *  ٤) الإعدادات: أكورديون داخلي فعلّي، والجميع مغلق افتراضياً، وبلا إصدار مكرّر.
 *  ٥) الترحيب والمساحات: عناوين موسّطة، فصحى، أسماء افتراضية عربية، وإخفاء SAF على الويب.
 *  ٦) الرئيسية/الحركات/التقارير: طيّ الأقسام، الفلاتر الزمردية، الحالة الفارغة، وأسهم الشهور.
 *  ٧) الكتالوغ: مفاتيح جديدة في اللغتين، ولا «السوق السودا» في أي نصّ.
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
import { AA, actionTiles, sectionBadges, warmDebt, colors, contrastRatio, lightColors, palette } from '../../theme/design-tokens';
import { themeOf } from '../theme';
import { countLabel, formatMoney, moneyText, setMoneyLocale } from '../money';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const LRI = '\u2066';
const PDI = '\u2069';
const inner = (text: string): string =>
  text.startsWith(LRI) && text.endsWith(PDI) ? text.slice(1, -1) : text;

const ar = JSON.parse(read('src/lib/i18n/ar.json')) as Record<string, string>;
const en = JSON.parse(read('src/lib/i18n/en.json')) as Record<string, string>;

beforeEach(() => {
  setMoneyLocale('ar');
});

// ────────────────────────────────────────────────────────────
// ١) اللون الزمردي الموحّد
// ────────────────────────────────────────────────────────────

describe('الحبر واليشم في المظهرين', () => {
  it('الأسطح الداكنة وحدودها الشفافة', () => {
    const dark = themeOf('dark');
    expect([colors.bg, colors.card, colors.modal, colors.cardElevated, colors.cardAlt, colors.border, colors.text, colors.muted]).toEqual([
      '#0D1715', '#0D1F1A', '#0D1F1A', '#0D1F1A', '#122923', 'rgba(52, 211, 153, 0.16)', '#F0F5F9', '#BDD1C9',
    ]);
    expect([dark.bg, dark.card, dark.cardAlt, dark.border, dark.text, dark.muted]).toEqual([
      '#0D1715', '#0D1F1A', '#122923', 'rgba(52, 211, 153, 0.16)', '#F0F5F9', '#BDD1C9',
    ]);
  });

  it('الأسطح الفاتحة وحدودها الشفافة', () => {
    expect([lightColors.bg, lightColors.card, lightColors.border, lightColors.text, lightColors.muted]).toEqual([
      '#F4F7F5', '#FFFFFF', 'rgba(16, 185, 129, 0.22)', '#122235', '#4E6173',
    ]);
    const light = themeOf('light');
    expect([light.bg, light.card, light.border, light.text, light.muted]).toEqual([
      '#F4F7F5', '#FFFFFF', 'rgba(16, 185, 129, 0.22)', '#122235', '#4E6173',
    ]);
  });

  it('الأساسي والتمييز والكبسولة النشِطة كما اعتمدها المالك حرفياً', () => {
    expect(palette.royalEmerald).toBe('#0D9488');
    expect(palette.royalEmeraldDark).toBe('#0F766E');
    expect(palette.royalSapphire).toBe('#3B82F6');
    expect(palette.royalSapphireLink).toBe('#60A5FA');
    // primary / link
    expect(themeOf('light').primary).toBe('#09675E');
    expect(themeOf('dark').primary).toBe('#80D6C6');
    expect(lightColors.link).toBe('#09675E');
    expect(colors.link).toBe('#80D6C6');
    // زر الإضافة
    expect(colors.addSurface).toBe('rgba(16, 185, 129, 0.20)');
    expect(lightColors.addSurface).toBe('rgba(16, 185, 129, 0.16)');
    expect(themeOf('dark').addSurface).toBe('rgba(16, 185, 129, 0.20)');
    expect(themeOf('light').addSurface).toBe('rgba(16, 185, 129, 0.16)');
    expect(themeOf('light').onAddSurface).toBe('#065F46');
    // كبسولة التبويب النشِط
    expect(lightColors.activeSurface).toBe('rgba(16, 185, 129, 0.18)');
    expect(colors.activeSurface).toBe('rgba(16, 185, 129, 0.18)');
    expect(themeOf('light').activeSurface).toBe('rgba(16, 185, 129, 0.18)');
    expect(themeOf('dark').activeSurface).toBe('rgba(16, 185, 129, 0.18)');
    expect(themeOf('light').onActiveSurface).toBe('#065F46');
    expect(themeOf('dark').onActiveSurface).toBe('#6EE7B7');
    expect(themeOf('light').onActiveSurfaceLabel).toBe('#065F46');
  });

  it('تحقّق تباين النص فوق الخلفيات المركّبة في المظهرين', () => {
    for (const name of ['light', 'dark'] as const) {
      const c = name === 'light' ? lightColors : colors;
      const warm = warmDebt[name];
      for (const base of [c.bg, c.card, c.cardAlt, c.modal]) {
        expect(contrastRatio(c.onAddSurface, c.addSurface, base)).toBeGreaterThanOrEqual(AA.normal);
        expect(contrastRatio(c.onActiveSurface, c.activeSurface, base)).toBeGreaterThanOrEqual(AA.normal);
        expect(contrastRatio(c.muted, base)).toBeGreaterThanOrEqual(AA.normal);
        expect(contrastRatio(warm.ink, warm.fill, base)).toBeGreaterThanOrEqual(AA.normal);
      }
      for (const tile of Object.values(actionTiles)) {
        expect(contrastRatio(tile[name], tile.fill, c.card)).toBeGreaterThanOrEqual(AA.normal);
      }
      for (const [light, dark, fill] of Object.values(sectionBadges)) {
        expect(contrastRatio(name === 'dark' ? dark : light, fill, c.card)).toBeGreaterThanOrEqual(AA.normal);
      }
    }
    expect(contrastRatio('#FFFFFF', '#0D9488')).toBeGreaterThanOrEqual(AA['non-text']);
    expect(Number(contrastRatio('#FFFFFF', '#0D9488').toFixed(2))).toBe(3.74);
    expect(contrastRatio('#FFFFFF', '#3B82F6')).toBeGreaterThanOrEqual(AA['non-text']);
    expect(Number(contrastRatio('#FFFFFF', '#3B82F6').toFixed(2))).toBe(3.68);
    expect(Number(contrastRatio('#115E59', '#CCFBF1').toFixed(2))).toBe(6.73);
    expect(contrastRatio(lightColors.onAddSurface, lightColors.addSurface, lightColors.bg)).toBeGreaterThanOrEqual(AA.normal);
    expect(colors.addBorder).toBe('#34D399');
    expect(contrastRatio(colors.onAddSurface, colors.addSurface, colors.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.addBorder, colors.card)).toBeGreaterThanOrEqual(AA['non-text']);
  });

  it('بطاقة الرصيد: حبر ثابت في السطحين وقيم توافق لكل وضع كما اعتمدها المالك', () => {
    expect(lightColors.balanceGradient).toEqual(['#083327', '#0E5640', '#126B50']);
    expect(lightColors.balanceBorder).toBe('rgba(52, 211, 153, 0.35)');
    expect(lightColors.onBalance).toBe('#FFFFFF');
    expect(colors.balanceGradient).toEqual(['#083327', '#0E5640', '#126B50']);
    expect(colors.balanceBorder).toBe('rgba(52, 211, 153, 0.35)');
    expect(colors.onBalance).toBe('#FFFFFF');
    // أبيض على #115e59 = 7.58 (AA)، وعلى #0d9488 = 3.74 (نص كبير فقط — موثّق)
    expect(Number(contrastRatio('#FFFFFF', '#115E59').toFixed(2))).toBe(7.58);
  });

  it('لا أخضر ليلي محرَّم ولا رمادي للتبويب النشِط', () => {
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
    const offenders = files.filter((file) => {
      const source = fs.readFileSync(file, 'utf8');
      return source.includes('#0B3B2B') || source.includes('#052E22');
    });
    expect(offenders.map((file) => path.relative(ROOT, file))).toEqual([]);
    // التبويب/القرص النشِط لا يستعمل `theme.card` (رمادي/أبيض) كخلفية تفعيل
    const ui = read('src/components/ui.tsx');
    expect(ui.includes("backgroundColor: active ? theme.card : 'transparent'")).toBe(false);
    expect(ui.includes('activeSurface')).toBe(true);
  });
});

// ────────────────────────────────────────────────────────────
// ٢) تنسيق العملة والعدّادات
// ────────────────────────────────────────────────────────────

describe('moneyText — الرقم أولاً ثم مسافة صريحة ثم الرمز', () => {
  it('الليرة: «0 ل.س» و«+0 ل.س» و«1,250 ل.س»', () => {
    expect(inner(moneyText(0, 'SYP'))).toBe('0\u00A0ل.س');
    expect(inner(moneyText(0, 'SYP', { forceSign: '+' }))).toBe('+0\u00A0ل.س');
    expect(inner(moneyText(125000, 'SYP'))).toBe('125,000\u00A0ل.س');
    expect(inner(moneyText(125000, 'SYP', { forceSign: '-' }))).toBe('-125,000\u00A0ل.س');
  });

  it('الكتابة نفسها بترتيبها البصري — بلا اعتماد على قلب bidi', () => {
    const text = moneyText(0, 'SYP');
    expect(text.indexOf('0')).toBeLessThan(text.indexOf('ل.س'));
    // مسافة صريحة بين الرقم والرمز
    expect(inner(text)).toBe('0\u00A0ل.س');
    expect(inner(text)).not.toBe('ل.س 0');
    expect(inner(text).includes('0ل.س')).toBe(false);
  });

  it('الدولار يبقى $ قبل الرقم، والعزل محفوظ', () => {
    expect(inner(moneyText(0, 'USD'))).toBe('$0.00');
    expect(inner(moneyText(125000, 'USD'))).toBe('$1,250.00');
    expect(moneyText(0, 'SYP').startsWith(LRI)).toBe(true);
  });

  it('formatMoney (عقد CSV/PDF) بلا محارف عزل', () => {
    expect(formatMoney(0, 'SYP')).toBe('0 ل.س');
    expect(formatMoney(0, 'SYP').includes(LRI)).toBe(false);
    expect(formatMoney(125000, 'SYP')).toBe('125,000 ل.س');
  });
});

describe('countLabel — عدّاد عربي موحّد', () => {
  it('رقم + مسافة صريحة + الكلمة بالترتيب البصري', () => {
    expect(inner(countLabel(0, 'حساب'))).toBe('0 حساب');
    expect(inner(countLabel(0, 'حركة'))).toBe('0 حركة');
    expect(inner(countLabel(13, 'تصنيفاً'))).toBe('13 تصنيفاً');
    expect(inner(countLabel(1, 'شخص'))).toBe('1 شخص');
  });

  it('لا التصاق ولا أرقام غير صالحة', () => {
    expect(/[\u0600-\u06FF]0|0[\u0600-\u06FF]/.test(inner(countLabel(0, 'هدف')))).toBe(false);
    expect(inner(countLabel(Number.NaN as unknown as number, 'حساب'))).toBe('0 حساب');
    expect(inner(countLabel(-4 as unknown as number, 'حساب'))).toBe('0 حساب');
  });

  it('الإنجليزية بلا عزل ولا أحرف غير مرئية', () => {
    const text = countLabel(3, 'accounts', 'en');
    expect(text).toBe('3 accounts');
    expect(text.includes(LRI)).toBe(false);
  });
});

describe('MoneyText — المكوّن الموحّد', () => {
  /**
   * 🔷 Phase 4B-1: `MoneyText` لم يبقَ نصّاً واحداً بـ`writingDirection`
   * وحده — صار **رقمٌ في `<Text>` ورمزٌ في `<Text>` آخر** داخل صفّ فيزيائي،
   * لأن Chrome يعكس الكتلة العربية رغم العزل. الرقم وحده يبقى ltr.
   */
  it('موجود في ui.tsx ويفصل الرقم عن الرمز فيزيائياً', () => {
    const ui = read('src/components/ui.tsx');
    expect(ui.includes('export function MoneyText(')).toBe(true);
    expect(ui.includes("writingDirection: 'ltr'")).toBe(true);
    expect(ui.includes('moneyTextParts(amount, currency')).toBe(true);
    expect(ui.includes("flexDirection: isRTL ? 'row-reverse' : 'row'")).toBe(true);
    expect(ui.includes('export function CountText(')).toBe(true);
  });
});

// ────────────────────────────────────────────────────────────
// ٣) قالب البطاقات الملكية
// ────────────────────────────────────────────────────────────

describe('قالب البطاقة الملكية الموحّد', () => {
  it('`RoyalPanel` مصدر واحد للأسطح الملكية', () => {
    const ui = read('src/components/ui.tsx');
    expect(ui.includes('export function RoyalPanel(')).toBe(true);
    // تُختبر ألوان النص على خلفية البطاقة بعد مزج الشفافية
    expect(ui.includes('const gradient = jadeSurfaces[theme.name].card')).toBe(true);
    expect(ui.includes('const edge = theme.cardBorder ?? theme.border;')).toBe(true);
    expect(ui.includes('export function useRoyalInk(')).toBe(true);
    expect(read('src/components/SavingsSection.tsx')).toContain('<BalanceSummaryCard');
    expect(read('src/components/BalanceSummaryCard.tsx')).toContain('<JadeCard mode={theme.name} hero');
    expect(read('src/app/debts.tsx').includes('<JadeCard hero')).toBe(true);
  });

  it('بطاقة كل حساب بنفس القالب + قائمة خيارات ⋮ + زر إضافة واحد', () => {
    const accounts = read('src/app/accounts.tsx');
    expect(accounts).toContain('<BalanceSummaryCard');
    expect(accounts).toContain('<JadeCard mode={theme.name} selected={highlighted}');
    expect(accounts.match(/<CardIdentityLines surface=\{theme\.name\}/g)).toHaveLength(2);
    // ترويسة: شارة العملة + الاسم، رصيد بارز، وعدّاد حركات
    expect(accounts.includes('currencyShortOf(account.currency)')).toBe(true);
    expect(accounts.includes("countLabel(txs, t('units.tx'), locale)")).toBe(true);
    // أرشفة/دمج داخل قائمة ⋮ لا أسفل البطاقة
    expect(accounts).toContain('accessibilityState={{ expanded: menuOpen }}');
    expect(accounts.includes("t('accounts.options')")).toBe(true);
    expect(accounts.split("t('accounts.archive')").length - 1).toBeGreaterThanOrEqual(1);
    expect(accounts.match(/<AddButton\b/g)).toHaveLength(1);
    expect(accounts).toContain('name="ellipsis"');
    expect(accounts).toContain("label={t('accounts.add')}");
  });

  it('تبويب «لي / عليّ» النشِط زمردي (عبر Segmented الموحّد)', () => {
    const ui = read('src/components/ui.tsx');
    expect(read('src/app/debts.tsx').includes('<Segmented')).toBe(true);
    expect(ui.includes("theme.activeSurface ?? theme.addSurface ?? theme.primary")).toBe(true);
    expect(ui.includes("theme.onActiveSurface ?? theme.onPrimary")).toBe(true);
  });
});

// ────────────────────────────────────────────────────────────
// ٤) الإعدادات — True Inline Accordion
// ────────────────────────────────────────────────────────────

describe('الإعدادات — أكورديون داخلي حقيقي', () => {
  const settings = read('src/app/settings.tsx');

  it('مكوّن البطاقة يجمع الرأس والمحتوى داخل `Card` واحدة', () => {
    const start = settings.indexOf('function SettingsGroupCard(');
    expect(start).toBeGreaterThan(-1);
    const component = settings.slice(start, settings.indexOf('export default function SettingsScreen'));
    expect(component).toContain('<Card');
    expect(component).toContain('{expanded ?');
    expect(component).toContain('{children}');
    // المحتوى داخل البطاقة نفسها بعد الرأس — لا بطاقة ترويسة منفصلة
    expect(component.indexOf('{expanded ?')).toBeGreaterThan(component.indexOf('</Pressable>'));
  });

  it('خمس بطاقات أكورديون كلها مغلقة افتراضياً', () => {
    expect(settings.includes('useState<SettingsGroup | null>(null)')).toBe(true);
    expect(settings.split('<SettingsGroupCard').length - 1).toBe(6);
    for (const group of ['appearance', 'security', 'currencies', 'categories', 'backup', 'about']) {
      expect(settings.includes(`expanded={settingsGroup === '${group}'}`)).toBe(true);
      expect(settings.includes(`toggleGroup('${group}')`)).toBe(true);
    }
    // لا تصيير لمحتوى مجموعة قبل فتحها
    expect(settings.includes("useState<SettingsGroup | null>('appearance')")).toBe(false);
  });

  it('بلا سطر إصدار مكرّر ولا قسم مفتوح أسفل البطاقة الخامسة', () => {
    expect(settings.split("t('settings.footer'").length - 1).toBe(1);
    const aboutStart = settings.indexOf("toggleGroup('about')");
    const footerAt = settings.indexOf("t('settings.footer'");
    expect(footerAt).toBeGreaterThan(aboutStart);
    // آخر البطاقات الخمس تُغلق قبل نافذة الاسترجاع
    const aboutClose = settings.indexOf('</SettingsGroupCard>', aboutStart);
    expect(aboutClose).toBeGreaterThan(aboutStart);
    expect(aboutClose).toBeLessThan(settings.indexOf('<KeyboardAwareModal'));
  });

  it('«السوق السودا» استُبدلت بـ«سعر السوق المعتد» في كل الشاشات والكتالوغ', () => {
    expect(JSON.stringify(ar).includes('السوق السودا')).toBe(false);
    expect(JSON.stringify(ar).includes('سودا')).toBe(false);
    expect(JSON.stringify(en).toLowerCase().includes('black market')).toBe(false);
    expect(ar['settings.market.parallel']).toBe('سعر السوق المعتد');
    expect(ar['settings.rates.note'].includes('سعر السوق المعتد')).toBe(true);
  });
});

// ────────────────────────────────────────────────────────────
// ٥) الترحيب والمساحات
// ────────────────────────────────────────────────────────────

describe('الترحيب والمساحات — Phase 4A-4', () => {
  const onboarding = read('src/app/onboarding.tsx');

  it('العناوين الثلاثة موسّطة', () => {
    expect(onboarding.includes("textAlign: 'center', width: '100%'")).toBe(true);
    for (const key of ['onboarding.welcome', 'onboarding.askName', 'onboarding.ready']) {
      expect(onboarding.includes(`t('${key}')`)).toBe(true);
    }
  });

  it('تطابق الترحيب مع العناوين والشروح المعتمدة', () => {
    expect(ar['onboarding.askName']).toBe('لنجهّز محفظتك');
    expect(ar['onboarding.start']).toBe('الدخول إلى محفظتي');
    expect(ar['onboarding.featureNotes'].includes('تقارير وأسعار صرف ونسخ احتياطية')).toBe(true);
    expect(ar['onboarding.features'].includes('السوق السودا')).toBe(false);
  });

  it('الاسم الافتراضي عربي في الترحيب وشاشة المساحات', () => {
    expect(onboarding.includes("t('users.defaultUserName')")).toBe(true);
    expect(onboarding.includes("t('wallet.name')")).toBe(true);
    expect(onboarding.includes("'User'")).toBe(false);
    expect(read('src/app/profiles.tsx').includes("t('users.defaultSpaceName')")).toBe(true);
    expect(ar['users.defaultUserName']).toBe('المستخدم الرئيسي');
    expect(ar['users.defaultSpaceName']).toBe('مصروف شخصي');
  });

  it('الترحيب يعرض اسم المستخدم وحده دون منتقي مساحات', () => {
    expect(onboarding).toContain('value={userName}');
    expect(onboarding).not.toContain("t('onboarding.spaceLabel')");
    expect(onboarding).not.toContain('QUICK_NAMES.map');
  });

  it('بطاقة مجلد محفظتي (SAF) مخفية على الويب', () => {
    expect(onboarding.includes("Platform.OS === 'web' ? null : (")).toBe(true);
    expect(onboarding.includes("from 'react-native'")).toBe(true);
  });
});

// ────────────────────────────────────────────────────────────
// ٦) الرئيسية / الحركات / التقارير
// ────────────────────────────────────────────────────────────

describe('الرئيسية — أقسام مطويّة وسطح هادئ', () => {
  const home = read('src/app/index.tsx');

  it('بلا زر «التقارير ‹» داخل بطاقة حركات اليوم', () => {
    expect(home.includes('home.reportsLink')).toBe(false);
    expect(home.includes("router.push('/transactions')")).toBe(true);
    expect(home.includes("t('home.allTxs')")).toBe(true);
  });

  it('الموازنات وتفاصيل إضافية والثروة/الأسعار مطويّة افتراضياً', () => {
    expect(home.includes('id="budgets"')).toBe(true);
    expect(home.includes('collapsedSections.budgets !== false')).toBe(true);
    expect(home.includes('detailsCollapsed')).toBe(true);
    expect(home.includes('collapsedSections.netWorthRates !== false')).toBe(true);
  });

  /**
   * 🔷 Phase 4B-1: القفل انتقل من `useRef` داخل الشاشة إلى قفل ذاكري على مستوى
   * الوحدة (`src/lib/rates-auto.ts`) — السبب موثّق هناك: `useRef` يُصفَّر مع كل
   * Remount فسافرت عشرات الطلبات عند التنقّل. الشاشة تستدعي المحاولة الواحدة فقط.
   */
  it('التحديث التلقائي للأسعار عند أول فتح يبتلع CORS على الويب بصمت', () => {
    expect(home.includes('maybeAutoRefreshRates(')).toBe(true);
    expect(home.includes('rates-auto')).toBe(true);
    // لم يبقَ حارس `useRef` داخل الشاشة (يُصفَّر مع كل إعادة تركيب)
    expect(home.includes('autoRatesTried')).toBe(false);
    // ولا `console.warn/error` في مسار الجلب التلقائي
    const start = home.indexOf('maybeAutoRefreshRates(db.settings)');
    expect(start).toBeGreaterThan(-1);
    const block = home.slice(start, start + 900);
    expect(block.includes('console.')).toBe(false);
  });

  it('تذييل «محفظتي · بيانات محلية 100%» بكتلتين منفصلتين (بلا عزل نصّي)', () => {
    /**
     * 🔷 Phase 4B-8: كان التذييل نصاً واحداً داخل `isolateBidi`، فكانت علامة «%»
     * تقفز إلى أول السطر في Chrome. القاعدة الآن: النصّ العربي كتلة، والنسبة
     * كتلة أخرى في `<Text>` مستقل — فلا نصّ مختلط يحتاج عزلاً.
     */
    expect(home.includes("t('home.footer')")).toBe(true);
    expect(home.includes("t('home.footerPercent')")).toBe(true);
    expect(home.includes("isolateBidi(t('home.footer'))")).toBe(false);
    expect(ar['home.footer']).toBe('محفظتي · بيانات محلية');
    expect(ar['home.footerPercent']).toBe('100%');
  });
});

describe('الحركات — فلاتر زمردية وحالة فارغة نظيفة', () => {
  const tx = read('src/app/transactions.tsx');

  it('TabBar stays mounted once in the adaptive tree', () => {
    expect(tx.split('<TabBar />').length - 1).toBe(1);
    expect(tx).toContain('<MasterDetailView');
    expect(tx).not.toMatch(/if\s*\(isMasterDetail\)\s*\{\s*return/);
  });

  it('شريط «عرض 0 من 0» وزر «تحديد» يختفيان عند القائمة الفارغة', () => {
    expect(tx.includes('results.length === 0 ? null : (')).toBe(true);
    expect(tx.includes("t('tx.loadedCount'")).toBe(true);
    expect(tx.includes("t('pdf.select')")).toBe(true);
  });

  it('زر «＋ تسجيل أول حركة» زمردي في الحالة الفارغة', () => {
    expect(tx.includes("t('txList.firstTx')")).toBe(true);
    expect(tx).toContain("db.txs.length ? t('txList.clear') : t('txList.firstTx')");
    const start = tx.lastIndexOf("t('txList.firstTx')");
    const around = tx.slice(Math.max(0, start - 300), start + 300);
    expect(around.includes('variant="emerald"')).toBe(true);
  });

  it('القرص النشِط زمردي عبر Chip الموحّد', () => {
    const ui = read('src/components/ui.tsx');
    expect(tx.includes('<Chip')).toBe(true);
    expect(ui.includes('const activeBg = theme.activeSurface ?? theme.addSurface ?? accent;')).toBe(true);
    expect(ui.includes('const activeFg = theme.onActiveSurface ?? theme.onPrimary;')).toBe(true);
  });
});

describe('التقارير — اسم الشهر مرة واحدة وأسهم صحيحة', () => {
  const reports = read('src/app/reports.tsx');

  it('لا تكرار لاسم الشهر في الترويسة', () => {
    expect(reports).toContain("<Header title={t('reports.title')} right={");
    expect(reports).toContain('onPress={exportMonthlyPdf}');
    expect(reports.split('monthLabel(month, locale)').length - 1).toBeLessThanOrEqual(2);
    expect(reports.includes('isolateBidi(monthLabel(month, locale))')).toBe(true);
  });

  it('أسهم الأشهر: › للسابق و‹ للتالي في العربية', () => {
    expect(reports.includes("const prevArrow = isRTL ? 'chevron-right' : 'chevron-left';")).toBe(true);
    expect(reports.includes("const nextArrow = isRTL ? 'chevron-left' : 'chevron-right';")).toBe(true);
  });

  it('عملة «تطور سعر الصرف» المختارة زمردية (Chip الموحّد)', () => {
    const start = reports.indexOf('reports.ratesTitle');
    const section = reports.slice(start, start + 800);
    expect(section.includes('<Chip')).toBe(true);
    expect(section.includes('active={rateCurrency === code}')).toBe(true);
  });
});

// ────────────────────────────────────────────────────────────
// ٧) الكتالوغ
// ────────────────────────────────────────────────────────────

describe('كتالوغ 4A-4', () => {
  it('المفاتيح الجديدة موجودة في اللغتين', () => {
    for (const key of [
      'units.account',
      'units.tx',
      'units.goal',
      'units.person',
      'units.archived',
      'units.category',
      'accounts.options',
      'txList.firstTx',
      'users.defaultUserName',
      'home.sections.budgetsSummary',
    ]) {
      expect({ key, ar: typeof ar[key], en: typeof en[key] }).toEqual({
        key,
        ar: 'string',
        en: 'string',
      });
    }
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
  });

  it('العدّادات المطلوبة تُبنى بالدالة الموحّدة لا بنصوص ملتصقة', () => {
    expect(inner(countLabel(0, ar['units.account']))).toBe('0 حساب');
    expect(inner(countLabel(0, ar['units.tx']))).toBe('0 حركة');
    expect(inner(countLabel(0, ar['units.goal']))).toBe('0 هدف');
    expect(inner(countLabel(0, ar['units.person']))).toBe('0 شخص');
    expect(inner(countLabel(13, ar['units.category']))).toBe('13 تصنيفاً');
  });
});
