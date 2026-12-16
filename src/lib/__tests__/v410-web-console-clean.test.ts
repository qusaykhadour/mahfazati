/**
 * 🔷 v4.1.0 — بوابة انحدار «Web Console نظيف» للعناصر الزخرفية.
 *
 * السبب الجذري (مُشاهَد في المعاينة الحية على الويب):
 * `react-native-svg` على الويب يُنفّذ `WebShape.render` عبر
 * `createElement(tag, prepare(props))`، و`prepare` يبثّ كل السمات المتبقية
 * (`...rest`) على عنصر `<svg>` في DOM. لذلك `accessible={false}` يصل إلى
 * DOM كسمة غير منطقية، فيُطلق React DOM التحذير:
 * «Received `false` for a non-boolean attribute `accessible`».
 *
 * القاعدة الملزمة: لا تمرّ سمة `accessible` بمنطقية عارية إلى `<Svg>` إطلاقاً؛
 * تُحرس بـ`Platform.OS === 'web' ? undefined : false`، ويبقى الإخفاء الدلالي
 * على الويب عبر `aria-hidden` وعلى الهاتف عبر سمات إمكانية الوصول الحقيقية.
 * هذه القاعدة تحمي نظافة الـConsole في الويب ولا تُغيّر سلوك قارئ الشاشة.
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const read = (relative: string): string => fs.readFileSync(path.join(ROOT, relative), 'utf8');

const icon = read('src/components/AppIcon.tsx');
const balance = read('src/components/RoyalBalanceCard.tsx');

/** السمة المحروسة الوحيدة المسموحة على عنصر `<Svg>` */
const GUARDED = 'accessible={Platform.OS === \'web\' ? undefined : false}';

describe('v4.1.0 — decorative SVG stays silent on web and on TalkBack', () => {
  it('never sends a bare boolean `accessible` to the DOM svg', () => {
    for (const [label, source] of [
      ['AppIcon.tsx', icon],
      ['RoyalBalanceCard.tsx', balance],
    ] as const) {
      // التحذير الظاهر في الويب يأتي حرفياً من هذه الصيغة
      expect(source).not.toContain('accessible={false}');
      expect(source).not.toMatch(/accessible=\{true\}/);
      const guarded = source.split(GUARDED).length - 1;
      expect({ label, guarded }).toEqual({ label, guarded: 1 });
    }
  });

  it('imports Platform so the guard compiles on both targets', () => {
    expect(icon).toContain("import { Platform } from 'react-native';");
    expect(balance).toMatch(/import \{[^}]*\bPlatform\b[^}]*\} from 'react-native';/);
  });

  it('hides the decorative svg from the web accessibility tree with aria-hidden', () => {
    expect(icon).toContain('aria-hidden');
    expect(balance).toContain('aria-hidden');
  });

  it('keeps the native hidden-balance contract unchanged', () => {
    // العربي: إخفاء المبالغ يبقى على مستوى الحاوية كما كان — لا يُضعَّف
    expect(balance).toContain('accessibilityElementsHidden={hidden}');
    expect(balance).toContain("importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}");
  });

  it('keeps the eye button reachable at the 48dp floor', () => {
    expect(balance).toContain('width: touch.min, height: touch.min');
  });
});
