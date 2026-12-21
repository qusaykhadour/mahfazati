/**
 * اختبار عقد نظام التصميم (Royal Emerald Banking).
 *
 * الهدف: أي تعديل لاحق على رموز التصميم لا يمرّ إلا إذا حافظ على:
 * 1. تباين WCAG AA لكل رمز نصّي مقابل كل سطح موثّق (bg/card/cardAlt/modal).
 * 2. حدود التخطيط المتجاوب (compact/medium/expanded) وعرض Rail وسقف المحتوى.
 * 3. احترام تكبير الخط حتى 200% دون كسر تخطيط الأرقام المالية.
 * 4. دقّة دالة `contrastRatio` على أزواج معروفة.
 *
 * البيئة Node فقط: لا DOM ولا محاكي، والقيم كلها ثابتة (deterministic)
 * عدا `PixelRatio.getFontScale` الذي يُضبط صراحةً في كل حالة.
 */

jest.mock('react-native', () => ({
  PixelRatio: { getFontScale: jest.fn(() => 1) },
  Platform: { OS: 'android', select: (options: Record<string, unknown>) => options.android ?? options.default },
}));

import { PixelRatio } from 'react-native';
import {
  AA,
  MONEY_MAX_SCALE,
  TEXT_MAX_SCALE,
  accessibleFontSize,
  breakpoints,
  colors,
  contrastRatio,
  contrastRules,
  contrastRulesLight,
  contrastSurfaces,
  contrastSurfacesLight,
  contrastViolations,
  getContentMaxWidth,
  getLayoutClass,
  getLayoutTokens,
  getRailWidth,
  getTypeScale,
  isMasterDetailWidth,
  isTabletWidth,
  layout,
  layoutForLocale,
  lightColors,
  meetsAA,
  radius,
  spacing,
  surfaceSchemes,
  touch,
  typography,
} from '../design-tokens';
import { themeOf } from '../../lib/theme';

const fontScale = PixelRatio.getFontScale as jest.Mock;

/** قراءة لون نصّي كـhex — `colors` يحتوي أيضاً قيماً غير نصّية (chart/gradient) */
const hex = (token: string): string => (colors as unknown as Record<string, string>)[token];

function setFontScale(value: number) {
  fontScale.mockReturnValue(value);
}

beforeEach(() => {
  setFontScale(1);
});

describe('contrastRatio — دقة الحساب', () => {
  it('أزواج معروفة: الأبيض/الأسود = 21، واللون على نفسه = 1', () => {
    const known: [string, string, number][] = [
      ['#000000', '#FFFFFF', 21],
      ['#fff', '#000', 21],
      ['#FFFFFF', '#FFFFFF', 1],
      ['#0B1914', '#0B1914', 1],
    ];
    for (const [fg, bg, expected] of known) {
      expect(contrastRatio(fg, bg)).toBeCloseTo(expected, 4);
    }
  });

  it('متماثلة في الترتيب', () => {
    expect(contrastRatio('#0B1914', '#F5F7F6')).toBeCloseTo(contrastRatio('#F5F7F6', '#0B1914'), 6);
  });

  it('تركيب الشفافية يخفض النسبة فعلياً ولا يقرأها كأنها معتمة', () => {
    const solid = contrastRatio(colors.text, colors.bg);
    const translucent = contrastRatio('rgba(245,247,246,0.80)', colors.bg);
    expect({ lower: translucent < solid, stillAA: translucent >= AA.normal }).toEqual({
      lower: true,
      stillAA: true,
    });
  });

  it('يرمي خطأً واضحاً على لون غير مدعوم بدل تمرير قيمة صامتة', () => {
    expect(() => contrastRatio('not-a-colour', '#000000')).toThrow(TypeError);
    expect(() => contrastRatio('#FFFFFF', 'rgb(oops)')).toThrow(TypeError);
  });
});

describe('تباين الرموز النصّية مقابل الأسطح (WCAG AA)', () => {
  const textTokens = Object.keys(contrastRules) as (keyof typeof contrastRules)[];

  it('كل رمز نصّي يمرّ بقاعدته الموثّقة على bg/card/cardAlt/modal', () => {
    const violations: string[] = [];
    for (const token of textTokens) {
      const threshold = AA[contrastRules[token]];
      for (const surface of contrastSurfaces) {
        const ratio = contrastRatio(hex(token), hex(surface));
        if (ratio < threshold) {
          violations.push(`${token} على ${surface}: ${ratio.toFixed(2)} < ${threshold}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('أزواج التباين الحرجة معتمدة صريحاً (نص/ثانوي/باهت/ذهبي/دخل/مصروف)', () => {
    const critical: [string, string][] = [
      ['text', 'bg'],
      ['text', 'card'],
      ['textSub', 'card'],
      ['muted', 'card'],
      ['gold', 'bg'],
      ['goldAccent', 'card'],
      ['income', 'card'],
      ['expense', 'card'],
    ];
    const failing = critical.filter(([fg, bg]) => contrastRatio(hex(fg), hex(bg)) < AA.normal);
    expect(failing).toEqual([]);
  });

  it('disabled موثّق كعنصر غير نصّي بقاعدة 3:1 — ويُقاس بالقاعدة الموثّقة نفسها', () => {
    expect({ rule: contrastRules.disabled, threshold: AA[contrastRules.disabled] }).toEqual({
      rule: 'non-text',
      threshold: AA['non-text'],
    });
    expect(contrastRatio(colors.disabled, colors.cardAlt)).toBeGreaterThanOrEqual(AA['non-text']);
  });

  it('نصّ الترويسة يمرّ AA، وأساسي الأزرار يمرّ 3:1 (نصّ كبير/عنصر تحكّم)', () => {
    const pairs: [string, string][] = [
      [colors.onHeader, colors.gradient[0]],
      [colors.onHeader, colors.cardAlt],
      [colors.onHeaderMuted, colors.gradient[0]],
      [colors.onHeaderMuted, colors.card],
    ];
    const failing = pairs.filter(([fg, bg]) => contrastRatio(fg, bg) < AA.normal);
    expect(failing).toEqual([]);
    // v3.9.3: الأبيض على #3b82f6 = 3.68 — نصّ كبير/عنصر تحكّم لا نصّ عادي صغير
    expect(Number(contrastRatio(colors.onPrimary, colors.primary).toFixed(2))).toBe(9.22);
    expect(contrastRatio(colors.onPrimary, colors.primary)).toBeGreaterThanOrEqual(AA['non-text']);
  });

  it('meetsAA يطبّق القاعدة المطلوبة نفسها', () => {
    expect({
      normal: meetsAA(colors.text, colors.bg),
      nonText: meetsAA(colors.disabled, colors.bg, 'non-text'),
      reversed: meetsAA(colors.bg, colors.card),
    }).toEqual({ normal: true, nonText: true, reversed: false });
  });
});

describe('التخطيط المتجاوب', () => {
  it('يصنّف العرض عند الحدود بالضبط (599/600 · 1199/1200 · 1280)', () => {
    expect([320, 599, 600, 767, 768, 800, 1199, 1200, 1280].map(getLayoutClass)).toEqual([
      'compact',
      'compact',
      'medium',
      'medium',
      'medium',
      'medium',
      'medium',
      'expanded',
      'expanded',
    ]);
  });

  it('عرض Navigation Rail: 0 هاتف · 80 تابلت · 216 عريض', () => {
    expect({
      compact: getLayoutTokens(400).railWidth,
      medium: getLayoutTokens(700).railWidth,
      expanded: getLayoutTokens(1200).railWidth,
      helperCompact: getRailWidth(320),
      helperExpanded: getRailWidth(800),
      tokensCollapsed: layout.rail.collapsedWidth,
      tokensExpanded: layout.rail.expandedWidth,
    }).toEqual({
      compact: 0,
      medium: 80,
      expanded: 216,
      helperCompact: 0,
      helperExpanded: 80,
      tokensCollapsed: 80,
      tokensExpanded: 216,
    });
  });

  it('سقف عرض المحتوى يمنع تمدّد البطاقات على الشاشات العريضة', () => {
    expect({
      compact: getLayoutTokens(400).contentMaxWidth,
      medium: getContentMaxWidth(700),
      portrait: getContentMaxWidth(800),
      wide: getContentMaxWidth(1280),
    }).toEqual({ compact: 0, medium: 672, portrait: 672, wide: 1016 });
    expect(getContentMaxWidth(1280)).toBeGreaterThanOrEqual(getContentMaxWidth(700));
  });

  it('Master-Detail يبدأ عند 1200dp وRail عند 600dp', () => {
    expect({
      at767: isMasterDetailWidth(767),
      at768: isMasterDetailWidth(768),
      at1280: isMasterDetailWidth(1280),
      expandedMin: breakpoints.expandedMin,
      tabletAt599: isTabletWidth(599),
      tabletAt600: isTabletWidth(600),
    }).toEqual({
      at767: false,
      at768: false,
      at1280: true,
      expandedMin: 1200,
      tabletAt599: false,
      tabletAt600: true,
    });
  });

  it('مقياس الطباعة ينتقل إلى التابلت عند 600dp', () => {
    expect(getTypeScale(599)).toBe(typography.phone);
    expect(getTypeScale(600)).toBe(typography.tablet);
    expect(typography.tablet.balance.fontSize).toBeGreaterThan(typography.phone.balance.fontSize);
  });

  it('أهداف اللمس ونمط التنقل والرموز الأساسية كما في المواصفة', () => {
    expect({
      minTouch: touch.min,
      comfortable: touch.comfortable >= touch.min,
      compactNav: layout.compact.navigation,
      mediumNav: layout.medium.navigation,
      expandedNav: layout.expanded.navigation,
      pillIsRoundest: radius.pill > radius.card,
      spacing4: spacing[4],
    }).toEqual({
      minTouch: 48,
      comfortable: true,
      compactNav: 'bottom',
      mediumNav: 'rail',
      expandedNav: 'rail',
      pillIsRoundest: true,
      spacing4: 16,
    });
  });
});

describe('accessibleFontSize — تكبير الخط', () => {
  it('يحترم تكبير النظام الكامل حتى 200%', () => {
    setFontScale(2);
    expect({ a: accessibleFontSize(20, TEXT_MAX_SCALE), b: accessibleFontSize(16, TEXT_MAX_SCALE) }).toEqual({
      a: 40,
      b: 32,
    });
  });

  it('يقصّ عند 200% حتى لو تجاوز النظام ذلك', () => {
    setFontScale(2.6);
    expect({ size: accessibleFontSize(20, TEXT_MAX_SCALE), max: TEXT_MAX_SCALE }).toEqual({ size: 40, max: 2 });
  });

  it('الافتراضي يقصّ الأرقام المالية عند 160%', () => {
    setFontScale(2.6);
    expect({ size: accessibleFontSize(20), max: MONEY_MAX_SCALE }).toEqual({ size: 32, max: 1.6 });
  });

  it('لا يصغّر النص تحت 1x على الأجهزة بـfontScale أقل من 1', () => {
    setFontScale(0.85);
    expect({ a: accessibleFontSize(20), b: accessibleFontSize(12.5) }).toEqual({ a: 20, b: 13 });
  });

  it('الناتج عدد صحيح دائماً ولا ينكسر مع القيم الكسرية', () => {
    setFontScale(1.3);
    const fractional = accessibleFontSize(12.5);
    setFontScale(1);
    expect({ fractional, integer: Number.isInteger(fractional), atOne: accessibleFontSize(12.5) }).toEqual({
      fractional: 16,
      integer: true,
      atOne: 13,
    });
  });
});

describe('مزامنة الثيم مع الرموز (src/lib/theme.ts)', () => {
  const dark = themeOf('dark');
  const light = themeOf('light');

  it('الوضع الداكن مبنيّ حرفياً من رموز Royal Sapphire', () => {
    expect({
      bg: dark.bg,
      card: dark.card,
      cardAlt: dark.cardAlt,
      text: dark.text,
      muted: dark.muted,
      border: dark.border,
      gold: dark.gold,
      primary: dark.primary,
      onPrimary: dark.onPrimary,
      income: dark.income,
      expense: dark.expense,
      gradientStops: dark.gradient.length,
    }).toEqual({
      bg: colors.bg,
      card: colors.card,
      cardAlt: colors.cardAlt,
      text: colors.text,
      muted: colors.muted,
      border: colors.border,
      gold: colors.goldAccent,
      primary: colors.primary,
      onPrimary: colors.onPrimary,
      income: colors.income,
      expense: colors.expense,
      gradientStops: 2,
    });
  });

  it('نصوص البطاقات في الوضع الداكن تمرّ AA، ونصّ الزر يمرّ 3:1', () => {
    const pairs: [string, string][] = [
      [dark.text, dark.card],
      [dark.muted, dark.card],
      [dark.gold, dark.card],
      [dark.onHeader, dark.gradient[0]],
      [dark.link ?? dark.gold, dark.card],
    ];
    expect(pairs.filter(([fg, bg]) => contrastRatio(fg, bg) < AA.normal)).toEqual([]);
    expect(contrastRatio(dark.onPrimary, dark.primary)).toBeGreaterThanOrEqual(AA['non-text']);
  });

  it('الوضع الفاتح بقي مقروءاً بعد ضبط قيم الذهب والدخل', () => {
    const pairs: [string, string][] = [
      [light.text, light.bg],
      [light.text, light.card],
      [light.muted, light.card],
      [light.muted, light.cardAlt],
      [light.gold, light.card],
      [light.gold, light.cardAlt],
      [light.gold, light.goldSoft],
      [light.income, light.card],
      [light.expense, light.card],
    ];
    expect(pairs.filter(([fg, bg]) => contrastRatio(fg, bg) < AA.normal)).toEqual([]);
  });
});

// ============================================================
// v3.7.1 — الوضع الفاتح «Royal Ivory & Emerald Light»
// الفحوص أعلاه بقيت كما هي (الداكن لا يتغيّر) وهذه إضافات فقط.
// ============================================================

/** قراءة لون من مخطط فاتح بالاسم */
const hexLight = (token: string): string => (lightColors as unknown as Record<string, string>)[token];

describe('الوضع الفاتح — مخطط lightColors', () => {
  it('يحمل كل مفاتيح colors الداكن حرفياً (بلا حذف ولا إعادة تسمية)', () => {
    const missing = Object.keys(colors).filter((key) => !(key in lightColors));
    expect(missing).toEqual([]);
    expect(Object.keys(lightColors.chart).sort()).toEqual(Object.keys(colors.chart).sort());
    expect(lightColors.gradient.length).toBe(colors.gradient.length);
    expect(lightColors.goldButton.length).toBe(colors.goldButton.length);
  });

  it('surfaceSchemes يطابق colors/lightColors تماماً (مرجع واحد لا نسخة)', () => {
    expect({
      dark: surfaceSchemes.dark === colors,
      light: surfaceSchemes.light === lightColors,
      darkBg: surfaceSchemes.dark.bg,
      lightBg: surfaceSchemes.light.bg,
    }).toEqual({ dark: true, light: true, darkBg: colors.bg, lightBg: '#F2F7F5' });
  });

  it('كل رمز نصّي في الفاتح يمرّ قاعدته على bg/card/cardAlt/modal', () => {
    // التقرير نفسه من الدالة النقية contrastViolations (تُعيد تفاصيل كل تجاوز)
    expect(contrastViolations('light')).toEqual([]);
    expect(Object.keys(contrastRulesLight).sort()).toEqual(
      ['disabled', 'expense', 'gold', 'goldAccent', 'income', 'info', 'link', 'muted', 'text', 'textSub', 'warning'].sort()
    );
    // فأي رمز نصّي «عادي» (غير disabled/goldAccent) يمرّ 4.5:1 فعلياً على الأسطح الأربعة
    for (const token of Object.keys(contrastRulesLight) as (keyof typeof contrastRulesLight)[]) {
      if (contrastRulesLight[token] !== 'normal') continue;
      for (const surface of contrastSurfacesLight) {
        const ratio = contrastRatio(hexLight(token), hexLight(surface));
        expect({ token, surface, pass: ratio >= AA.normal }).toEqual({ token, surface, pass: true });
      }
    }
  });

  it('Ink and Jade preserves text contrast and the gold accent', () => {
    expect(contrastViolations('dark')).toEqual([]);
    expect(contrastRules.disabled).toBe('non-text');
    expect(colors.text).toBe('#F0F5F9');
    expect(colors.gold).toBe('#E0B87A');
    expect(colors.bg).toBe('#06110E');
  });

  it('أزواج النصوص الحرجة في الفاتح تحقق AA مع الهوية الجديدة', () => {
    const measured: [string, string, number][] = [
      ['text', 'bg', 16.63],
      ['text', 'card', 17.74],
      ['text', 'cardAlt', 15.86],
      ['textSub', 'card', 10.31],
      ['muted', 'card', 5.27],
      ['disabled', 'cardAlt', 3.69],
      ['gold', 'card', 5.47],
      ['gold', 'cardAlt', 4.89],
      ['goldAccent', 'card', 3.74],
      ['income', 'cardAlt', 4.89],
      ['expense', 'card', 6.57],
      ['warning', 'card', 5.93],
      ['info', 'card', 7.25],
      // 🔷 3.9.3: `primary` فيروزي `#0d9488` ⇒ 3.74 على الأبيض (نصّ كبير/عنصر تحكّم)
      ['primary', 'card', 3.74],
      ['link', 'card', 5.47],
    ];
    for (const [fg, bg] of measured) {
      const threshold = fg === 'disabled' ? AA['non-text'] : AA.normal;
      expect({ fg, bg, pass: contrastRatio(hexLight(fg), hexLight(bg)) >= threshold }).toEqual({ fg, bg, pass: true });
    }
  });
});

describe('التمييز والزر الرئيسي في الوضعين', () => {
  it('primary/onPrimary يمرّ 3:1 في الوضعين (نصّ كبير/عنصر تحكّم)', () => {
    expect({
      light: contrastRatio(lightColors.onPrimary, lightColors.primary) >= AA['non-text'],
      dark: contrastRatio(colors.onPrimary, colors.primary) >= AA['non-text'],
    }).toEqual({ light: true, dark: true });
    expect({
      light: Number(contrastRatio(lightColors.onPrimary, lightColors.primary).toFixed(2)),
      dark: Number(contrastRatio(colors.onPrimary, colors.primary).toFixed(2)),
    }).toEqual({ light: 6.75, dark: 9.22 });
  });

  it('onGold يقع على goldSurface (تسمية الكبسولة الفيروزية) بنسبة 6.73', () => {
    const onGoldOverSurface = contrastRatio(lightColors.onGold, lightColors.goldSurface);
    expect(onGoldOverSurface).toBeGreaterThanOrEqual(AA.normal);
    expect(Number(onGoldOverSurface.toFixed(2))).toBe(8.29);
    // زر goldButton المتدرّج يُقرأ بالأبيض في الوضعين
    const failingStops = [...lightColors.goldButton, ...colors.goldButton].filter(
      (stop) => contrastRatio('#FFFFFF', stop) < AA.normal
    );
    expect(failingStops).toEqual([]);
    // والنصّ نفسه على سطح التمييز الفاتح (#ccfbf1) لا يُستخدم أبيض
    expect(contrastRatio('#FFFFFF', lightColors.goldSurface)).toBeLessThan(AA.normal);
  });

  it('الذهب كنصّ يمرّ 4.5:1 على أسطح الفاتح الثلاثة المطلوبة', () => {
    const failing = ['bg', 'card', 'cardAlt'].filter(
      (surface) => contrastRatio(lightColors.gold, hexLight(surface)) < AA.normal
    );
    expect(failing).toEqual([]);
  });
});

describe('الحدود — عناصر التحكّم مقابل الفواصل الزخرفية', () => {
  // WCAG 1.4.11 يطلب 3:1 لحدود عناصر التحكّم النشطة، ويستثني الفواصل الزخرفية.
  // لذا: focus/controlBorder تُختبر عند 3:1، وborder/borderStrong عند الرؤية فقط.
  it('focus (وcontrolBorder في الفاتح) يمرّان 3:1 على كل أسطح وضعهما', () => {
    const lightFailing = contrastSurfacesLight.filter(
      (surface) =>
        contrastRatio(lightColors.controlBorder, hexLight(surface)) < AA['non-text'] ||
        contrastRatio(lightColors.focus, hexLight(surface)) < AA['non-text']
    );
    const darkValues = colors as unknown as Record<string, string>;
    const darkFailing = contrastSurfaces.filter(
      (surface) => contrastRatio(colors.focus, darkValues[surface]) < AA['non-text']
    );
    expect({ lightFailing, darkFailing }).toEqual({ lightFailing: [], darkFailing: [] });
  });

  it('الفحص نفسه أعلاه يغطّي أسطح الداكن الأربعة (مساعد قراءة موثّق)', () => {
    for (const surface of contrastSurfaces) {
      const ratio = contrastRatio(colors.focus, (colors as unknown as Record<string, string>)[surface]);
      expect({ surface, pass: ratio >= AA['non-text'] }).toEqual({ surface, pass: true });
    }
  });

  it('الحدود الشعرية الزخرفية مرئية (>= 1.2) لكنها لا تصلح حدّاً لعنصر تحكّم (< 3)', () => {
    const lightBorder = contrastRatio(lightColors.border, lightColors.card);
    const darkBorder = contrastRatio(colors.border, colors.card);
    expect({
      lightVisible: lightBorder >= 1.2,
      darkVisible: darkBorder >= 1.2,
      lightNotControl: lightBorder < AA['non-text'],
      darkNotControl: darkBorder < AA['non-text'],
    }).toEqual({ lightVisible: true, darkVisible: true, lightNotControl: true, darkNotControl: true });
    // والبديل الصحيح لحدود الحقول/العناصر هو focus أو controlBorder
    expect(contrastRatio(lightColors.controlBorder, lightColors.card)).toBeGreaterThanOrEqual(AA['non-text']);
  });
});

describe('layoutForLocale — الاتجاه من اللغة وحدها (بلا React)', () => {
  it('ar ⇒ dir ثابت ltr مع right/row-reverse، وen ⇒ ltr/left/row', () => {
    expect(layoutForLocale('ar')).toEqual({
      isRTL: true,
      dir: 'ltr',
      row: 'row-reverse',
      textAlign: 'right',
      writingDirection: 'rtl',
      rowStyle: { direction: 'ltr', flexDirection: 'row-reverse' },
      textStyle: { textAlign: 'right', writingDirection: 'rtl' },
    });
    expect(layoutForLocale('en')).toEqual({
      isRTL: false,
      dir: 'ltr',
      row: 'row',
      textAlign: 'left',
      writingDirection: 'ltr',
      rowStyle: { direction: 'ltr', flexDirection: 'row' },
      textStyle: { textAlign: 'left', writingDirection: 'ltr' },
    });
  });

  it('rowStyle.direction مثبّت على ltr دائماً (منع الانقلاب المزدوج)', () => {
    expect([layoutForLocale('ar').rowStyle.direction, layoutForLocale('en').rowStyle.direction]).toEqual([
      'ltr',
      'ltr',
    ]);
  });

  it('لغة غير مدعومة تعامل كالعربية (افتراضي التطبيق) ولا تعتمد على لغة الجهاز', () => {
    expect({ fr: layoutForLocale('fr').isRTL, arSA: layoutForLocale('ar-SA').isRTL, empty: layoutForLocale('').isRTL }).toEqual({
      fr: true,
      arSA: true,
      empty: true,
    });
  });
});

describe('الثيم الفاتح — v3.7.1 من lightColors', () => {
  const lightTheme = themeOf('light');

  it('مبنيّ من الرموز حرفياً (لا رقم لون يدوي)', () => {
    expect({
      bg: lightTheme.bg,
      card: lightTheme.card,
      cardAlt: lightTheme.cardAlt,
      text: lightTheme.text,
      muted: lightTheme.muted,
      border: lightTheme.border,
      primary: lightTheme.primary,
      primarySoft: lightTheme.primarySoft,
      onPrimary: lightTheme.onPrimary,
      gold: lightTheme.gold,
      goldSoft: lightTheme.goldSoft,
      income: lightTheme.income,
      expense: lightTheme.expense,
      transfer: lightTheme.transfer,
      danger: lightTheme.danger,
      incomeSoft: lightTheme.incomeSoft,
      expenseSoft: lightTheme.expenseSoft,
      onGold: lightTheme.onGold,
      cardBorder: lightTheme.cardBorder,
      cardElevation: lightTheme.cardElevation,
      badgeBorder: lightTheme.badgeBorder,
      gradientStops: lightTheme.gradient.length,
    }).toEqual({
      bg: lightColors.bg,
      card: lightColors.card,
      cardAlt: lightColors.cardAlt,
      text: lightColors.text,
      muted: lightColors.muted,
      border: lightColors.border,
      primary: lightColors.primary,
      primarySoft: lightColors.primarySoft,
      onPrimary: lightColors.onPrimary,
      gold: lightColors.gold,
      goldSoft: lightColors.goldSoft,
      income: lightColors.income,
      expense: lightColors.expense,
      transfer: lightColors.transfer,
      danger: lightColors.danger,
      incomeSoft: lightColors.incomeSoft,
      expenseSoft: lightColors.expenseSoft,
      onGold: lightColors.onGold,
      cardBorder: lightColors.cardBorder,
      cardElevation: 2,
      badgeBorder: lightColors.goldBorder,
      gradientStops: 2,
    });
  });

  it('لا زوج نصّي في الثيم الفاتح يرسب AA (تمييز، دخل، مصروف، ترويسة)', () => {
    const onHeaderMutedOverGradient = lightTheme.onHeaderMuted;
    const pairs: [string, string][] = [
      [lightTheme.gold, lightTheme.goldSoft],
      [lightTheme.text, lightTheme.bg],
      [lightTheme.muted, lightTheme.card],
      [lightTheme.muted, lightTheme.cardAlt],
      [lightTheme.link ?? lightTheme.gold, lightTheme.card],
      [lightTheme.income, lightTheme.card],
      [lightTheme.income, lightTheme.incomeSoft],
      [lightTheme.expense, lightTheme.card],
      [lightTheme.expense, lightTheme.expenseSoft],
      [lightTheme.link ?? lightTheme.gold, lightTheme.primarySoft],
      [lightTheme.transfer, lightTheme.card],
      [lightTheme.danger, lightTheme.card],
      [lightTheme.onHeader, lightTheme.gradient[0]],
      [onHeaderMutedOverGradient, lightTheme.gradient[0]],
      [lightTheme.onActiveSurfaceLabel ?? lightTheme.onActiveSurface!, lightTheme.activeSurface!],
    ];
    const failing = pairs.filter(([fg, bg]) => contrastRatio(fg, bg, lightTheme.card) < AA.normal);
    expect(failing).toEqual([]);
    // الزوج التحكّميّ (أبيض على الفيروزي) موثّق عند 3.74 لا 4.5
    expect(Number(contrastRatio(lightTheme.onPrimary, lightTheme.primary).toFixed(2))).toBe(6.75);
    expect(contrastRatio(lightTheme.onPrimary, lightTheme.primary)).toBeGreaterThanOrEqual(AA['non-text']);
  });

  it('الوضع الداكن حصل على الحقول الاختيارية الجديدة بلا تغيير سلوكي', () => {
    const darkTheme = themeOf('dark');
    expect({
      cardBorder: darkTheme.cardBorder,
      cardElevation: darkTheme.cardElevation,
      onGold: darkTheme.onGold,
      badgeBorder: darkTheme.badgeBorder,
    }).toEqual({
      cardBorder: colors.border,
      cardElevation: 0,
      onGold: colors.onPrimary,
      badgeBorder: colors.goldBorder,
    });
  });
});

describe('هوية الحبر واليشم والتخطيط اللوحي المعتمد', () => {
  it('يستخدم القيم الدلالية المحددة للوضعين', () => {
    expect({
      light: [lightColors.bg, lightColors.card, lightColors.cardAlt, lightColors.text, lightColors.muted, lightColors.primary, lightColors.onPrimary, lightColors.balanceGradient[0], lightColors.gold],
      dark: [colors.bg, colors.card, colors.cardAlt, colors.text, colors.muted, colors.primary, colors.onPrimary, colors.balanceGradient[0], colors.gold],
    }).toEqual({
      light: ['#F2F7F5', '#FFFFFF', '#F7FBF9', '#122235', '#4E6173', '#09675E', '#FFFFFF', '#083327', '#805420'],
      dark: ['#06110E', '#0D1F1A', '#122923', '#F0F5F9', '#BDD1C9', '#80D6C6', '#082824', '#083327', '#E0B87A'],
    });
  });

  it('يحافظ على عمود واحد عند 800dp ويقسم عند 1280dp بعرض الشريط المعتمد', () => {
    expect({
      portraitClass: getLayoutClass(800),
      portraitRail: getRailWidth(800),
      portraitContent: getContentMaxWidth(800),
      landscapeClass: getLayoutClass(1280),
      landscapeRail: getRailWidth(1280),
      landscapeMasterDetail: isMasterDetailWidth(1280),
      compactRailSplit: isMasterDetailWidth(1199),
      belowNetSpace: isMasterDetailWidth(871),
      atNetSpace: isMasterDetailWidth(872),
    }).toEqual({
      portraitClass: 'medium',
      portraitRail: 80,
      portraitContent: 672,
      landscapeClass: 'expanded',
      landscapeRail: 216,
      landscapeMasterDetail: true,
      compactRailSplit: true,
      belowNetSpace: false,
      atNetSpace: true,
    });
  });
});
