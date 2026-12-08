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
  contrastSurfaces,
  getContentMaxWidth,
  getLayoutClass,
  getLayoutTokens,
  getRailWidth,
  getTypeScale,
  isMasterDetailWidth,
  isTabletWidth,
  layout,
  meetsAA,
  radius,
  spacing,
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

  it('الزر الذهبي ونصّ الترويسة يمرّان AA (نصّ onPrimary لا أبيض)', () => {
    const pairs: [string, string][] = [
      [colors.onPrimary, colors.gold],
      [colors.onPrimary, colors.goldAccent],
      [colors.onHeader, colors.gradient[0]],
      [colors.onHeaderMuted, colors.gradient[0]],
    ];
    const failing = pairs.filter(([fg, bg]) => contrastRatio(fg, bg) < AA.normal);
    expect(failing).toEqual([]);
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
  it('يصنّف العرض عند الحدود بالضبط (599/600 · 767/768 · 800 · 1280)', () => {
    expect([320, 599, 600, 767, 768, 800, 1280].map(getLayoutClass)).toEqual([
      'compact',
      'compact',
      'medium',
      'medium',
      'expanded',
      'expanded',
      'expanded',
    ]);
  });

  it('عرض Navigation Rail: 0 هاتف · 80 تابلت · 228 عريض', () => {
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
      expanded: 228,
      helperCompact: 0,
      helperExpanded: 228,
      tokensCollapsed: 80,
      tokensExpanded: 228,
    });
  });

  it('سقف عرض المحتوى يمنع تمدّد البطاقات على الشاشات العريضة', () => {
    expect({
      compact: getLayoutTokens(400).contentMaxWidth,
      medium: getContentMaxWidth(700),
      expanded: getContentMaxWidth(800),
      wide: getContentMaxWidth(1280),
    }).toEqual({ compact: 0, medium: 760, expanded: 1080, wide: 1080 });
    expect(getContentMaxWidth(1280)).toBeGreaterThanOrEqual(getContentMaxWidth(700));
  });

  it('Master-Detail يبدأ عند 768dp وRail عند 600dp', () => {
    expect({
      at767: isMasterDetailWidth(767),
      at768: isMasterDetailWidth(768),
      at1280: isMasterDetailWidth(1280),
      expandedMin: breakpoints.expandedMin,
      tabletAt599: isTabletWidth(599),
      tabletAt600: isTabletWidth(600),
    }).toEqual({
      at767: false,
      at768: true,
      at1280: true,
      expandedMin: 768,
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

  it('الوضع الداكن مبنيّ حرفياً من رموز Royal Emerald', () => {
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
      primary: colors.gold,
      onPrimary: colors.onPrimary,
      income: colors.income,
      expense: colors.expense,
      gradientStops: 2,
    });
  });

  it('نصّ الأزرار والبطاقات في الوضع الداكن يمرّ AA', () => {
    const pairs: [string, string][] = [
      [dark.onPrimary, dark.primary],
      [dark.text, dark.card],
      [dark.muted, dark.card],
      [dark.gold, dark.card],
      [dark.onHeader, dark.gradient[0]],
    ];
    expect(pairs.filter(([fg, bg]) => contrastRatio(fg, bg) < AA.normal)).toEqual([]);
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
