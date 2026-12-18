// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { containerBottomPadding, revealScrollOffset } from '../keyboard-insets';

/**
 * v3.9.1 — غلاف لوحة المفاتيح الموحّد `AppKeyboardContainer`.
 *
 * الرياضيات نقية في `lib/keyboard-insets.ts`: حشو سفلي كافٍ فوق اللوحة، وتمرير
 * المقدار الناقص فقط لإظهار الحقل المركَّز. والفحوص النصية تثبت أن **كل** شاشات
 * الإدخال تمرّ من الغلاف نفسه (لا `ScrollView` عارٍ في النماذج).
 */

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string => readFileSync(join(ROOT, relativePath), 'utf8');

describe('حساب الحشو السفلي', () => {
  it('بلا لوحة: الحد الأدنى للشاشة أو extraBottom + المنطقة الآمنة', () => {
    expect(containerBottomPadding({ minBottomPadding: 130, insetBottom: 20 })).toBe(130);
    expect(containerBottomPadding({ extraBottom: 44, insetBottom: 0 })).toBe(44);
    expect(containerBottomPadding({})).toBe(32);
  });

  it('مع اللوحة: ارتفاعها + المساحة الإضافية + المنطقة الآمنة', () => {
    expect(
      containerBottomPadding({ keyboardHeight: 300, extraBottom: 24, insetBottom: 16 })
    ).toBe(340);
  });

  it('لا حشو سالب ولا NaN من قيم فاسدة', () => {
    expect(containerBottomPadding({ keyboardHeight: -10, extraBottom: -5, insetBottom: NaN })).toBe(32);
    // قيمة لوحة غير منتهية تُقرأ صفراً، والمساحة الإضافية الصالحة تبقى كما هي
    expect(
      containerBottomPadding({
        keyboardHeight: Number.POSITIVE_INFINITY,
        extraBottom: 10,
        insetBottom: 0,
      })
    ).toBe(10);
  });
});

describe('تمرير الحقل المركَّز', () => {
  it('الحقل مرئي بالكامل ⇒ لا تمرير', () => {
    expect(revealScrollOffset(400, 50, 100, 800, 0)).toBe(0);
  });

  it('الحقل تحت منطقة التمرير ⇒ يمرّر المقدار الناقص + هامش', () => {
    // أسفل الحقل = 950، أسفل المنطقة = 900 ⇒ نقص 50 + هامش 18 = 68
    expect(revealScrollOffset(900, 50, 100, 800, 0)).toBe(68);
    // ومع إزاحة حالية 200: 200 + 50 + 18
    expect(revealScrollOffset(900, 50, 100, 800, 200)).toBe(268);
  });

  it('قيم غير صالحة لا تُنتج تمريراً', () => {
    expect(revealScrollOffset(NaN, 50, 100, 800, 0)).toBe(0);
    expect(revealScrollOffset(900, 50, 100, 800, Number.NaN)).toBe(0);
  });
});

describe('ربط الشاشات: غلاف واحد لكل الإدخال', () => {
  const container = readSource('src/components/AppKeyboardContainer.tsx');

  it('يربط الحقل بعنوانه وحاويته دون تمرير النوافذ التي خلفه', () => {
    const scroller = readSource('src/components/KeyboardScrollView.tsx');
    expect(container).toContain('KeyboardScrollView');
    expect(container).toContain('useSafeAreaInsets');
    expect(scroller).toContain('keyboardShouldPersistTaps="handled"');
    expect(scroller).toContain('revealField');
    expect(scroller).not.toContain('currentlyFocusedInput');
    expect(scroller).not.toContain('scrollToEnd');
  });

  it('تُحتسب مساحة اللوحة مرة واحدة في الجذر والنوافذ', () => {
    expect(JSON.parse(readSource('app.json')).expo.android.softwareKeyboardLayoutMode).toBe('resize');
    expect(readSource('src/app/_layout.tsx')).toContain('<KeyboardProvider>');
    expect(readSource('src/components/AppModal.tsx')).toContain('<KeyboardViewport>');
    expect(readSource('src/components/KeyboardAwareModal.tsx')).not.toContain('KeyboardAvoidingView');
    expect(container).not.toContain('keyboardHeight');
    expect(container).not.toContain("direction: '");
  });

  it('Screen نفسها تستعمل الغلاف — فكل شاشات الإدخال مغطّاة تلقائياً', () => {
    const ui = readSource('src/components/ui.tsx');
    expect(ui).toContain('AppKeyboardContainer');
    expect(ui).not.toContain('<ScrollView');
  });

  it('الواجهة القديمة KeyboardAwareScrollView صارت غلافاً رفيعاً لا تنفيذاً ثانياً', () => {
    const legacy = readSource('src/components/KeyboardAwareScrollView.tsx');
    expect(legacy).toContain('AppKeyboardContainer');
    expect(legacy).not.toContain("Keyboard.addListener");
  });

  it('كل شاشات النماذج تمرّ من Screen (وبالتالي من الغلاف)', () => {
    const screens = [
      'src/app/account-form.tsx',
      'src/app/debt-form.tsx',
      'src/app/goal-form.tsx',
      'src/app/budgets.tsx',
      'src/app/recurring.tsx',
      'src/app/savings.tsx',
      'src/app/import-csv.tsx',
      'src/app/reports.tsx',
    ];
    for (const screen of screens) {
      expect({ screen, usesScreen: readSource(screen).includes('<Screen') }).toEqual({
        screen,
        usesScreen: true,
      });
    }
  });
});
