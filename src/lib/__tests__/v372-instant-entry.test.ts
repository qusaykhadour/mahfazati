import { autoEntryPlan, bootTarget } from '../../lib/boot';

/**
 * v3.7.2 — عقد «الدخول الفوري» وإلغاء شاشة العدّاد.
 *
 * ما كان يحدث: مستخدم واحد بمساحة واحدة كان يمرّ بشاشة عدّاد/شاشة مساحات قبل
 * الرئيسية، مع أن لا شيء لاختياره. العقد الجديد:
 *  - مستخدم واحد (مهما كان عدد مساحاته، حتى ٠ أو ٣) ⇒ `mode: 'instant'`
 *    و`delayMs: 0` — لا انتظار ولا عدّاد.
 *  - عدة مستخدمين ⇒ `mode: 'silent-auto'` خلف الواجهة، والعدّاد المرئي ممنوع
 *    في كل الحالات (`visibleCountdown: false`) لأن الاختيار انتقل إلى بوابة
 *    المستخدمين داخل `LockGate`.
 *  - الإقلاع لا يوجّه إلى شاشة المساحات `/profiles` إطلاقاً.
 */

describe('autoEntryPlan — مستخدم واحد يدخل فوراً بلا انتظار', () => {
  it('مستخدم واحد ومساحة واحدة وغير محمي: instant فوراً وبلا عدّاد', () => {
    const p = autoEntryPlan({ userCount: 1, spaceCount: 1, pinProtected: false });
    expect(p).toEqual({ mode: 'instant', delayMs: 0, visibleCountdown: false });
  });

  it('مستخدم واحد بعدة مساحات (حتى مع PIN): التأخير يبقى صفراً', () => {
    const p = autoEntryPlan({ userCount: 1, spaceCount: 3, pinProtected: true });
    expect(p.delayMs).toBe(0);
    expect(p.mode).toBe('instant');
    expect(p.visibleCountdown).toBe(false);
  });

  it('عدة مستخدمين: دخول صامت بلا عدّاد مرئي', () => {
    const multi = autoEntryPlan({ userCount: 2, spaceCount: 1, pinProtected: false });
    expect(multi.visibleCountdown).toBe(false);
    expect(multi.mode).toBe('silent-auto');
    expect(multi.delayMs).toBeGreaterThanOrEqual(0);
  });

  it('المستخدم المحمي بـ PIN في وضع تعدد المستخدمين لا ينتظر (لا كشف للجهاز)', () => {
    const p = autoEntryPlan({ userCount: 3, spaceCount: 1, pinProtected: true });
    expect(p).toEqual({ mode: 'silent-auto', delayMs: 0, visibleCountdown: false });
  });

  it('لا حالة تُعيد عدّاداً مرئياً: العدّاد مُلغى نهائياً في هذا الإصدار', () => {
    for (const userCount of [0, 1, 2, 7]) {
      for (const spaceCount of [0, 1, 3]) {
        for (const pinProtected of [false, true]) {
          const p = autoEntryPlan({ userCount, spaceCount, pinProtected });
          expect({ userCount, spaceCount, pinProtected, visibleCountdown: p.visibleCountdown }).toEqual({
            userCount,
            spaceCount,
            pinProtected,
            visibleCountdown: false,
          });
        }
      }
    }
  });
});

describe('bootTarget — لا توجيه إلى شاشة المساحات', () => {
  it('مستخدم استكمل الترحيب ⇒ الرئيسية مهما كان عدد الملفات الشخصية', () => {
    expect(bootTarget({ settings: { welcomed: true } } as never, 5)).toBe('/');
    expect(bootTarget({ settings: { welcomed: true } } as never, 1)).toBe('/');
  });

  it('تثبيت لم يكمل الترحيب ⇒ شاشة البداية', () => {
    expect(bootTarget({ settings: { welcomed: false } } as never, 1)).toBe('/onboarding');
  });

  it('غياب علم الترحيب يُقرأ «غير مكتمل» (لا تخطّي onboarding)', () => {
    expect(bootTarget({ settings: {} } as never, 1)).toBe('/onboarding');
  });

  it('الوجهة لا تكون /profiles في أي تركيبة', () => {
    for (const welcome of [true, false, undefined]) {
      for (const profileCount of [0, 1, 2, 5]) {
        const db = { settings: { welcomed: welcome } } as never;
        expect(bootTarget(db, profileCount)).not.toBe('/profiles');
        expect(bootTarget(db, profileCount)).not.toBe('/spaces');
      }
    }
  });
});
