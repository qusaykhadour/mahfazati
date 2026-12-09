import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { shouldShowLanguageFirstRun } from '../../lib/storage';

/**
 * v3.7.2 — عقد «نافذة اللغة تظهر مرة واحدة في عمر التثبيت».
 *
 * `Settings.hasChosenLanguage` هو العلم الوحيد الذي يقرّر ظهور نافذة أول تشغيل.
 * ضمان العقد هنا مقصود في اتجاهين:
 *  1. بعد الحفظ (`true`) لا تعود النافذة أبداً — لا على إعادة تشغيل ولا بعد استرجاع.
 *  2. أي حالة غير حاسمة (`false` أو `{}` أو `null`) تُبقي النافذة ظاهرة، حتى لا
 *     يبقى مستخدم جديد بلا اختيار لغة أبداً.
 *
 * الفحص النصّي الثاني يثبت أن الحفظ فعل حقيقي (`await updateSettings`) قبل إنهاء
 * النافذة عبر `onDone()` — لا إغلاق واجهة على أمل أن يُحفظ العلم لاحقاً.
 */

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string => readFileSync(join(ROOT, relativePath), 'utf8');

describe('shouldShowLanguageFirstRun — البوابة تقرأ العلم وحده', () => {
  it('hasChosenLanguage: true ⇒ لا نافذة (اختيار محفوظ سابقاً)', () => {
    expect(shouldShowLanguageFirstRun({ hasChosenLanguage: true })).toBe(false);
  });

  it('hasChosenLanguage: false ⇒ النافذة تظهر', () => {
    expect(shouldShowLanguageFirstRun({ hasChosenLanguage: false })).toBe(true);
  });

  it('إعدادات فارغة أو غائبة (تثبيت جديد) ⇒ النافذة تظهر', () => {
    expect(shouldShowLanguageFirstRun({})).toBe(true);
    expect(shouldShowLanguageFirstRun(null)).toBe(true);
    expect(shouldShowLanguageFirstRun(undefined as never)).toBe(true);
  });

  it('القيمة الفاسدة لا تُخفى النافذة: أي شيء غير true صريح يُقرأ true', () => {
    expect(shouldShowLanguageFirstRun({ hasChosenLanguage: 'true' as unknown as boolean })).toBe(true);
    expect(shouldShowLanguageFirstRun({ hasChosenLanguage: 1 as unknown as boolean })).toBe(true);
  });
});

describe('فحص نصّ المصدر: نافذة اللغة تحفظ العلم قبل أن تُغلق', () => {
  it('نافذة أول تشغيل تحفظ hasChosenLanguage: true', () => {
    const source = readSource('src/components/LanguageFirstRunModal.tsx');
    expect(source).toContain('hasChosenLanguage: true');
  });

  it('الحفظ يُنتظر قبل onDone(): لا إغلاق قبل التثبيت', () => {
    const source = readSource('src/components/LanguageFirstRunModal.tsx');
    const firstCall = source.indexOf('onDone()');
    expect(firstCall).toBeGreaterThan(-1);
    expect(source.slice(0, firstCall)).toContain('await updateSettings');
  });
});
