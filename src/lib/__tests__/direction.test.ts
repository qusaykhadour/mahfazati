import { resolveRow, resolveAlign } from '../direction';
import { TAB_ITEMS } from '../tabs';
import ar from '../i18n/ar.json';
import en from '../i18n/en.json';

/**
 * اختبارات اتجاه الواجهة — الإصلاح الحاسم بعد التجربة على جهاز حقيقي:
 * يعكس Yoga اتجاه `row` تلقائياً حسب لغة *النظام*، فيظهر التطبيق بالاتجاه
 * المعاكس للغة المختارة. resolveRow يعوّض ذلك فيبقى الاتجاه تابعاً للتطبيق.
 */

/** محاكاة انعكاس Yoga: هل يظهر الصف من اليمين لليسار فعلاً؟ */
function visualIsRTL(value: 'row' | 'row-reverse', nativeRTL: boolean): boolean {
  return nativeRTL ? value === 'row' : value === 'row-reverse';
}

describe('resolveRow — الاتجاه تابع للغة التطبيق لا للنظام', () => {
  it('عربية + نظام عربي ⇒ row', () => {
    expect(resolveRow(true, true)).toBe('row');
  });

  it('عربية + نظام إنجليزي ⇒ row-reverse (حالة الجهاز المشكو منها)', () => {
    expect(resolveRow(true, false)).toBe('row-reverse');
  });

  it('إنجليزية + نظام إنجليزي ⇒ row', () => {
    expect(resolveRow(false, false)).toBe('row');
  });

  it('إنجليزية + نظام عربي ⇒ row-reverse (يمنع انقلاب الإنجليزية)', () => {
    expect(resolveRow(false, true)).toBe('row-reverse');
  });

  it('النتيجة المرئية في الحالات الأربع كلها مطابقة للغة المختارة', () => {
    for (const isRTL of [true, false]) {
      for (const native of [true, false]) {
        expect(visualIsRTL(resolveRow(isRTL, native), native)).toBe(isRTL);
      }
    }
  });
});

describe('resolveAlign — محاذاة النص', () => {
  it('العربية تُحاذي لليمين والإنجليزية لليسار', () => {
    expect(resolveAlign(true)).toBe('right');
    expect(resolveAlign(false)).toBe('left');
  });
});

describe('شريط التبويبات السفلي', () => {
  it('خمس تبويبات فقط — «الإعدادات» ليست منها', () => {
    expect(TAB_ITEMS).toHaveLength(5);
    expect(TAB_ITEMS.some((item) => item.route === '/settings')).toBe(false);
  });

  it('«الرئيسية» أول تبويب — تظهر أقصى اليمين في العربية', () => {
    expect(TAB_ITEMS[0].route).toBe('/');
    expect(TAB_ITEMS[0].key).toBe('tab.home');
  });

  it('لا مسارات ولا مفاتيح مكرّرة', () => {
    const routes = TAB_ITEMS.map((item) => item.route);
    const keys = TAB_ITEMS.map((item) => item.key);
    expect(new Set(routes).size).toBe(routes.length);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('كل تبويب له ترجمة فعلية في اللغتين', () => {
    const arCatalog = ar as Record<string, string>;
    const enCatalog = en as Record<string, string>;
    for (const item of TAB_ITEMS) {
      expect(typeof arCatalog[item.key]).toBe('string');
      expect(typeof enCatalog[item.key]).toBe('string');
      expect(arCatalog[item.key].trim().length).toBeGreaterThan(0);
      expect(enCatalog[item.key].trim().length).toBeGreaterThan(0);
    }
  });
});
